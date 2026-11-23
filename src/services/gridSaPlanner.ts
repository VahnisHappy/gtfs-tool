/**
 * Grid-SA station planning: SIC + SA over a uniform candidate grid along
 * the route (about one candidate per 100 m). See stationPlannerCore.ts for
 * the shared engine.
 */

import type { Point } from '../types';
import { cumulativeDistances, interpolateAlongPath } from '../factory';
import {
    DEFAULT_MAX_CANDIDATES,
    resolvePath,
    routeLength,
    runCountSearch,
    runPlacement,
    timed,
    withSeed,
} from './stationPlannerCore';
import type { Candidate, CountResult, PlanResult, StationCountOptions, StationPlanOptions } from './stationPlannerCore';

/** Candidate spacing of the uniform grid (m) */
const CANDIDATE_SPACING_M = 100;
/** Fewest candidates on any route, so short routes still give SA a choice */
export const MIN_CANDIDATES = 75;

/**
 * Candidate count N for a route — the SAME for Grid-SA and Gravity-SA
 * method: one per 100 m, at least MIN_CANDIDATES, at most `maxCandidates`
 * (default 200). Depends only on the route, so the count search and the
 * placement use the same set.
 */
export function candidateCountForRoute(path: Point[], maxCandidates: number = DEFAULT_MAX_CANDIDATES): number {
    return Math.min(maxCandidates, Math.max(MIN_CANDIDATES, Math.ceil(routeLength(path) / CANDIDATE_SPACING_M)));
}

/** `count` evenly spaced interior points along the route, with their chainage */
export function evenlySpacedCandidates(path: Point[], count: number): Candidate[] {
    const cumDists = cumulativeDistances(path);
    const length = cumDists[cumDists.length - 1];
    return Array.from({ length: count }, (_, i) => {
        const chainage = (length * (i + 1)) / (count + 1);
        return { point: interpolateAlongPath(path, cumDists, chainage), chainage };
    });
}

/** The Grid-SA grid for a route: N evenly spaced candidates */
export function gridSaCandidates(path: Point[], maxCandidates?: number): Candidate[] {
    const count = candidateCountForRoute(path, maxCandidates);
    return timed(`candidate generation (Grid-SA, ${count})`, () => evenlySpacedCandidates(path, count));
}

/**
 * Plan stations using SIC + Simulated Annealing (Grid-SA: evenly spaced candidates).
 * Same candidate grid as findOptimalStationCountGridSa; a station count that can't
 * be MIN_STOP_SPACING_M apart is clamped (diagnostics.stationCountClamped).
 */
export async function planStationsGridSa(options: StationPlanOptions): Promise<PlanResult> {
    const opts = withSeed(options);
    return runPlacement(opts, gridSaCandidates(resolvePath(opts), opts.maxCandidates), 'grid-sa', 'grid-sa');
}

/**
 * Find the optimal number of stations (10%-of-first-station gain rule, see runCountSearch) over the
 * Grid-SA grid. Distance matrix is computed ONCE and reused for all p.
 */
export async function findOptimalStationCountGridSa(options: StationCountOptions): Promise<CountResult> {
    const opts = withSeed(options);
    return runCountSearch(opts, gridSaCandidates(resolvePath(opts), opts.maxCandidates), 'grid-sa', 'grid-sa');
}
