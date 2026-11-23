/**
 * End to end without the browser: a looped GTFS route (one direction) →
 * Redux state the map draws from → the real planner (OSRM offline,
 * haversine fallback).
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import appSlice, { clearImportedRoute, clearStationPlan, setImportedRoute } from '../../store/slices/appSlice';
import type { POI, Route, Stop } from '../../types';
import { existingRouteReference } from '../gtfsRouteReference';
import { distanceToPath } from '../routeArea';
import { importedPlanRoute, runStationPlan } from '../stationPlanRunner';

// A ~2.4 km circular line that starts and ends at the same terminal
const center = { lat: 35.68, lng: 139.76 };
const loop = Array.from({ length: 120 }, (_, i) => {
    const t = (i / 119) * 2 * Math.PI;
    return { lat: center.lat + 0.0035 * Math.sin(t), lng: center.lng + 0.0045 * Math.cos(t) };
});
const stops: Stop[] = loop
    .filter((_, i) => i % 15 === 0)
    .map((p, k) => ({ id: { value: `s${k}` }, name: { value: `s${k}` }, lat: p.lat, lng: p.lng }));

const gtfsRoute: Route = {
    id: { value: 'L1' }, name: { value: 'Loop' }, routeType: 3, stopIndexes: [], color: '#000', edit: false,
    path: loop, stopIds: stops.map(s => s.id.value),
    variants: [{ directionId: 0, shapeId: 'loop', tripId: 'T1', tripCount: 40, headsign: 'clockwise', path: loop, stopIds: stops.map(s => s.id.value) }],
};

// POIs scattered around the loop, inside and outside
const pois: POI[] = Array.from({ length: 30 }, (_, j) => {
    const t = (j / 30) * 2 * Math.PI;
    const r = j % 2 ? 1.15 : 0.85;
    return {
        id: String(j), name: `poi-${j}`, categoryLabel: j % 3 ? 'food' : 'education',
        coordinates: [center.lng + 0.0045 * r * Math.cos(t), center.lat + 0.0035 * r * Math.sin(t)],
        weight: 1,
    };
});

afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

describe('planning on a looped GTFS route', () => {
    const { route } = existingRouteReference(gtfsRoute, stops, 'Tokyo');

    it('the map route line (stationPlanRoutePath) is the GTFS loop, and survives "clear plan"', () => {
        let state = appSlice.reducer(undefined, setImportedRoute(route));
        expect(state.stationPlanRoutePath).toBe(loop);
        expect(state.stationPlanPointA).toEqual(loop[0]);
        expect(state.importedRoute?.realStops).toHaveLength(stops.length);
        expect(state.isPolygonPanelOpen).toBe(true);

        state = appSlice.reducer(state, clearStationPlan());
        expect(state.stationPlanRoutePath).toBe(loop);

        state = appSlice.reducer(state, clearImportedRoute());
        expect(state.importedRoute).toBeNull();
        expect(state.stationPlanRoutePath).toEqual([]);
    });

    for (const method of ['grid-sa', 'gravity-sa'] as const) {
        it(`${method}: every model stop lies on the loop`, async () => {
            vi.spyOn(console, 'log').mockImplementation(() => {});
            vi.spyOn(console, 'warn').mockImplementation(() => {});
            vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));

            const result = await runStationPlan({
                route: importedPlanRoute(route), pois,
                method, priorityCategories: ['food', 'education'], allCategories: ['food', 'education'],
                seed: 99, customStationCount: null,
            });

            expect(result.route.path).toBe(loop);
            expect(result.plan.stations.length).toBe(result.count!.optimalP);
            const offsets = result.plan.stations.map(s => distanceToPath(s.position, route.shape));
            console.info(`[loop ${method}] ${result.plan.stations.length} stops (optimalP ${result.count!.optimalP}, used ${result.plan.diagnostics.methodUsed}), max distance to loop ${Math.max(...offsets).toFixed(3)} m`);
            for (const d of offsets) expect(d).toBeLessThan(0.5);
        });
    }
});
