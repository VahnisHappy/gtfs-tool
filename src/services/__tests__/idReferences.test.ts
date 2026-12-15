/**
 * Routes refer to stops by stop_id (and trips to routes and calendars by
 * route_id / service_id), so deleting or adding items never shifts what a
 * route points to. Uses the real slices and mappers.
 */

import { describe, expect, it } from 'vitest';
import stopSlice from '../../store/slices/stopSlice';
import routeSlice from '../../store/slices/routeSlice';
import type { StopState, RouteState } from '../../store/states';
import type { Route, Stop } from '../../types';
import { createRoute, createStop } from '../../factory';
import { backendRouteToRoute } from '../routeMapper';
import type { BackendRoute } from '../routeMapper';
import { routeStopSequence } from '../tripStopTimes';
import { suggestStopId } from '../uniqueIds';
import { ApiError, deleteConflict } from '../api';

const stop = (id: string, k: number): Stop => ({ id: { value: id }, name: { value: `Stop ${id}` }, lat: 60 + k / 100, lng: 24 });
const route = (id: string, stopIds: string[]): Route => ({
    id: { value: id }, name: { value: id }, routeType: 3, stopIds, path: [], color: '#000', edit: false,
});

/** Each route's stops, resolved by id against the current stop list (missing ids show as '?') */
function resolved(routes: RouteState, stops: StopState): Record<string, string[]> {
    const byId = new Map(stops.data.map(s => [s.id.value, s]));
    return Object.fromEntries(routes.data.map(r => [r.id.value, r.stopIds.map(id => (byId.has(id) ? id : '?'))]));
}

describe('deleting a stop from the middle of the list', () => {
    it('every route still points to the right stops', () => {
        let stops: StopState = { data: ['s1', 's2', 's3', 's4', 's5'].map(stop), selectedIndex: null };
        let routes: RouteState = {
            data: [route('R1', ['s1', 's2', 's3', 's4']), route('R2', ['s3', 's5']), route('R3', ['s4', 's5'])],
            currentRoute: null,
        };

        // As StopContent does after DELETE /stops/s3 (the backend reports R2 deleted: only s5 left)
        stops = stopSlice.reducer(stops, stopSlice.actions.removeStopByIndex(2));
        routes = routeSlice.reducer(routes, routeSlice.actions.stopDeleted({ stopId: 's3', deletedRouteIds: ['R2'] }));

        expect(resolved(routes, stops)).toEqual({ R1: ['s1', 's2', 's4'], R3: ['s4', 's5'] });
        // R3 never served s3: with positions it would now point at s5 and past the end
        expect(routeStopSequence(routes.data[1], stops.data).map(s => s.stopName)).toEqual(['Stop s4', 'Stop s5']);
    });

    it('a route keeps its stops when stops are added or the list is reordered', () => {
        const routes: RouteState = { data: [route('R1', ['s2', 's1'])], currentRoute: null };
        let stops: StopState = { data: ['s1', 's2'].map(stop), selectedIndex: null };
        stops = stopSlice.reducer(stops, stopSlice.actions.setStops([stop('s0', 0), ...[...stops.data].reverse()]));
        expect(resolved(routes, stops)).toEqual({ R1: ['s2', 's1'] });
    });
});

describe('a new stop in a route before it is saved', () => {
    it('create → save the stop → add to a new route (a draft) → save → reload → the route is correct', () => {
        let stops: StopState = { data: ['stop_001', 'stop_002'].map(stop), selectedIndex: null };
        let routes: RouteState = { data: [], currentRoute: null };

        // Create: the stop gets a free stop_id at once; it joins the list once saved
        const newId = suggestStopId(stops.data.map(s => s.id.value));
        expect(newId).toBe('stop_003');
        stops = stopSlice.reducer(stops, stopSlice.actions.addStop({ ...createStop({ lat: 60.5, lng: 24.5 }, newId), isNew: false }));

        // Add it to a new route, between two saved stops: the route is a draft, not in the list
        routes = routeSlice.reducer(routes, routeSlice.actions.createRoute('#00a8e8'));
        for (const id of ['stop_001', newId, 'stop_002']) routes = routeSlice.reducer(routes, routeSlice.actions.addStopToRoute(id));
        expect(routes.data).toEqual([]);
        expect(routes.draft?.stopIds).toEqual(['stop_001', 'stop_003', 'stop_002']);

        // Saved: the route joins the list, its draft is gone
        routes = routeSlice.reducer(routes, routeSlice.actions.saveDraftRoute({ ...routes.draft!, id: { value: 'R9' } }));
        expect(routes.draft).toBeNull();
        expect(routes.data.map(r => r.id.value)).toEqual(['R9']);

        // Save: the route row (route_stop_ids) and the stop row, in either order
        const db = {
            routes: [{ route_id: 'R9', route_short_name: '9', route_type: 3, route_stop_ids: routes.data[0].stopIds } satisfies BackendRoute],
            stops: stops.data.map(s => ({ id: s.id.value, name: s.name.value })),
        };

        // Reload: stops come back without the unsaved flag, routes by id
        const reloadedStops: StopState = { data: [...db.stops].reverse().map((s, k) => stop(s.id, k)), selectedIndex: null };
        const reloaded: RouteState = { data: db.routes.map(backendRouteToRoute), currentRoute: null };
        expect(resolved(reloaded, reloadedStops)).toEqual({ R9: ['stop_001', 'stop_003', 'stop_002'] });
    });

    it('saving the new stop under another ID updates the routes that use it', () => {
        let routes: RouteState = { data: [route('R1', ['stop_001', 'stop_003'])], currentRoute: null };
        routes = routeSlice.reducer(routes, routeSlice.actions.renameStopInRoutes({ from: 'stop_003', to: 'harbour' }));
        expect(routes.data[0].stopIds).toEqual(['stop_001', 'harbour']);
    });

    it('cancelling the new stop removes it from the routes that used it', () => {
        let routes: RouteState = { data: [route('R1', ['stop_001', 'stop_003', 'stop_002'])], currentRoute: null };
        routes = routeSlice.reducer(routes, routeSlice.actions.stopDeleted({ stopId: 'stop_003', deletedRouteIds: [] }));
        expect(routes.data[0].stopIds).toEqual(['stop_001', 'stop_002']);
    });

    it('new routes start with no stops, and a stop without an id is never added', () => {
        expect(createRoute('#000').stopIds).toEqual([]);
        let routes: RouteState = { data: [], currentRoute: null };
        routes = routeSlice.reducer(routes, routeSlice.actions.createRoute('#000'));
        routes = routeSlice.reducer(routes, routeSlice.actions.addStopToRoute(''));
        expect(routes.draft?.stopIds).toEqual([]);
    });
});

describe('the backend refusing a delete (409)', () => {
    it('gives the trips (and the routes a stop delete would remove)', () => {
        const err = new ApiError(409, 'Stop "s2" is used by trips (T1, T2).', undefined, { tripIds: ['T1', 'T2'], routesToDelete: ['R2'] });
        expect(deleteConflict(err)).toEqual({ message: 'Stop "s2" is used by trips (T1, T2).', tripIds: ['T1', 'T2'], routesToDelete: ['R2'] });
    });

    it('is null for other errors', () => {
        expect(deleteConflict(new ApiError(404, 'not found'))).toBeNull();
        expect(deleteConflict(new Error('boom'))).toBeNull();
    });
});
