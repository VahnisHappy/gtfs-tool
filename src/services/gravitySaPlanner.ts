/**
 * Gravity-SA station planning: SIC + SA over candidates placed at peaks of a
 * POI gravity potential along the route. Uses the same candidate count N as
 * Grid-SA: the strongest peaks up to N, filled with evenly spaced
 * positions when there are fewer ('gravity-sa+fill'). With fewer than 2 peaks
 * Grid-SA is used and reported as such. See
 * stationPlannerCore.ts for the shared engine.
 */

import type { Point, POI } from '../types';
import { cumulativeDistances, haversine, interpolateAlongPath, poiToPoint } from '../factory';
import { candidateCountForRoute, findOptimalStationCountGridSa, planStationsGridSa } from './gridSaPlanner';
import {
    DEFAULT_MAX_CANDIDATES,
    MIN_SIC_DIST,
    SIC_BETA,
    resolvePath,
    runCountSearch,
    runPlacement,
    timed,
    withSeed,
} from './stationPlannerCore';
import type {
    Candidate,
    CountResult,
    MethodUsed,
    PlanDiagnostics,
    PlanResult,
    StationCountOptions,
    StationPlanOptions,
} from './stationPlannerCore';

/** Fill positions keep at least this distance (along the route, m) from every peak */
export const FILL_MIN_PEAK_DIST_M = 75;

/** POIs farther than this (straight line, m) from a route point don't add to its potential */
export const GRAVITY_POTENTIAL_RADIUS_M = 1000;

export interface GravitySaOptions {
    /** Potential sampling interval along the route in meters (default 20) */
    sampleInterval?: number;
    /** Minimum spacing between accepted potential peaks in meters (default 150) */
    peakMinDist?: number;
    /** POIs farther than this (straight line) do not contribute to the potential (default 1000) */
    maxPOIDist?: number;
}

// ---------------------------------------------------------------------------
// Gravity Potential Field — candidate generation method
// ---------------------------------------------------------------------------

/**
 * Pull of the POIs at a point along the route:
 *   Potential(p) = Σ(POIs j within maxDist) wj / max(dij, MIN_SIC_DIST)^β
 *
 * β is the run's β (PlanOptions.beta, default SIC_BETA), so candidate
 * generation and the SA objective always share it. Distances are clamped to
 * the same 25 m floor as the SIC score, so a POI on the route can't make the
 * pull infinite. D0 is not applied: (d / D0)^−β = D0^β · d^−β only rescales
 * the potential, which leaves every peak where it is.
 *
 * Uses haversine: the route is sampled every ~20 m, far too many points for
 * network routing, and straight-line distance is fine for ranking peaks.
 */
export function computeGravityPotential(
    point: Point,
    pois: POI[],
    beta: number = SIC_BETA,
    maxDist: number = GRAVITY_POTENTIAL_RADIUS_M,
): number {
    let potential = 0;
    for (const poi of pois) {
        const dist = haversine(point, poiToPoint(poi));
        if (dist > maxDist) continue;
        potential += poi.weight / Math.pow(Math.max(dist, MIN_SIC_DIST), beta);
    }
    return potential;
}

type Peak = { dist: number, point: Point, potential: number };

/**
 * Local maxima of the potential along the route:
 * 1. Sample the potential every sampleInterval meters
 * 2. Local maxima: ≥ previous sample and > next sample (a plateau
 *    contributes its last sample), with positive potential
 * 3. Non-max suppression: strongest first, keep a peak only if it is
 *    ≥ peakMinDist from every peak already kept, up to maxCandidates
 * 4. Return the kept peaks in route order
 */
export function findGravityPeaks(
    path: Point[],
    pois: POI[],
    {
        sampleInterval = 20,
        peakMinDist = 150,
        beta = SIC_BETA,
        maxPOIDist = GRAVITY_POTENTIAL_RADIUS_M,
        maxCandidates = DEFAULT_MAX_CANDIDATES,
    }: {
        sampleInterval?: number;
        peakMinDist?: number;
        beta?: number;
        maxPOIDist?: number;
        maxCandidates?: number;
    } = {},
): Peak[] {
    const cumDists = cumulativeDistances(path);
    const totalDistance = cumDists[cumDists.length - 1];

    const samples: Peak[] = [];
    for (let d = 0; d <= totalDistance; d += sampleInterval) {
        const point = interpolateAlongPath(path, cumDists, d);
        samples.push({ dist: d, point, potential: computeGravityPotential(point, pois, beta, maxPOIDist) });
    }

    const maxima: Peak[] = [];
    for (let i = 1; i <= samples.length - 2; i++) {
        const isLocalMax =
            samples[i].potential >= samples[i - 1].potential &&
            samples[i].potential > samples[i + 1].potential;
        if (isLocalMax && samples[i].potential > 0) {
            maxima.push(samples[i]);
        }
    }

    // Strongest first (stable sort keeps route order on ties)
    maxima.sort((a, b) => b.potential - a.potential);
    const accepted: Peak[] = [];
    for (const peak of maxima) {
        if (accepted.length >= maxCandidates) break;
        if (accepted.every(a => Math.abs(a.dist - peak.dist) >= peakMinDist)) {
            accepted.push(peak);
        }
    }
    return accepted.sort((a, b) => a.dist - b.dist);
}

/**
 * `need` evenly spaced positions along the route, each ≥ minDist (along the
 * route) from every peak. Deterministic: lay a grid of m evenly spaced
 * positions, drop those too close to a peak, and grow m until at least
 * `need` remain; then take `need` of them spread evenly over the survivors.
 * Returns fewer only if the peaks leave almost no room on the route.
 */
export function fillPositions(
    path: Point[],
    peakChainages: readonly number[],
    need: number,
    minDist: number = FILL_MIN_PEAK_DIST_M,
): Candidate[] {
    if (need <= 0) return [];
    const cumDists = cumulativeDistances(path);
    const length = cumDists[cumDists.length - 1];
    if (!(length > 0)) return [];
    const farFromPeaks = (d: number) => peakChainages.every(p => Math.abs(p - d) >= minDist);

    // Route length outside the peaks' exclusion zones → a starting grid size that should suffice
    const zones = peakChainages
        .map(p => [Math.max(0, p - minDist), Math.min(length, p + minDist)] as const)
        .sort((x, y) => x[0] - y[0]);
    let covered = 0;
    let reach = 0;
    for (const [lo, hi] of zones) {
        if (hi > reach) {
            covered += hi - Math.max(lo, reach);
            reach = hi;
        }
    }
    const freeLength = length - covered;
    if (freeLength <= 0) return [];

    const maxGrid = need * 50;
    let survivors: number[] = [];
    for (let m = Math.max(need, Math.ceil((need * length) / freeLength)); m <= maxGrid; m++) {
        survivors = [];
        for (let i = 1; i <= m; i++) {
            const d = (length * i) / (m + 1);
            if (farFromPeaks(d)) survivors.push(d);
        }
        if (survivors.length >= need) break;
    }
    const picked = survivors.length <= need
        ? survivors
        : Array.from({ length: need }, (_, j) => survivors[Math.floor(((j + 0.5) * survivors.length) / need)]);
    return picked.map(chainage => ({ point: interpolateAlongPath(path, cumDists, chainage), chainage }));
}

export type GravitySaCandidates =
    | { kind: 'grid-sa', peakCount: number, reason: string }
    | { kind: 'gravity-sa', candidates: Candidate[], peakCount: number, fillCount: number, methodUsed: MethodUsed };

/**
 * Candidates for Gravity-SA — N of them, N being Grid-SA's
 * candidate count for this route:
 *   - the strongest potential peaks (≥ peakMinDist apart), up to N
 *   - fewer than N peaks → filled with evenly spaced positions ≥ 75 m from
 *     every peak, up to N ('gravity-sa+fill')
 *   - fewer than 2 peaks → Grid-SA ('grid-sa', gravityPeakFallback)
 */
export function gravitySaCandidates(
    path: Point[],
    opts: { pois: POI[], beta?: number, maxCandidates?: number } & GravitySaOptions,
): GravitySaCandidates {
    const n = candidateCountForRoute(path, opts.maxCandidates);
    const peaks = timed('candidate generation (gravity peaks)', () => findGravityPeaks(path, opts.pois, {
        sampleInterval: opts.sampleInterval,
        peakMinDist: opts.peakMinDist,
        beta: opts.beta, // share β with the SA objective in this run
        maxPOIDist: opts.maxPOIDist,
        maxCandidates: n,
    }));

    if (peaks.length < 2) {
        return { kind: 'grid-sa', peakCount: peaks.length, reason: `only ${peaks.length} gravity-potential peak(s); used Grid-SA` };
    }

    const fill = fillPositions(path, peaks.map(p => p.dist), n - peaks.length);
    if (peaks.length + fill.length < n) {
        console.warn(`[StationPlanner] Gravity-SA: ${peaks.length} peaks + ${fill.length} fill positions < ${n} candidates (no room left on the route)`);
    }
    const candidates = [...peaks.map(p => ({ point: p.point, chainage: p.dist })), ...fill]
        .sort((a, b) => a.chainage - b.chainage);
    return {
        kind: 'gravity-sa',
        candidates,
        peakCount: peaks.length,
        fillCount: fill.length,
        methodUsed: fill.length > 0 ? 'gravity-sa+fill' : 'gravity-sa',
    };
}

function gravitySaDiagnostics<R extends { diagnostics: PlanDiagnostics, placement?: PlanResult }>(result: R, set: GravitySaCandidates): R {
    const tag = <D extends PlanDiagnostics>(d: D): D => ({
        ...d,
        methodRequested: 'gravity-sa',
        gravityPeakCount: set.peakCount,
        fillCount: set.kind === 'gravity-sa' ? set.fillCount : 0,
        gravityPeakFallback: set.kind === 'grid-sa',
        ...(set.kind === 'grid-sa' ? { fallbackReason: set.reason } : {}),
    });
    return {
        ...result,
        diagnostics: tag(result.diagnostics),
        // A count search's placement carries the same labels
        ...(result.placement ? { placement: { ...result.placement, diagnostics: tag(result.placement.diagnostics) } } : {}),
    };
}

// ---------------------------------------------------------------------------
// Exported planning functions — Gravity-SA (potential-peak candidates)
// ---------------------------------------------------------------------------

/**
 * Plan stations using gravity potential candidates + SIC + SA, over the same
 * candidate set as the count search (see gravitySaCandidates; diagnostics say
 * whether peaks were filled or Grid-SA was used).
 */
export async function planStationsGravitySa(options: StationPlanOptions & GravitySaOptions): Promise<PlanResult> {
    const opts = withSeed(options);
    const set = gravitySaCandidates(resolvePath(opts), opts);

    if (set.kind === 'grid-sa') {
        console.warn(`Gravity fallback: ${set.reason}`);
        return gravitySaDiagnostics(await planStationsGridSa(opts), set);
    }
    return gravitySaDiagnostics(await runPlacement(opts, set.candidates, 'gravity-sa', set.methodUsed), set);
}

/** Same as findOptimalStationCountGridSa() but over Gravity-SA candidates. */
export async function findOptimalStationCountGravitySa(
    options: StationCountOptions & GravitySaOptions,
): Promise<CountResult> {
    const opts = withSeed(options);
    const set = gravitySaCandidates(resolvePath(opts), opts);

    if (set.kind === 'grid-sa') {
        console.warn(`Gravity fallback: ${set.reason}`);
        return gravitySaDiagnostics(await findOptimalStationCountGridSa(opts), set);
    }
    return gravitySaDiagnostics(await runCountSearch(opts, set.candidates, 'gravity-sa', set.methodUsed), set);
}
