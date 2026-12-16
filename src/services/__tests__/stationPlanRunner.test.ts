import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ImportedRoute, PlanRoute, Point, POI } from '../../types';

// Spy on the planner API and on routing — no OSRM or backend calls
vi.mock('../stationPlanner', () => ({
    SIC_BETA: 2,
    findOptimalStationCountGridSa: vi.fn(),
    findOptimalStationCountGravitySa: vi.fn(),
    planStationsGridSa: vi.fn(),
    planStationsGravitySa: vi.fn(),
}));
vi.mock('../routeShape', () => ({ routeStopSegments: vi.fn() }));

import * as planner from '../stationPlanner';
import { routeStopSegments } from '../routeShape';
import {
    buildComparisonExport,
    comparisonExportFileName,
    importedPlanRoute,
    planOnRoute,
    routeStatusLabel,
    runStationPlan,
} from '../stationPlanRunner';
import type { PlanRunInput } from '../stationPlanRunner';
import { APP_PLAN_SETTINGS } from '../../constants/plannerMethod';

const shape: Point[] = [
    { lat: 1.30, lng: 103.80 }, { lat: 1.31, lng: 103.81 }, { lat: 1.32, lng: 103.80 }, { lat: 1.30, lng: 103.79 },
];
const importedRoute: ImportedRoute = {
    shape,
    realStops: [{ lat: 1.305, lng: 103.805 }],
    realStopIds: ['s1'],
    pointA: shape[0],
    pointB: shape[shape.length - 1],
    city: 'Testville',
    routeId: '12',
    shortName: '12A',
    directionId: '1',
    shapeId: 'S12',
    shapeSource: 'route_path',
    sourceName: '12A (12) · direction 1 · shape S12',
};
const pois: POI[] = [{ id: '1', name: 'a', categoryLabel: 'food', coordinates: [103.805, 1.305], weight: 1 }];

// An accepted A→B route the user adjusted with one via point
const roadPath: Point[] = [{ lat: 1.30, lng: 103.80 }, { lat: 1.305, lng: 103.82 }, { lat: 1.31, lng: 103.83 }];
const adjusted: PlanRoute = { path: roadPath, source: 'adjusted', viaPoints: [{ lat: 1.305, lng: 103.82 }], imported: null };

function input(overrides: Partial<PlanRunInput> = {}): PlanRunInput {
    return {
        route: importedPlanRoute(importedRoute),
        pois,
        method: 'grid-sa',
        priorityCategories: ['food'],
        allCategories: ['food'],
        seed: 1234,
        customStationCount: null,
        ...overrides,
    };
}

const diagnostics = (methodUsed: 'grid-sa' | 'gravity-sa') => ({
    methodRequested: methodUsed, methodUsed, candidateCount: 10, fallbackCellCount: 3, skippedCellCount: 4, totalCells: 10,
    sa: { iterations: 1, acceptedWorse: 0, T0: 1, bestScore: 1 }, objective: 'accessibility' as const, seed: 1234,
    minStopSpacing: 300, achievedMinSpacing: 650, maxFeasibleP: 6, stationCountClamped: false,
    ...(methodUsed === 'gravity-sa' ? { gravityPeakCount: 7, fillCount: 3, gravityPeakFallback: false } : {}),
});
const planResult = (methodUsed: 'grid-sa' | 'gravity-sa') => ({
    stations: [
        { position: { lat: 1.32, lng: 103.80 }, index: 2, nearbyPOIs: [] },
        { position: { lat: 1.31, lng: 103.81 }, index: 1, nearbyPOIs: [] },
    ],
    diagnostics: diagnostics(methodUsed),
});
/** Count search result; its placement is the search's best selection for optimalP */
const countResult = (methodUsed: 'grid-sa' | 'gravity-sa') => ({
    optimalP: 2, scores: [1, 1.5, 1.52], coverages: [0.6, 0.92],
    placement: planResult(methodUsed),
    diagnostics: {
        ...diagnostics(methodUsed), noCoverage: false, nSeeds: 3, maxStations: 9,
        coverageTarget: 0.9, coverageTargetReached: true, coverableDemand: 12, countMethod: 'coverage-target-90' as const,
        finalSelection: 'search' as const, finalCoverage: 0.92,
    },
});

beforeEach(() => {
    vi.mocked(planner.findOptimalStationCountGridSa).mockReset().mockResolvedValue(countResult('grid-sa'));
    vi.mocked(planner.findOptimalStationCountGravitySa).mockReset().mockResolvedValue(countResult('gravity-sa'));
    vi.mocked(planner.planStationsGridSa).mockReset().mockResolvedValue(planResult('grid-sa'));
    vi.mocked(planner.planStationsGravitySa).mockReset().mockResolvedValue(planResult('gravity-sa'));
    vi.mocked(routeStopSegments).mockReset().mockResolvedValue({ path: [{ lat: 0, lng: 0 }, { lat: 1, lng: 1 }], failed: [] });
});

describe('runStationPlan with an imported route', () => {
    it('passes the imported shape as routePath to the count search, without routing', async () => {
        const result = await runStationPlan(input());

        expect(routeStopSegments).not.toHaveBeenCalled();
        const countOpts = vi.mocked(planner.findOptimalStationCountGridSa).mock.calls[0][0];
        expect(countOpts.routePath).toBe(shape);
        expect(result.route.path).toBe(shape);
        expect(result.route.source).toBe('imported');
    });

    it('auto count: the final stops ARE the search\'s best selection for optimalP — no second SA run', async () => {
        const result = await runStationPlan(input());
        const countOpts = vi.mocked(planner.findOptimalStationCountGridSa).mock.calls[0][0];
        expect(countOpts.maxStations).toBeUndefined();
        expect(countOpts.seed).toBe(1234);
        expect(planner.planStationsGridSa).not.toHaveBeenCalled();
        expect(result.plan).toBe(result.count!.placement);
        expect(result.stationCount).toBe(2);
        expect(result.count?.scores).toEqual([1, 1.5, 1.52]);
    });

    it('Gravity-SA goes through the Gravity-SA count search with the same shape', async () => {
        const result = await runStationPlan(input({ method: 'gravity-sa' }));
        expect(vi.mocked(planner.findOptimalStationCountGravitySa).mock.calls[0][0].routePath).toBe(shape);
        expect(planner.planStationsGravitySa).not.toHaveBeenCalled();
        expect(planner.planStationsGridSa).not.toHaveBeenCalled();
        expect(result.plan.diagnostics.methodUsed).toBe('gravity-sa');
    });

    it('a fixed Gravity-SA count is placed with the Gravity-SA planner', async () => {
        await runStationPlan(input({ method: 'gravity-sa', customStationCount: 4 }));
        expect(vi.mocked(planner.planStationsGravitySa).mock.calls[0][0]).toMatchObject({ routePath: shape, stationCount: 4, seed: 1234 });
        expect(planner.findOptimalStationCountGravitySa).not.toHaveBeenCalled();
    });

    it('existing-route mode never calls the Direction API: A/B and the path are the shape', async () => {
        const result = await runStationPlan(input());
        expect(routeStopSegments).not.toHaveBeenCalled();
        expect(result.route.source).toBe('imported');
        const opts = vi.mocked(planner.findOptimalStationCountGridSa).mock.calls[0][0];
        expect(opts.routePath).toBe(shape);
        expect(opts.pointA).toEqual(shape[0]);
        expect(opts.pointB).toEqual(shape[shape.length - 1]);
    });

    it('never re-routes an imported route, even when its shape is unusable', async () => {
        const broken = { ...importedRoute, shape: [shape[0]] };
        await expect(runStationPlan(input({ route: importedPlanRoute(broken) }))).rejects.toThrow(/no usable shape/);
        expect(routeStopSegments).not.toHaveBeenCalled();
        expect(planner.planStationsGridSa).not.toHaveBeenCalled();
    });

    it('a fixed station count skips the elbow search', async () => {
        const result = await runStationPlan(input({ customStationCount: 5 }));
        expect(planner.findOptimalStationCountGridSa).not.toHaveBeenCalled();
        expect(vi.mocked(planner.planStationsGridSa).mock.calls[0][0].stationCount).toBe(5);
        expect(result.count).toBeNull();
    });
});

describe('runStationPlan on an accepted A→B route', () => {
    it('plans exactly along the accepted path, never routing again', async () => {
        const result = await runStationPlan(input({ route: adjusted }));
        expect(routeStopSegments).not.toHaveBeenCalled();
        const countOpts = vi.mocked(planner.findOptimalStationCountGridSa).mock.calls[0][0];
        expect(countOpts.routePath).toBe(roadPath);
        expect(countOpts.pointA).toEqual(roadPath[0]);
        expect(countOpts.pointB).toEqual(roadPath[2]);
        await runStationPlan(input({ route: adjusted, customStationCount: 3 }));
        expect(vi.mocked(planner.planStationsGridSa).mock.calls[0][0].routePath).toBe(roadPath);
        expect(result.route).toBe(adjusted);
    });

    it('a route without a usable path is rejected (no straight-line fallback)', async () => {
        await expect(runStationPlan(input({ route: { ...adjusted, path: [roadPath[0]] } }))).rejects.toThrow(/adjusted route has no usable shape/);
        expect(planner.findOptimalStationCountGridSa).not.toHaveBeenCalled();
    });
});

describe('planOnRoute (headless)', () => {
    it('needs only a route and POIs; defaults to Grid-SA, the auto count and categories from the POIs', async () => {
        const result = await planOnRoute({ routePath: roadPath, pois, seed: 7 });
        const countOpts = vi.mocked(planner.findOptimalStationCountGridSa).mock.calls[0][0];
        expect(countOpts.routePath).toBe(roadPath);
        expect(countOpts.allCategories).toEqual(['food']);
        expect(countOpts.pullRadius).toBe(500);
        expect(result.seed).toBe(7);
        expect(result.stationCount).toBe(2);
        expect(routeStopSegments).not.toHaveBeenCalled();
    });

    it('picks a seed when none is given and reports it', async () => {
        const result = await planOnRoute({ routePath: roadPath, pois, stationCount: 3, method: 'gravity-sa' });
        expect(Number.isInteger(result.seed)).toBe(true);
        expect(vi.mocked(planner.planStationsGravitySa).mock.calls[0][0].seed).toBe(result.seed);
        expect(result.count).toBeNull();
    });

    it('rejects a path with fewer than 2 points', async () => {
        await expect(planOnRoute({ routePath: [], pois })).rejects.toThrow(/at least 2 points/);
    });
});

describe('routeStatusLabel', () => {
    it('describes how the route was chosen', () => {
        expect(routeStatusLabel({ ...adjusted, source: 'suggested', viaPoints: [] })).toBe('suggested route (accepted)');
        expect(routeStatusLabel(adjusted)).toBe('adjusted route (1 via point)');
        expect(routeStatusLabel({ ...adjusted, viaPoints: [roadPath[1], roadPath[1]] })).toBe('adjusted route (2 via points)');
        expect(routeStatusLabel(importedPlanRoute(importedRoute))).toBe('on route 12A (dir 1)');
    });
});

describe('buildComparisonExport', () => {
    it('exports stops in route order as [lat, lon] with run metadata', async () => {
        const run = await runStationPlan(input({ method: 'gravity-sa' }));
        const data = buildComparisonExport(run, 'gravity-sa');
        expect(data).toEqual({
            city: 'Testville',
            route_source: 'imported',
            via_points: [],
            route_id: '12',
            direction_id: '1',
            shape_id: 'S12',
            real_stops: [[1.305, 103.805]],
            real_stop_count: 1,
            model_location_count: 2,
            method: 'gravity-sa',
            method_used: 'gravity-sa',
            seed: 1234,
            alpha: 1,
            beta: 2,
            D0: 100,
            pullRadius: 500,
            gravityPotentialRadius: 1000,
            priorityCategories: ['food'],
            phiByCategory: { food: 1 }, // the only category: nothing to prefer
            poiCountByCategory: { food: 1 },
            objective: 'accessibility',
            stationCountMode: 'auto',
            requestedStationCount: null,
            coverageTarget: 0.9,
            coverageTargetReached: true,
            optimalP: 2,
            scores: [1, 1.5, 1.52],
            coverages: [0.6, 0.92],
            maxStations: 9,
            countMethod: 'coverage-target-90',
            candidateCount: 10,
            gravityPeakCount: 7,
            fillCount: 3,
            gravityPeakFallback: false,
            minStopSpacing: 300,
            achievedMinSpacing: 650,
            maxFeasibleP: 6,
            stationCountClamped: false,
            fallbackCellCount: 3,
            skippedCellCount: 4,
            totalCells: 10,
            stops: [[1.31, 103.81], [1.32, 103.80]],
        });
        expect(comparisonExportFileName(data)).toBe('comparison_Testville_12_dir1_gravity-sa_seed1234.json');
    });

    it('an adjusted A→B route exports its source and via points as [lat, lon]', async () => {
        const run = await runStationPlan(input({ route: adjusted }));
        const data = buildComparisonExport(run, 'grid-sa');
        expect(data).toMatchObject({
            city: null, route_source: 'adjusted', via_points: [[1.305, 103.82]],
            route_id: null, direction_id: null, shape_id: null, real_stops: [],
            method: 'grid-sa', method_used: 'grid-sa',
            gravityPeakCount: null, gravityPeakFallback: false,
        });
    });

    it('a fixed station count exports null count-search fields', async () => {
        const run = await runStationPlan(input({ customStationCount: 4 }));
        expect(buildComparisonExport(run, 'grid-sa')).toMatchObject({
            optimalP: null, scores: null, coverages: null, maxStations: null, countMethod: null,
            coverageTarget: null, coverageTargetReached: null,
            stationCountMode: 'fixed', requestedStationCount: 4, gravityPotentialRadius: null,
        });
    });

    it('app settings: s_min and the potential radius reach the planner and the export', async () => {
        expect(APP_PLAN_SETTINGS).toEqual({ minStopSpacing: 150, gravityRadius: 700 });
        const run = await runStationPlan(input({ method: 'gravity-sa', ...APP_PLAN_SETTINGS }));
        expect(vi.mocked(planner.findOptimalStationCountGravitySa).mock.calls[0][0]).toMatchObject({ minStopSpacing: 150, maxPOIDist: 700 });
        expect(buildComparisonExport(run, 'gravity-sa').gravityPotentialRadius).toBe(700);

        await runStationPlan(input({ method: 'gravity-sa', customStationCount: 3, ...APP_PLAN_SETTINGS }));
        expect(vi.mocked(planner.planStationsGravitySa).mock.calls[0][0]).toMatchObject({ minStopSpacing: 150, maxPOIDist: 700 });
    });

    it('without them (batch runs) the planner keeps its own defaults', async () => {
        await runStationPlan(input({ method: 'gravity-sa' }));
        const opts = vi.mocked(planner.findOptimalStationCountGravitySa).mock.calls[0][0];
        expect(opts.minStopSpacing).toBeUndefined();
        expect(opts.maxPOIDist).toBeUndefined();
    });

    it('withInputs adds the route path and the POI keys, in the order used', async () => {
        const keyed: POI[] = [{ ...pois[0], id: '123', osmType: 'way' }, { ...pois[0], id: '123', osmType: 'node' }];
        const run = await runStationPlan(input({ route: adjusted, pois: keyed }));
        const data = buildComparisonExport(run, 'grid-sa', { withInputs: true });
        expect(data.routePath).toEqual([[1.30, 103.80], [1.305, 103.82], [1.31, 103.83]]);
        expect(data.poiKeys).toEqual(['way/123', 'node/123']);
        expect(buildComparisonExport(run, 'grid-sa')).not.toHaveProperty('poiKeys');
    });

    it('records the starred categories, the φ applied to each and the POIs per category', async () => {
        const mixed = ['food', 'park', 'food', 'school'].map((categoryLabel, i): POI => ({ ...pois[0], id: String(i), categoryLabel }));
        const exportWith = async (priorityCategories: string[]) => buildComparisonExport(
            await runStationPlan(input({ pois: mixed, allCategories: ['food', 'park', 'school'], priorityCategories })), 'grid-sa');

        expect(await exportWith(['park'])).toMatchObject({
            priorityCategories: ['park'],
            phiByCategory: { food: 1, park: 1.5, school: 1 },
            poiCountByCategory: { food: 2, park: 1, school: 1 },
        });
        expect(await exportWith([])).toMatchObject({ priorityCategories: [], phiByCategory: { food: 1, park: 1, school: 1 } });
        // Everything starred is the same as nothing starred
        expect((await exportWith(['food', 'park', 'school'])).phiByCategory).toEqual({ food: 1, park: 1, school: 1 });
    });
});
