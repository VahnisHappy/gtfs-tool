import { describe, expect, it, vi } from 'vitest';
import routeSlice from '../../store/slices/routeSlice';
import { planRouteShape, routeStopSegments } from '../routeShape';
import type { Point, Route } from '../../types';

const stopsById = new Map([
    ['s1', { lat: 13.70, lng: 100.50 }],
    ['s2', { lat: 13.71, lng: 100.51 }],
    ['s3', { lat: 13.72, lng: 100.52 }],
    ['s4', { lat: 13.73, lng: 100.53 }],
]);
/** An imported GTFS shape: many points, not what OSRM would give */
const gtfsShape: Point[] = Array.from({ length: 40 }, (_, i) => ({ lat: 13.70 + i * 0.00075, lng: 100.50 + i * 0.00075 }));
const opened = { stopIds: ['s1', 's2', 's3'], path: gtfsShape };

describe('the edited route keeps its shape unless its stop sequence changes', () => {
    it('opening an imported GTFS route keeps its stored shape (no routing)', () => {
        expect(planRouteShape({ stopIds: ['s1', 's2', 's3'], opened, stopsById })).toEqual({ kind: 'keep', path: gtfsShape });
    });

    it('a rename or colour change saves the original shape', () => {
        const imported: Route = {
            id: { value: 'r1', error: false }, name: { value: '12', error: false }, routeType: 3, color: '#ff0000',
            stopIds: opened.stopIds, path: gtfsShape, edit: false, isNew: false,
        };
        let state = routeSlice.reducer({ data: [imported], currentRoute: null }, routeSlice.actions.startEditingRoute(0));
        state = routeSlice.reducer(state, routeSlice.actions.updateRouteName('12 express'));
        state = routeSlice.reducer(state, routeSlice.actions.setRouteColor('#00ff00'));
        const edited = state.data[0];
        const plan = planRouteShape({ stopIds: edited.stopIds, opened, stopsById });
        expect(plan).toEqual({ kind: 'keep', path: gtfsShape });
        // What the panel saves as route_path (and shapes.txt exports)
        expect(edited.path).toBe(gtfsShape);
    });

    it('a reorder, an added stop or a removed stop is routed again', () => {
        for (const stopIds of [['s2', 's1', 's3'], ['s1', 's2', 's3', 's4'], ['s1', 's3']]) {
            const plan = planRouteShape({ stopIds, opened, stopsById });
            expect(plan.kind).toBe('route');
            if (plan.kind === 'route') expect(plan.stops.map(s => s.id)).toEqual(stopIds);
        }
    });

    it('going back to the opened sequence restores the opened shape', () => {
        expect(planRouteShape({ stopIds: ['s1', 's2', 's3'], opened, stopsById }).kind).toBe('keep');
    });

    it('a new route, or one with no stored shape, is routed; fewer than two stops have none', () => {
        expect(planRouteShape({ stopIds: ['s1', 's2'], opened: null, stopsById }).kind).toBe('route');
        expect(planRouteShape({ stopIds: ['s1', 's2'], opened: { stopIds: ['s1', 's2'], path: [] }, stopsById }).kind).toBe('route');
        expect(planRouteShape({ stopIds: ['s1'], opened: null, stopsById })).toEqual({ kind: 'clear' });
        expect(planRouteShape({ stopIds: ['s1', 'missing'], opened: null, stopsById })).toEqual({ kind: 'clear' });
    });
});

describe('routing stop to stop', () => {
    const stops = ['s1', 's2', 's3', 's4'].map(id => ({ id, point: stopsById.get(id)! }));
    const mid = (a: Point, b: Point): Point => ({ lat: (a.lat + b.lat) / 2, lng: (a.lng + b.lng) / 2 + 0.001 });

    it('joins the segments without repeating the stops between them', async () => {
        const route = vi.fn(async (a: Point, b: Point) => [a, mid(a, b), b]);
        const { path, failed } = await routeStopSegments(stops, route);
        expect(failed).toEqual([]);
        expect(path).toHaveLength(7);
        expect(path[0]).toEqual(stops[0].point);
        expect(path[6]).toEqual(stops[3].point);
    });

    it('a failed segment is not skipped: it becomes a straight line and is reported by name', async () => {
        const route = vi.fn(async (a: Point, b: Point) => {
            if (a === stops[1].point) return null; // no route s2 → s3
            if (a === stops[2].point) throw new Error('HTTP 503'); // request fails s3 → s4
            return [a, mid(a, b), b];
        });
        const { path, failed } = await routeStopSegments(stops, route);
        expect(failed).toEqual([
            { index: 1, fromId: 's2', toId: 's3' },
            { index: 2, fromId: 's3', toId: 's4' },
        ]);
        // s1 → (mid) → s2 → s3 straight → s4 straight: continuous, every stop on it
        expect(path).toEqual([stops[0].point, mid(stops[0].point, stops[1].point), stops[1].point, stops[2].point, stops[3].point]);
    });
});
