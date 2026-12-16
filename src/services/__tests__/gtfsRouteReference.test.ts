import { describe, expect, it } from 'vitest';
import type { Route, RouteVariant, Stop } from '../../types';
import { chooseRouteShape, existingRouteReference, plannableRoutes } from '../gtfsRouteReference';
import { backendRouteToRoute } from '../routeMapper';
import { buildComparisonExport, importedPlanRoute } from '../stationPlanRunner';
import type { PlanRunResult } from '../stationPlanRunner';

function stop(id: string, lat: number, lng: number): Stop {
    return { id: { value: id }, name: { value: id }, lat, lng };
}

// Singapore-ish: lat ≈ 1.3, lng ≈ 103.8 — swapping them would be obvious
const stops = [stop('sA', 1.30, 103.80), stop('sM', 1.31, 103.81), stop('sB', 1.32, 103.82)];

const dir0: RouteVariant = {
    directionId: 0, shapeId: 'S0', tripId: 'T1', tripCount: 12, headsign: 'to B',
    path: [{ lat: 1.30, lng: 103.80 }, { lat: 1.31, lng: 103.81 }, { lat: 1.32, lng: 103.82 }],
    stopIds: ['sA', 'sM', 'sB'],
};
const dir1: RouteVariant = {
    directionId: 1, shapeId: 'S1', tripId: 'T9', tripCount: 40, headsign: 'to A',
    path: [{ lat: 1.32, lng: 103.82 }, { lat: 1.30, lng: 103.80 }],
    stopIds: ['sB', 'sA'],
};

function route(overrides: Partial<Route> = {}): Route {
    return {
        id: { value: 'R1' }, name: { value: '12' }, routeType: 3, path: dir0.path,
        stopIds: dir0.stopIds, color: '#000', edit: false, variants: [dir1, dir0], ...overrides,
    };
}

describe('shape selection', () => {
    it('prefers route_path, and reports the direction 0 shape_id when route_path is that shape', () => {
        const choice = chooseRouteShape(route());
        expect(choice.shapeSource).toBe('route_path');
        expect(choice.shape).toBe(dir0.path);
        expect(choice.shapeId).toBe('S0');
    });

    it('an edited route_path is still used, but has no shape_id', () => {
        const edited = [{ lat: 1.30, lng: 103.80 }, { lat: 1.33, lng: 103.83 }];
        const choice = chooseRouteShape(route({ path: edited }));
        expect(choice.shape).toBe(edited);
        expect(choice.shapeId).toBeNull();
    });

    it('empty route_path → the direction 0 shape, even when direction 1 has more trips or comes first', () => {
        const choice = chooseRouteShape(route({ path: [] }));
        expect(choice.shapeSource).toBe('shapes');
        expect(choice.shape).toBe(dir0.path);
        expect(choice.shapeId).toBe('S0');
    });

    it('a feed without direction_id uses its no-direction variant as direction 0', () => {
        const noDir = { ...dir0, directionId: null, shapeId: 'SX' };
        const choice = chooseRouteShape(route({ path: [], variants: [noDir] }));
        expect(choice.shapeId).toBe('SX');
    });

    it('no shape anywhere → a clear error, and the route is not offered', () => {
        const noShape = route({ id: { value: 'R2' }, name: { value: '99' }, path: [], variants: [{ ...dir0, path: [] }, dir1] });
        expect(() => chooseRouteShape(noShape)).toThrow(/99 \(R2\) has no shape: route_path is empty and no direction 0 trip/);
        expect(plannableRoutes([route(), noShape]).map(r => r.id.value)).toEqual(['R1']);
    });
});

describe('existingRouteReference', () => {
    it('A/B are the first/last shape point; real stops are the direction 0 trip stops in order', () => {
        const { route: ref, missingStops } = existingRouteReference(route(), stops, 'Singapore');
        expect(ref.pointA).toEqual({ lat: 1.30, lng: 103.80 });
        expect(ref.pointB).toEqual({ lat: 1.32, lng: 103.82 });
        expect(ref.realStops).toEqual([{ lat: 1.30, lng: 103.80 }, { lat: 1.31, lng: 103.81 }, { lat: 1.32, lng: 103.82 }]);
        expect(missingStops).toBe(0);
        expect(ref).toMatchObject({ city: 'Singapore', routeId: 'R1', shortName: '12', directionId: '0', shapeId: 'S0', shapeSource: 'route_path' });
        expect(ref.sourceName).toBe('12 (R1) · direction 0 · shape S0');
    });

    it('stop ids missing from the project are skipped and counted', () => {
        const { route: ref, missingStops } = existingRouteReference(route({ variants: [{ ...dir0, stopIds: ['sA', 'gone', 'sB'] }] }), stops, null);
        expect(ref.realStops).toHaveLength(2);
        expect(missingStops).toBe(1);
    });

    it('does not modify the original route', () => {
        const original = route();
        const snapshot = JSON.stringify(original);
        existingRouteReference(original, stops, null);
        expect(JSON.stringify(original)).toBe(snapshot);
    });
});

describe('lat/lon order', () => {
    it('backend {lat, lng} → Route → reference → export [lat, lon], never swapped', () => {
        const mapped = backendRouteToRoute({
            route_id: 'R1', route_short_name: '12', route_type: 3,
            route_path: dir0.path,
            route_stop_ids: dir0.stopIds,
            route_variants: [{ direction_id: 0, shape_id: 'S0', trip_id: 'T1', trip_count: 12, headsign: null, path: dir0.path, stop_ids: dir0.stopIds }],
        });
        expect(mapped.path[0]).toEqual({ lat: 1.30, lng: 103.80 });
        expect(mapped.variants?.[0].path[2]).toEqual({ lat: 1.32, lng: 103.82 });

        const { route: ref } = existingRouteReference(mapped, stops, null);
        const planRoute = importedPlanRoute(ref);
        const run = {
            input: { route: planRoute, pois: [], method: 'grid-sa', priorityCategories: [], allCategories: [], seed: 1, customStationCount: 1 },
            route: planRoute, count: null, stationCount: 1,
            plan: {
                stations: [{ position: { lat: 1.31, lng: 103.81 }, index: 1, nearbyPOIs: [] }],
                diagnostics: {
                    methodRequested: 'grid-sa', methodUsed: 'grid-sa', candidateCount: 1, fallbackCellCount: 0,
                    skippedCellCount: 0, totalCells: 0, sa: { iterations: 0, acceptedWorse: 0, T0: 0, bestScore: 0 },
                    objective: 'accessibility', seed: 1,
                    minStopSpacing: 300, achievedMinSpacing: null, maxFeasibleP: 1, stationCountClamped: false,
                },
            },
        } satisfies PlanRunResult;
        const data = buildComparisonExport(run, 'grid-sa');
        expect(data.real_stops).toEqual([[1.30, 103.80], [1.31, 103.81], [1.32, 103.82]]);
        expect(data.stops).toEqual([[1.31, 103.81]]);
        expect(data).toMatchObject({ route_source: 'imported', route_id: 'R1', direction_id: '0', shape_id: 'S0' });
    });
});
