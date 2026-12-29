/**
 * Planner save → reload → trip stop_times.
 *
 * A planned route is saved with its stops, read back the way the app loads a
 * project (stops and routes come back separately; routes refer to stops by
 * id), and used to build a trip. The stop_times built here are what the trips
 * API stores; the backend test gtfs.service.spec.ts checks that the export
 * writes them as a valid stop_times.txt.
 */

import { describe, expect, it } from 'vitest';
import type { CreateRoutePayload, CreateStopPayload, UpdateRoutePayload } from '../../api';
import { planHasRoute, savePlan, splitRouteAtStations, stationRoutePath } from '../planSave';
import type { PlanSaveApi } from '../planSave';
import { backendRouteToRoute } from '../../routeMapper';
import { routeStopSequence, tripStopTimesPayload } from '../../tripStopTimes';
import type { PlannedStation, Point, Stop } from '../../../types';

// A straight path east, ~100 m between points
const path: Point[] = Array.from({ length: 10 }, (_, i) => ({ lat: 60.17, lng: 24.93 + i * 0.0018 }));

const station = (index: number, at: number): PlannedStation => ({ index, position: path[at], nearbyPOIs: [] });
const stations = [station(1, 1), station(2, 4), station(3, 8)];

/** The backend's stop and route rows, filled by the save */
function fakeBackend(existingStops: CreateStopPayload[] = []) {
    const db = { stops: [...existingStops], routes: [] as (CreateRoutePayload & UpdateRoutePayload)[] };
    const api: PlanSaveApi = {
        createStop: async payload => { db.stops.push(payload); },
        createRoute: async payload => {
            if (db.routes.some(r => r.route_id === payload.route_id)) throw new Error('HTTP 409');
            db.routes.push(payload);
        },
        updateRoute: async (id, payload) => {
            const i = db.routes.findIndex(r => r.route_id === id);
            if (i < 0) throw new Error('HTTP 404');
            db.routes[i] = { ...db.routes[i], ...payload };
        },
    };
    return { db, api };
}

/** A stop row as useLoadStops turns it into a Stop */
const loadedStop = (row: CreateStopPayload): Stop => ({
    id: { value: row.stop_id, error: undefined },
    name: { value: row.stop_name, error: undefined },
    lat: row.stop_lat,
    lng: row.stop_lon,
});

const labels = [
    { id: 'station_002', name: 'station 2' },
    { id: 'station_003', name: 'station 3' },
    { id: 'station_004', name: 'station 4' },
];

describe('planner save → reload → trip', () => {
    it('saves the route with its stops in route order, and a reloaded route rebuilds them', async () => {
        const existing = { stop_id: 'old_1', stop_name: 'old', stop_lat: 60.2, stop_lon: 24.9 };
        const { db, api } = fakeBackend([existing]);

        const saved = await savePlan({ stations, routePath: path, stopLabels: labels, route: { id: 'route_007', name: 'Route 7', color: '#5856D6' } }, api);

        expect(db.stops.map(s => s.stop_id)).toEqual(['old_1', 'station_002', 'station_003', 'station_004']);
        expect(db.routes).toHaveLength(1);
        const row = db.routes[0];
        expect(row.route_stop_ids).toEqual(['station_002', 'station_003', 'station_004']);
        expect(row.route_color).toBe('5856D6'); // the colour given, as GTFS route_color: no '#'
        expect(row.route_path).toEqual(path.slice(1, 9)); // first to last station
        expect(saved.route).toEqual(row);

        // Reload: the backend may return stops in any order; routes refer to them by stop_id
        const reloadedStops = [...db.stops].reverse().map(loadedStop);
        const route = backendRouteToRoute(row);
        expect(route.stopIds).toEqual(['station_002', 'station_003', 'station_004']);
        expect(route.stopIds.map(id => reloadedStops.find(s => s.id.value === id)?.name.value)).toEqual(['station 2', 'station 3', 'station 4']);
        expect(route.color).toBe('#5856D6');

        // Build a trip on the reloaded route, as the trip form does
        const sequence = routeStopSequence(route, reloadedStops).map((s, i) => ({
            ...s, stopTime: { arrivalTime: `08:0${i * 2}:00`, departureTime: `08:0${i * 2}:30` },
        }));
        const stopTimes = tripStopTimesPayload(sequence);
        expect(stopTimes).toEqual([
            { stop_sequence: 1, stop_id: 'station_002', arrival_time: '08:00:00', departure_time: '08:00:30' },
            { stop_sequence: 2, stop_id: 'station_003', arrival_time: '08:02:00', departure_time: '08:02:30' },
            { stop_sequence: 3, stop_id: 'station_004', arrival_time: '08:04:00', departure_time: '08:04:30' },
        ]);
        // Every stop_time refers to a saved stop
        const savedIds = new Set(db.stops.map(s => s.stop_id));
        expect(stopTimes.every(st => savedIds.has(st.stop_id))).toBe(true);
    });

    it('without a route, only the stops are saved', async () => {
        const { db, api } = fakeBackend();
        const saved = await savePlan({ stations, routePath: path, stopLabels: labels, route: null }, api);
        expect(db.stops).toHaveLength(3);
        expect(db.routes).toHaveLength(0);
        expect(saved.route).toBeNull();
    });

    it('a single station or a missing path saves no route', () => {
        const route = { id: 'r', name: 'r', color: '#5856D6' };
        expect(planHasRoute({ stations: stations.slice(0, 1), routePath: path, route })).toBe(false);
        expect(planHasRoute({ stations, routePath: path.slice(0, 1), route })).toBe(false);
        expect(planHasRoute({ stations, routePath: path, route })).toBe(true);
    });

    it('replacing an existing route updates it instead of creating a second one', async () => {
        const { db, api } = fakeBackend();
        db.routes.push({ route_id: 'route_007', route_short_name: 'Old', route_long_name: 'Kept', route_type: 3 });
        const route = { id: 'route_007', name: 'Route 7', color: '#5856D6' };

        await expect(savePlan({ stations, routePath: path, stopLabels: labels, route }, api)).rejects.toThrow('HTTP 409');
        await savePlan({ stations, routePath: path, stopLabels: labels, route, replaceRoute: true, alreadySaved: 3 }, api);

        expect(db.routes).toHaveLength(1);
        expect(db.routes[0]).toMatchObject({
            route_short_name: 'Route 7',
            route_long_name: 'Kept',
            route_stop_ids: ['station_002', 'station_003', 'station_004'],
            // Its stops now hold for every direction (an imported route's per-direction lists go)
            drop_direction_stops: true,
        });
    });

    it('a failing request rejects with its error', async () => {
        const { api } = fakeBackend();
        const failing: PlanSaveApi = { ...api, createRoute: async () => { throw new Error('HTTP 500'); } };
        await expect(savePlan({ stations, routePath: path, stopLabels: labels, route: { id: 'r', name: 'r', color: '#5856D6' } }, failing))
            .rejects.toThrow('HTTP 500');
    });

    it('a save that failed part-way resumes without saving a stop twice', async () => {
        const { db, api } = fakeBackend();
        let calls = 0;
        const flaky: PlanSaveApi = {
            ...api,
            createStop: async payload => {
                if (++calls === 3) throw new Error('HTTP 503');
                await api.createStop(payload);
            },
        };
        const input = { stations, routePath: path, stopLabels: labels, route: { id: 'route_007', name: 'Route 7', color: '#5856D6' } };

        let saved = 0;
        await expect(savePlan(input, flaky, () => { saved++; })).rejects.toThrow('HTTP 503');
        expect(saved).toBe(2);
        expect(db.routes).toHaveLength(0);

        const reported: string[] = [];
        const result = await savePlan({ ...input, alreadySaved: saved }, flaky, stop => reported.push(stop.id.value));
        expect(reported).toEqual(['station_004']);
        expect(db.stops.map(s => s.stop_id)).toEqual(['station_002', 'station_003', 'station_004']);
        expect(db.routes[0].route_stop_ids).toEqual(['station_002', 'station_003', 'station_004']);
        expect(result.stops.map(s => s.id.value)).toEqual(['station_002', 'station_003', 'station_004']);
    });

    it('stationRoutePath runs from the first to the last station along the path', () => {
        expect(stationRoutePath(stations, path)).toEqual(path.slice(1, 9));
    });

    it('splitRouteAtStations: the saved part is exactly the saved route, the ends meet it', () => {
        const { before, saved, after } = splitRouteAtStations(stations, path);
        expect(saved).toEqual(stationRoutePath(stations, path));
        expect(before).toEqual(path.slice(0, 2));
        expect(after).toEqual(path.slice(8));
        expect(before[before.length - 1]).toEqual(saved[0]);
        expect(after[0]).toEqual(saved[saved.length - 1]);
    });

    it('splitRouteAtStations: no end parts when stations sit on A and B; all of it without stations', () => {
        const ends = [station(1, 0), station(2, 9)];
        expect(splitRouteAtStations(ends, path)).toEqual({ before: [], saved: path, after: [] });
        expect(splitRouteAtStations([], path)).toEqual({ before: [], saved: path, after: [] });
    });
});
