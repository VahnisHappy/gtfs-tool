/**
 * Station plan runner — what the "plan stations" button does, outside React.
 *
 * Route-based: the planner always receives an explicit route path and never
 * routes on its own. In the app that path is the A→B route the user accepted
 * (suggested or adjusted with via points); a headless script can pass any
 * path, e.g. an existing GTFS route's shape (gtfsRouteReference.ts).
 *
 *   1. Station count: the count search (findOptimalStationCountGridSa*: the first p
 *      covering 90% of the coverable demand, capped by route length and stop
 *      spacing) unless a fixed count is given.
 *   2. Placement: planStationsGridSa / planStationsGravitySa.
 *
 * The same seed is passed to the count search and the placement, and is
 * reported back so a run can be replayed and exported.
 */

import { poiKey } from '../factory';
import type { CandidateMethod, ImportedRoute, PlannedStation, PlanRoute, Point, POI, RouteSource } from '../types';
import {
    SIC_BETA,
    findOptimalStationCountGridSa,
    findOptimalStationCountGravitySa,
    planStationsGridSa,
    planStationsGravitySa,
} from './stationPlanner';
import type { CountMethod, CountResult, MethodUsed, PlanResult } from './stationPlanner';
import { GRAVITY_POTENTIAL_RADIUS_M } from './gravitySaPlanner';
import { SIC_ALPHA, SIC_D0, priorityPhi } from './stationPlannerCore';
import { SAME_LOCATION_RADIUS_M, countStopLocations } from './stopProjection';
import type { PlanProgress } from './planProgress';

/** Walking radius the UI plans with (also sets the imported-route POI buffer) */
export const UI_PULL_RADIUS = 500;

export type PlanOnRouteOptions = {
    /** The route to plan along, in travel order (≥ 2 points); its ends are A and B */
    routePath: Point[],
    pois: POI[],
    /** Default: a random seed (reported in the result) */
    seed?: number,
    /** Default 'grid-sa' */
    method?: CandidateMethod,
    /** Fixed station count; omitted/null → automatic count search */
    stationCount?: number | null,
    /** Categories whose POIs get the priority boost (default: none) */
    priorityCategories?: string[],
    /** All categories present (default: those of `pois`) */
    allCategories?: string[],
    /** Walking radius in meters (default UI_PULL_RADIUS) */
    pullRadius?: number,
    /** Distance-decay exponent β (default SIC_BETA) */
    beta?: number,
    /** Throw when > 5% of distance cells fall back to straight-line distance */
    strictNetwork?: boolean,
    /** Per POI: counts toward the count search's coverage denominator (see StationCountOptions.coverable) */
    coverable?: readonly boolean[],
    /** Minimum along-route stop spacing s_min in meters (default MIN_STOP_SPACING_M) */
    minStopSpacing?: number,
    /** Gravity-SA: radius of the candidate potential in meters (default GRAVITY_POTENTIAL_RADIUS_M) */
    gravityRadius?: number,
    /** Told what the run is doing, for display only (it has no effect on the plan) */
    onProgress?: (progress: PlanProgress) => void,
}

export type PlanOnRouteResult = {
    /** Count search result; null when the count was fixed */
    count: CountResult | null,
    /** Stops placed (a fixed count above the spacing limit is lowered, see plan.diagnostics.stationCountClamped) */
    stationCount: number,
    plan: PlanResult,
    seed: number,
}

/**
 * Plan stations along an explicit route — no routing, no UI. This is the
 * entry point for headless/batch scripts.
 */
export async function planOnRoute(options: PlanOnRouteOptions): Promise<PlanOnRouteResult> {
    const { routePath, pois } = options;
    if (routePath.length < 2) {
        throw new Error(`planOnRoute needs a route with at least 2 points (got ${routePath.length})`);
    }
    const method = options.method ?? 'grid-sa';
    const seed = options.seed ?? crypto.getRandomValues(new Uint32Array(1))[0];
    const planOpts = {
        pointA: routePath[0],
        pointB: routePath[routePath.length - 1],
        pois,
        routePath,
        pullRadius: options.pullRadius ?? UI_PULL_RADIUS,
        priorityCategories: options.priorityCategories,
        allCategories: options.allCategories ?? Array.from(new Set(pois.map(p => p.categoryLabel))),
        seed,
        beta: options.beta,
        strictNetwork: options.strictNetwork,
        minStopSpacing: options.minStopSpacing,
        maxPOIDist: options.gravityRadius, // read by Gravity-SA only
        onProgress: options.onProgress,
    };
    const countOpts = { ...planOpts, coverable: options.coverable };

    let count: CountResult | null = null;
    let stationCount: number;
    if (options.stationCount != null) {
        stationCount = options.stationCount;
    } else {
        count = method === 'gravity-sa'
            ? await findOptimalStationCountGravitySa(countOpts)
            : await findOptimalStationCountGridSa(countOpts);
        stationCount = count.optimalP;
    }

    // Auto count: the search's own best selection for optimalP (no second SA run), so the
    // final stops have exactly the coverage the search measured. Fixed count: place it.
    const plan = count
        ? count.placement
        : method === 'gravity-sa'
            ? await planStationsGravitySa({ ...planOpts, stationCount })
            : await planStationsGridSa({ ...planOpts, stationCount });

    const placed = plan.diagnostics.stationCountClamped ? plan.diagnostics.maxFeasibleP : stationCount;
    return { count, stationCount: placed, plan, seed };
}

/** The plan route for an existing GTFS route (see gtfsRouteReference.existingRouteReference) */
export function importedPlanRoute(imported: ImportedRoute): PlanRoute {
    return { path: imported.shape, source: 'imported', viaPoints: [], imported };
}

export type PlanRunInput = {
    route: PlanRoute,
    pois: POI[],
    method: CandidateMethod,
    /** Categories that get φ = 1.5 (none, or all of allCategories: φ = 1 for every one) */
    priorityCategories: string[],
    allCategories: string[],
    seed: number,
    /** Fixed station count; null → automatic count search */
    customStationCount: number | null,
    pullRadius?: number,
    beta?: number,
    strictNetwork?: boolean,
    coverable?: readonly boolean[],
    /** Minimum along-route stop spacing s_min in meters (default MIN_STOP_SPACING_M) */
    minStopSpacing?: number,
    /** Gravity-SA: radius of the candidate potential in meters (default GRAVITY_POTENTIAL_RADIUS_M) */
    gravityRadius?: number,
}

export type PlanRunResult = {
    /** What the run was asked to do, for the comparison export */
    input: PlanRunInput,
    /** The route the plan ran on (exactly the path the planner received) */
    route: PlanRoute,
    /** Count search result; null when the count was fixed by the user */
    count: CountResult | null,
    stationCount: number,
    plan: PlanResult,
    /** β the run used (absent → SIC_BETA) */
    beta?: number,
}

export async function runStationPlan(input: PlanRunInput, onProgress?: (progress: PlanProgress) => void): Promise<PlanRunResult> {
    const { route } = input;
    if (route.path.length < 2) {
        const name = route.imported ? `Route ${route.imported.sourceName}` : `The ${route.source} route`;
        throw new Error(`${name} has no usable shape (needs at least 2 points)`);
    }
    const { count, stationCount, plan } = await planOnRoute({
        routePath: route.path,
        pois: input.pois,
        seed: input.seed,
        method: input.method,
        stationCount: input.customStationCount,
        priorityCategories: input.priorityCategories,
        allCategories: input.allCategories,
        pullRadius: input.pullRadius,
        beta: input.beta,
        strictNetwork: input.strictNetwork,
        coverable: input.coverable,
        minStopSpacing: input.minStopSpacing,
        gravityRadius: input.gravityRadius,
        onProgress,
    });
    return { input, route, count, stationCount, plan, ...(input.beta !== undefined ? { beta: input.beta } : {}) };
}

/** Status line for a run's route */
export function routeStatusLabel(route: PlanRoute): string {
    switch (route.source) {
        case 'suggested':
            return 'suggested route (accepted)';
        case 'adjusted':
            return `adjusted route (${route.viaPoints.length} via point${route.viaPoints.length !== 1 ? 's' : ''})`;
        case 'imported': {
            const r = route.imported;
            const name = r?.shortName ?? r?.routeId ?? '?';
            return `on route ${name}${r?.directionId != null ? ` (dir ${r.directionId})` : ''}`;
        }
    }
}

// ---------------------------------------------------------------------------
// Comparison export
// ---------------------------------------------------------------------------

export type ComparisonExport = {
    city: string | null,
    /** 'suggested' / 'adjusted': the A→B route the user accepted; 'imported': a GTFS route's shape */
    route_source: RouteSource,
    /** Via points of an adjusted route, in travel order, [lat, lon] */
    via_points: [number, number][],
    route_id: string | null,
    direction_id: string | null,
    shape_id: string | null,
    /** The route's real GTFS stops in stop_sequence order, each stop_id once, [lat, lon] ([] unless imported) */
    real_stops: [number, number][],
    /** Real stop count = unique stop_ids (null unless imported) */
    real_stop_count: number | null,
    /** Model stops as distinct locations: stops within 50 m of each other count once */
    model_location_count: number,
    /** Method the user requested */
    method: CandidateMethod,
    /** Candidates actually used: 'gravity-sa', 'gravity-sa+fill' (peaks topped up to N), or 'grid-sa' (< 2 peaks) */
    method_used: MethodUsed,
    seed: number,
    /** Attractiveness exponent α */
    alpha: number,
    beta: number,
    /** Reference distance D0 of the distance decay (m) */
    D0: number,
    /** Walking radius of the objective and the coverage (m) */
    pullRadius: number,
    /** Gravity-SA only: POIs within this straight-line distance (m) shape the candidate potential */
    gravityPotentialRadius: number | null,
    /** Priority category ids: those the user starred ([] = none); batch runs pass every category */
    priorityCategories: string[],
    /** φ(c) applied per category id: 1.5 for priority ones, all 1 when none or every one is priority */
    phiByCategory: Record<string, number>,
    /** POIs the run planned with, per category id */
    poiCountByCategory: Record<string, number>,
    objective: string,
    /** 'auto': the count search chose the station count; 'fixed': the user set it */
    stationCountMode: 'auto' | 'fixed',
    /** The station count the user asked for (null with the count search) */
    requestedStationCount: number | null,
    /** Share of coverable demand the count search targets (null with a fixed count) */
    coverageTarget: number | null,
    /** optimalP reached coverageTarget (null with a fixed count) */
    coverageTargetReached: boolean | null,
    /** Count search result; null when the station count was fixed by the user */
    optimalP: number | null,
    /** Monotone best accessibility score per p = 1..n from the count search (null with a fixed count) */
    scores: number[] | null,
    /** Share of coverable demand covered at each p = 1..n (null with a fixed count) */
    coverages: number[] | null,
    /** Largest p the count search could try (from route length) */
    maxStations: number | null,
    countMethod: CountMethod | null,
    /** Candidates the placement chose from (same N for both methods) */
    candidateCount: number,
    /** Gravity-SA only: potential peaks used as candidates */
    gravityPeakCount: number | null,
    /** Gravity-SA only: evenly spaced positions added to reach N */
    fillCount: number | null,
    /** Gravity-SA only: fewer than 2 peaks, so the Grid-SA candidates were used */
    gravityPeakFallback: boolean,
    /** s_min: minimum along-route gap enforced between stops (m) */
    minStopSpacing: number,
    /** Smallest along-route gap between consecutive placed stops (m; null for < 2 stops) */
    achievedMinSpacing: number | null,
    /** Most stops that fit minStopSpacing apart on this route's candidates */
    maxFeasibleP: number,
    /** The requested station count was lowered to maxFeasibleP */
    stationCountClamped: boolean,
    /** Walking distances replaced by straight-line × 1.3 (data quality) */
    fallbackCellCount: number,
    /** Pairs beyond the matrix cutoff, never requested (out of walking range, not fallback) */
    skippedCellCount: number,
    totalCells: number,
    /** Model stops in route order, [lat, lon] */
    stops: [number, number][],
    /** The path the run planned along, in travel order, [lat, lon] (withInputs only) */
    routePath?: [number, number][],
    /** The POIs the run computed with, in the order used, as OSM "type/id", e.g. "node/123" (withInputs only) */
    poiKeys?: string[],
}

/**
 * A run's settings and result, as JSON. withInputs adds the route path and the
 * POI keys: the app's export has them; batch run files don't, as the batch
 * keeps its routes and POI snapshots as files.
 */
export function buildComparisonExport(
    run: PlanRunResult, method: CandidateMethod, { withInputs = false }: { withInputs?: boolean } = {},
): ComparisonExport {
    const { diagnostics } = run.plan;
    const { input } = run;
    const importedRoute = run.route.imported;
    const poiCountByCategory: Record<string, number> = {};
    for (const poi of input.pois) poiCountByCategory[poi.categoryLabel] = (poiCountByCategory[poi.categoryLabel] ?? 0) + 1;
    const latLon = (p: Point) => [p.lat, p.lng] as [number, number];
    // Stations are numbered in candidate order, which is route order for both methods
    const stops = [...run.plan.stations]
        .sort((a: PlannedStation, b: PlannedStation) => a.index - b.index)
        .map(s => [s.position.lat, s.position.lng] as [number, number]);
    return {
        city: importedRoute?.city ?? null,
        route_source: run.route.source,
        via_points: run.route.viaPoints.map(latLon),
        route_id: importedRoute?.routeId ?? null,
        direction_id: importedRoute?.directionId ?? null,
        shape_id: importedRoute?.shapeId ?? null,
        real_stops: (importedRoute?.realStops ?? []).map(latLon),
        real_stop_count: importedRoute ? new Set(importedRoute.realStopIds).size : null,
        model_location_count: countStopLocations(run.plan.stations.map(s => s.position), SAME_LOCATION_RADIUS_M),
        method,
        method_used: diagnostics.methodUsed,
        seed: diagnostics.seed,
        alpha: SIC_ALPHA,
        beta: run.beta ?? SIC_BETA,
        D0: SIC_D0,
        pullRadius: input.pullRadius ?? UI_PULL_RADIUS,
        gravityPotentialRadius: method === 'gravity-sa' ? input.gravityRadius ?? GRAVITY_POTENTIAL_RADIUS_M : null,
        priorityCategories: [...input.priorityCategories],
        phiByCategory: Object.fromEntries(input.allCategories.map(c => [c, priorityPhi(c, input.priorityCategories, input.allCategories)])),
        poiCountByCategory,
        objective: diagnostics.objective,
        stationCountMode: run.count ? 'auto' : 'fixed',
        requestedStationCount: input.customStationCount,
        coverageTarget: run.count?.diagnostics.coverageTarget ?? null,
        coverageTargetReached: run.count?.diagnostics.coverageTargetReached ?? null,
        optimalP: run.count?.optimalP ?? null,
        scores: run.count?.scores ?? null,
        coverages: run.count?.coverages ?? null,
        maxStations: run.count?.diagnostics.maxStations ?? null,
        countMethod: run.count?.diagnostics.countMethod ?? null,
        candidateCount: diagnostics.candidateCount,
        gravityPeakCount: diagnostics.gravityPeakCount ?? null,
        fillCount: diagnostics.fillCount ?? null,
        gravityPeakFallback: diagnostics.gravityPeakFallback ?? false,
        minStopSpacing: diagnostics.minStopSpacing,
        achievedMinSpacing: diagnostics.achievedMinSpacing,
        maxFeasibleP: diagnostics.maxFeasibleP,
        stationCountClamped: diagnostics.stationCountClamped,
        fallbackCellCount: diagnostics.fallbackCellCount,
        skippedCellCount: diagnostics.skippedCellCount,
        totalCells: diagnostics.totalCells,
        stops,
        ...(withInputs ? { routePath: run.route.path.map(latLon), poiKeys: input.pois.map(poiKey) } : {}),
    };
}

export function comparisonExportFileName(data: ComparisonExport): string {
    const parts = [data.city, data.route_id, data.direction_id !== null ? `dir${data.direction_id}` : null, data.method, `seed${data.seed}`]
        .filter((p): p is string => p !== null)
        .map(p => p.replace(/[^\w.-]+/g, '_'));
    return `comparison_${parts.join('_')}.json`;
}
