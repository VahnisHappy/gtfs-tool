/**
 * Station Planner core — SIC + Simulated Annealing with Precomputed Walking Distances
 *
 * Shared engine for both candidate methods. Module layout:
 *   - stationPlannerCore.ts     attractiveness, SIC, SA, placement and elbow
 *                               pipelines (this file)
 *   - walkingDistanceMatrix.ts  chunked OSRM distance matrix + haversine fallback
 *   - gridSaPlanner.ts        uniform candidate grid (Grid-SA)
 *   - gravitySaPlanner.ts         potential-peak candidates (Gravity-SA)
 *   - stationPlanner.ts         public entry point, re-exports the API
 * Geometry helpers (haversine, path interpolation) live in factory/, the
 * OSRM HTTP client in api.ts (osrmApi), and PlannedStation / CandidateMethod
 * in types/.
 *
 * Exports not re-exported by stationPlanner.ts are internal to the planner
 * modules.
 *
 * Architecture:
 *   1. Generate candidate stop positions along the route
 *      (uniform spacing for Grid-SA, gravity-potential peaks for Gravity-SA)
 *   2. Fetch walking-network distance matrix via self-hosted OSRM table
 *      service (/table/v1/foot/), chunked — see walkingDistanceMatrix.ts
 *   3. Precompute station attractiveness (wj) for each candidate ONCE
 *   4. Run Simulated Annealing — the SIC objective reads from the precomputed
 *      matrix and cache via O(1) lookups, never calling live distance functions.
 *      Default objective is 'accessibility':
 *        Z = Σi αi · log(1 + Σj∈Ni wj^α · (dij / D0)^−β)
 *      with α = 1, β = 2 (Liang et al. 2018), D0 = 100 m, and dij clamped
 *      to ≥ 25 m. Distances are normalized by D0 because log(1+x) is not
 *      scale-invariant: in raw meters dij^−β is ~1e-5, log(1+x) ≈ x and the
 *      diminishing returns never engage, so the unit choice changes which
 *      stops SA selects. The 25 m clamp is roughly the snapping/geocoding
 *      noise floor, so a POI "at" a stop can't dominate the sum.
 *      'coverage' (the original Huff-share SIC) is kept for comparison only.
 *   5. Haversine is retained only for:
 *      (a) nearbyPOIs display list when no matrix row is available
 *      (b) computeGravityPotential() dense route sampling (pre-candidate selection)
 *   6. Fallback: if OSRM is unreachable, a chunk fails, or OSRM returns null
 *      for unreachable pairs, the affected cells degrade to haversine × 1.3
 *      circuity factor, with a console warning. fallbackCellCount in
 *      PrecomputedData tracks how many cells used the fallback for
 *      data-quality reporting. With strictNetwork, more than 5% fallback
 *      cells is an error instead of a silent degradation.
 */

import type { CandidateMethod, PlannedStation, Point, POI } from '../types';
import { cumulativeDistances, haversine, poiToPoint } from '../factory';
import { fetchWalkingDistanceMatrix, residentialColumnSplit } from './walkingDistanceMatrix';
import type { DistanceMatrix } from './walkingDistanceMatrix';
import type { PlanProgress } from './planProgress';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** strictNetwork rejects a matrix with more than this share of fallback cells */
const STRICT_NETWORK_MAX_FALLBACK_RATIO = 0.05;

export const DEFAULT_MAX_CANDIDATES = 200;

/** Station cap for the count search: one stop per this many meters of route... */
const STATION_CAP_SPACING_M = 250;
/** ...clamped to this range */
const STATION_CAP_MIN = 2;
const STATION_CAP_MAX = 80;

/**
 * Minimum distance ALONG THE ROUTE between any two selected stops,
 * including fixed endpoints. SA only ever visits selections that respect it.
 */
export const MIN_STOP_SPACING_M = 300;

/**
 * Count search target: the smallest p whose stops cover this share of the
 * coverable demand (POI weight within walking reach of at least one candidate).
 */
export const COVERAGE_TARGET = 0.90;
/** Stopping rule identifier, reported in diagnostics and the export */
export const COUNT_METHOD = 'coverage-target-90';
export type CountMethod = typeof COUNT_METHOD;

/**
 * The count the coverage rule picks from coverages[k] (coverage at p = k + 1):
 * the first p reaching `target`; if none does, the first p with the highest
 * coverage. 1 for an empty curve.
 */
export function coverageCountFor(coverages: readonly number[], target: number = COVERAGE_TARGET): { p: number, reached: boolean } {
    const hit = coverages.findIndex(c => c >= target);
    if (hit >= 0) return { p: hit + 1, reached: true };
    if (coverages.length === 0) return { p: 1, reached: false };
    return { p: coverages.indexOf(Math.max(...coverages)) + 1, reached: false };
}

/** Route length in meters along the path */
export function routeLength(path: Point[]): number {
    return path.length < 2 ? 0 : cumulativeDistances(path)[path.length - 1];
}

/**
 * Most stations the count search tries on a route: one per 250 m of route,
 * clamped to [2, 80]. Depends only on the route, so Grid-SA and Gravity-SA
 * (and the count search and the placement) agree on it.
 */
export function stationCapForLength(lengthMeters: number): number {
    return Math.min(STATION_CAP_MAX, Math.max(STATION_CAP_MIN, Math.ceil(lengthMeters / STATION_CAP_SPACING_M)));
}

/** stationCapForLength, never more than the free (non-fixed) candidates */
export function maxStationsForRoute(lengthMeters: number, candidateCount: number, fixedCount = 0): number {
    return Math.min(stationCapForLength(lengthMeters), Math.max(0, candidateCount - fixedCount));
}

// ---------------------------------------------------------------------------
// Types for precomputed distance data
// ---------------------------------------------------------------------------

/** Precomputed cache of station attractiveness (wj) keyed by candidate index */
export type AttractivenessCache = Map<number, number>;

/** Bundle of precomputed data passed into SIC/SA instead of live computation */
export interface PrecomputedData {
    distMatrix: DistanceMatrix;
    attractivenessCache: AttractivenessCache;
    /** Number of matrix cells that used haversine×1.3 fallback (for thesis data-quality) */
    fallbackCellCount: number;
    /** Cells beyond the matrix cutoff, never requested (Infinity in distMatrix) */
    skippedCellCount?: number;
}

// ---------------------------------------------------------------------------
// Exported domain types
// ---------------------------------------------------------------------------

/**
 * SA objective:
 *   - 'accessibility' (default): Z = Σi αi · log(1 + Σj∈Ni wj^α · (dij / D0)^−β),
 *     which responds to distance, attractiveness, α, β and priority boosts.
 *   - 'coverage': the original SIC/Huff sum, kept for comparison only. It
 *     reduces to weighted coverage (see computeSIC), so wj, α, β, D0 and
 *     priority boosts don't affect placement.
 */
export type SICObjective = 'coverage' | 'accessibility';

export interface SICParams {
    objective?: SICObjective;
    alpha?: number;
    beta?: number;
    /** Reference distance in meters that dij is divided by (default SIC_D0) */
    d0?: number;
}

/** Options shared by all public planning functions. */
export interface PlanOptions {
    pointA: Point;
    pointB: Point;
    pois: POI[];
    routePath?: Point[];
    /** Willingness-to-walk radius in meters (default 500) */
    pullRadius?: number;
    priorityCategories?: string[];
    allCategories?: string[];
    /**
     * PRNG seed for SA. Omit for a fresh random seed per call; the seed
     * actually used is always returned in diagnostics.seed for replay.
     */
    seed?: number;
    /**
     * SA objective (default 'accessibility'). 'coverage' is the original
     * Huff-share SIC, kept for comparison only.
     */
    objective?: SICObjective;
    /** Attractiveness exponent α (default 1, Liang et al. 2018) */
    alpha?: number;
    /**
     * Distance-decay exponent β (default 2, Liang et al. 2018). Also used by
     * Gravity-SA's candidate potential so both stages share β.
     */
    beta?: number;
    /** Reference distance D0 in meters; decay is (dij / D0)^−β (default 100) */
    d0?: number;
    /** Throw instead of degrading when >5% of distance cells fall back to haversine */
    strictNetwork?: boolean;
    /** Cap on candidate count, shared by planning and count search (default 200) */
    maxCandidates?: number;
    /**
     * Add route endpoints A and B as forced stops (default false). They are
     * added on top of the optimized stops, so a plan returns stationCount + 2
     * stations.
     */
    includeEndpoints?: boolean;
    /**
     * Stops that are always selected, at given positions and chainages (e.g.
     * a route's real terminals). They are added as fixed candidates on top of
     * the optimized stops, and the spacing applies to them. Takes precedence
     * over includeEndpoints.
     */
    fixedStops?: Candidate[];
    /** Minimum along-route spacing between selected stops in meters (default MIN_STOP_SPACING_M = 300) */
    minStopSpacing?: number;
    /** Add OSRM snap offsets (coordinate → nearest walkable edge) to each cell (default true) */
    includeSnapDistance?: boolean;
    /** Told what the run is doing, for display only (it has no effect on the plan) */
    onProgress?: (progress: PlanProgress) => void;
}

export interface StationPlanOptions extends PlanOptions {
    stationCount: number;
}

export interface StationCountOptions extends PlanOptions {
    /**
     * Largest p the count search tries. Default: from the route length
     * (maxStationsForRoute). Always capped at the number of free candidates.
     */
    maxStations?: number;
    /** Share of coverable demand the chosen p must cover (default COVERAGE_TARGET = 0.90) */
    coverageTarget?: number;
    /**
     * Per POI: counts as coverable (the coverage denominator). Pass one mask
     * per route so every method is measured against the same demand. Default:
     * POIs within pullRadius walking of any of this run's candidates.
     */
    coverable?: readonly boolean[];
    /** SA restarts per p; the best score is kept (default 3) */
    nSeeds?: number;
}

export interface SADiagnostics {
    iterations: number;
    acceptedWorse: number;
    /** Initial temperature on the demand-normalized score scale */
    T0: number;
    /** Raw (unnormalized) objective value of the returned selection */
    bestScore: number;
}

/**
 * Candidate set actually used: 'gravity-sa+fill' = gravity peaks topped up with
 * evenly spaced positions to the common candidate count (see gravitySaPlanner.ts)
 */
export type MethodUsed = CandidateMethod | 'gravity-sa+fill';

/** A candidate stop: its position and its distance along the route (chainage, m) */
export type Candidate = { point: Point; chainage: number };

export interface PlanDiagnostics {
    methodRequested: CandidateMethod;
    methodUsed: MethodUsed;
    candidateCount: number;
    fallbackCellCount: number;
    /** Pairs beyond the matrix cutoff, never requested from OSRM (not fallback) */
    skippedCellCount: number;
    totalCells: number;
    sa: SADiagnostics;
    objective: SICObjective;
    /** Seed actually used (pass it back as `seed` to replay this run) */
    seed: number;
    /** Minimum along-route gap enforced between any two selected stops (m) */
    minStopSpacing: number;
    /** Smallest along-route gap between consecutive selected stops (null for < 2 stops) */
    achievedMinSpacing: number | null;
    /** Most stops the candidates allow with that spacing */
    maxFeasibleP: number;
    /** A requested station count exceeded maxFeasibleP and was lowered to it */
    stationCountClamped: boolean;
    /** Gravity-SA: potential peaks used as candidates */
    gravityPeakCount?: number;
    /** Gravity-SA: evenly spaced positions added to reach the common candidate count */
    fillCount?: number;
    /** Gravity-SA: fewer than 2 peaks, so the Grid-SA candidates were used */
    gravityPeakFallback?: boolean;
    /** Why Gravity-SA fell back */
    fallbackReason?: string;
}

export interface CountDiagnostics extends PlanDiagnostics {
    /** No POI is within walking reach of any candidate (coverable demand is 0) */
    noCoverage: boolean;
    nSeeds: number;
    /** Largest p the search was allowed to try */
    maxStations: number;
    /** Share of coverable demand optimalP had to reach */
    coverageTarget: number;
    /** optimalP reached coverageTarget (false: no feasible p did; optimalP has the best coverage) */
    coverageTargetReached: boolean;
    /** POI demand (Σ weight) within pullRadius of at least one candidate */
    coverableDemand: number;
    /** Stopping rule: first p covering ≥ coverageTarget of coverable demand */
    countMethod: CountMethod;
    /** Where the final stops came from: the search's best at optimalP, or the refinement run there */
    finalSelection: 'search' | 'refined';
    /** Coverage of the final stops (≥ coverageTarget whenever coverageTargetReached) */
    finalCoverage: number;
}

export interface PlanResult {
    stations: PlannedStation[];
    diagnostics: PlanDiagnostics;
}

export interface CountResult {
    optimalP: number;
    /**
     * The stops for optimalP: the best selection the search found at that p
     * (best of its SA restarts), so coverage and Z of the final stops are
     * exactly the ones the search measured. Use it instead of re-running SA.
     */
    placement: PlanResult;
    /** Monotone (non-decreasing) best accessibility score for p = 1..(last p tried) */
    scores: number[];
    /** Share of coverable demand covered by the best placement at each p (same length as scores) */
    coverages: number[];
    diagnostics: CountDiagnostics;
}

// ---------------------------------------------------------------------------
// Route path
// ---------------------------------------------------------------------------
export function resolvePath(opts: PlanOptions): Point[] {
    return opts.routePath && opts.routePath.length >= 2 ? opts.routePath : [opts.pointA, opts.pointB];
}

// ---------------------------------------------------------------------------
// Minimum stop spacing (along-route chainage)
// ---------------------------------------------------------------------------

/** Candidate indices ordered by chainage (ties by index) */
function orderByChainage(chainage: readonly number[]): number[] {
    return chainage.map((_, i) => i).sort((a, b) => chainage[a] - chainage[b] || a - b);
}

/**
 * Leftmost-first packing: walk the candidates in chainage order and take each
 * one that is ≥ minSpacing from the last one taken and from every fixed stop.
 * In one dimension this picks the most stops possible, so its length is the
 * maximum feasible p. Fixed stops themselves are not checked against each other.
 */
export function packFeasibleStops(chainage: readonly number[], fixed: readonly number[], minSpacing: number): number[] {
    const fixedSet = new Set(fixed);
    const fixedCh = fixed.map(i => chainage[i]);
    const picked: number[] = [];
    let last = -Infinity;
    for (const c of orderByChainage(chainage)) {
        if (fixedSet.has(c)) continue;
        if (chainage[c] - last < minSpacing) continue;
        if (fixedCh.some(f => Math.abs(chainage[c] - f) < minSpacing)) continue;
        picked.push(c);
        last = chainage[c];
    }
    return picked;
}

/** Largest number of stops (besides `fixed`) whose pairwise along-route gaps are all ≥ minSpacing */
export function maxFeasibleStops(chainage: readonly number[], fixed: readonly number[], minSpacing: number): number {
    return packFeasibleStops(chainage, fixed, minSpacing).length;
}

/** Smallest gap between consecutive chainages, or null with fewer than 2 */
export function smallestGap(chainages: readonly number[]): number | null {
    if (chainages.length < 2) return null;
    const sorted = [...chainages].sort((a, b) => a - b);
    let min = Infinity;
    for (let i = 1; i < sorted.length; i++) min = Math.min(min, sorted[i] - sorted[i - 1]);
    return min;
}

// ---------------------------------------------------------------------------
// SIC model constants
// ---------------------------------------------------------------------------

export const SIC_ALPHA = 1;  // attractiveness exponent (Liang et al. 2018)
export const SIC_BETA = 2;   // distance decay exponent (Liang et al. 2018)
export const SIC_D0 = 100;   // reference distance in meters for (dij / D0)^−β

// ---------------------------------------------------------------------------
// Seedable PRNG — mulberry32 (deterministic reproducibility for SA)
// ---------------------------------------------------------------------------

/**
 * Mulberry32: a fast, seedable 32-bit PRNG.
 * Returns a function that produces uniform floats in [0, 1) on each call.
 * Used to make Simulated Annealing fully deterministic given a fixed seed,
 * enabling reproducible thesis-quality experimental comparisons.
 */
function mulberry32(seed: number): () => number {
    return function () {
        seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/**
 * Fisher-Yates (Knuth) shuffle — produces a uniformly random permutation.
 * The sort-based `arr.sort(() => rng() - 0.5)` pattern has statistical bias;
 * Fisher-Yates is the correct O(n) unbiased algorithm.
 */
function fisherYatesShuffle<T>(arr: T[], rng: () => number): T[] {
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
}

/**
 * Fresh 32-bit seed for runs where the caller didn't fix one. Determinism is
 * kept per run: the seed is reported in diagnostics so the run can be replayed.
 */
/**
 * Seed of an independent PRNG stream for (seed, ...parts): FNV-1a over the
 * string "seed:part1:part2…", then the splitmix32 finalizer. Unlike
 * seed + p·1000 + k, different seeds never share a stream (seed 1, k = 1
 * and seed 2, k = 0 used to coincide).
 */
/** Identifies how per-run PRNG streams are derived; recorded in experiment manifests */
export const SEED_STREAM_VERSION = 'fnv1a-splitmix32/v1';

export function deriveSeed(seed: number, ...parts: number[]): number {
    const key = [seed, ...parts].join(':');
    let h = 0x811c9dc5;
    for (let i = 0; i < key.length; i++) {
        h ^= key.charCodeAt(i);
        h = Math.imul(h, 0x01000193);
    }
    // splitmix32 finalizer
    h = (h + 0x9e3779b9) | 0;
    h = Math.imul(h ^ (h >>> 16), 0x21f0aaad);
    h = Math.imul(h ^ (h >>> 15), 0x735a2d97);
    return (h ^ (h >>> 15)) >>> 0;
}

function randomSeed(): number {
    return crypto.getRandomValues(new Uint32Array(1))[0];
}

// ---------------------------------------------------------------------------
// Phase timing logs
// ---------------------------------------------------------------------------

function elapsedMs(startedAt: number): string {
    return `${Math.round(performance.now() - startedAt)} ms`;
}

/** Run a synchronous planning phase, logging its start, end and duration */
export function timed<T>(phase: string, run: () => T): T {
    console.log(`[StationPlanner] ${phase}: start`);
    const startedAt = performance.now();
    const result = run();
    console.log(`[StationPlanner] ${phase}: done in ${elapsedMs(startedAt)}`);
    return result;
}

/** Async version of timed() — logs the end once the promise settles successfully */
export async function timedAsync<T>(phase: string, run: () => Promise<T>): Promise<T> {
    console.log(`[StationPlanner] ${phase}: start`);
    const startedAt = performance.now();
    const result = await run();
    console.log(`[StationPlanner] ${phase}: done in ${elapsedMs(startedAt)}`);
    return result;
}

// ---------------------------------------------------------------------------
// Station attractiveness (wj)
// ---------------------------------------------------------------------------

/** φ(c) of a priority (starred) category; every other category has 1.0 */
export const PRIORITY_PHI = 1.5;

/**
 * Priority factor φ(c) in station attractiveness. 1.0 for every category
 * when all of them are priority: there is nothing to prefer then.
 */
export function priorityPhi(category: string, priorityCategories?: readonly string[], allCategories?: readonly string[]): number {
    return priorityCategories && allCategories
        && priorityCategories.length < allCategories.length
        && priorityCategories.includes(category)
        ? PRIORITY_PHI : 1.0;
}

/**
 * Precompute station attractiveness (wj) for ALL candidates at once.
 * Uses walking distances from the precomputed matrix instead of haversine.
 * Called ONCE before SA — result is reused across all SA iterations.
 *
 * Each POI in reach contributes poi.weight · φ(c) · (1 − dij / pullRadius).
 * poi.weight is a fixed 1.0 for every fetched POI (services/poiSearch.ts);
 * only the batch's residential cells have other weights (batch/residential.ts).
 * φ(c) is 1.5 for a category the user starred and 1.0 otherwise (priorityPhi);
 * batch runs pass every category as priority, so φ = 1 everywhere there.
 *
 * CATEGORY COUNT COMPRESSION: raw contributions are summed PER CATEGORY
 * first, then each category's subtotal is passed through log(1+x) before
 * being added to the total. Without this, a category with many nearby POIs
 * (e.g. 50 restaurants vs. 1 hospital) dominates attractiveness purely
 * through count, regardless of per-POI or priority weighting — 50 × small
 * weight can still exceed 1 × large weight under plain linear summation.
 * log(1+x) preserves monotonicity (more POIs of a category still increases
 * the score) while capping how much repeated instances of the SAME
 * category can compound relative to a category with few but meaningful
 * POIs. This mirrors the log-compression CPTAI (Yang et al. 2019) applies
 * to its station centrality index for the same reason.
 */
function precomputeAttractiveness(
    pois: POI[],
    distMatrix: DistanceMatrix,
    pullRadius: number,
    priorityCategories?: string[],
    allCategories?: string[],
): AttractivenessCache {
    const numCandidates = distMatrix.length;
    const cache = new Map<number, number>();

    for (let candidateIdx = 0; candidateIdx < numCandidates; candidateIdx++) {
        // Step 1: raw distance-decayed contribution, summed PER CATEGORY
        const categorySubtotals: Record<string, number> = {};

        for (let poiIdx = 0; poiIdx < pois.length; poiIdx++) {
            const dist = distMatrix[candidateIdx][poiIdx];
            if (dist <= pullRadius) {
                const poi = pois[poiIdx];
                const phi = priorityPhi(poi.categoryLabel, priorityCategories, allCategories);
                const contribution = poi.weight * phi * (1 - dist / pullRadius);
                categorySubtotals[poi.categoryLabel] =
                    (categorySubtotals[poi.categoryLabel] ?? 0) + contribution;
            }
        }

        // Step 2: compress each category's subtotal, THEN sum across categories.
        // log(1+x) avoids negative/undefined output at x=0 and dampens growth
        // as a single category's POI count increases, without ever decreasing
        // the score relative to having fewer POIs of that category.
        let attractiveness = 0;
        for (const subtotal of Object.values(categorySubtotals)) {
            attractiveness += Math.log(1 + subtotal);
        }

        cache.set(candidateIdx, Math.max(attractiveness, 0.01)); // avoid zero
    }

    return cache;
}

// ---------------------------------------------------------------------------
// SIC computation
// ---------------------------------------------------------------------------

/**
 * Distances are clamped to 25 m (about the snapping/geocoding noise floor) so
 * a POI exactly at a stop is counted without its decay term blowing up.
 */
export const MIN_SIC_DIST = 25;

/** Distance-decay term (dij / D0)^−β with dij clamped to MIN_SIC_DIST */
function decay(rawMeters: number, beta: number, d0: number): number {
    return Math.pow(Math.max(rawMeters, MIN_SIC_DIST) / d0, -beta);
}

/**
 * Objective over a selection given as an array (full rescore).
 *
 * Each POI's terms are added in ascending candidate index, whatever the
 * order of `selected`. The incremental scorer used inside SA adds them in the
 * same order, so both produce bit-identical scores.
 */
function scoreSelection(
    selected: readonly number[],
    pois: POI[],
    pullRadius: number,
    precomputed: PrecomputedData,
    objective: SICObjective,
    alpha: number,
    beta: number,
    d0: number,
): number {
    const { distMatrix, attractivenessCache } = precomputed;
    const order = [...selected].sort((a, b) => a - b);
    let totalZ = 0;

    for (let poiIdx = 0; poiIdx < pois.length; poiIdx++) {
        const demand = pois[poiIdx].weight; // αi

        // Denominator: Σk∈Ni wk^α * (dik/D0)^-β over selected stations within reach
        let denominator = 0;
        for (const idx of order) {
            const raw = distMatrix[idx][poiIdx];
            if (raw <= pullRadius) {
                const wk = attractivenessCache.get(idx)!;
                denominator += Math.pow(wk, alpha) * decay(raw, beta, d0);
            }
        }

        if (objective === 'accessibility') {
            totalZ += demand * Math.log(1 + denominator);
            continue;
        }

        if (denominator === 0) continue;

        // Sij for each selected station within reach
        for (const idx of order) {
            const raw = distMatrix[idx][poiIdx];
            if (raw <= pullRadius) {
                const wj = attractivenessCache.get(idx)!;
                const numerator = Math.pow(wj, alpha) * decay(raw, beta, d0);
                totalZ += (numerator / denominator) * demand;
            }
        }
    }

    return totalZ;
}

/** Per (candidate, POI) pairs within pullRadius, shared by every SA run on the same data */
type ReachTables = {
    pois: POI[],
    /** reach[c]: POIs within pullRadius of candidate c */
    reach: number[][],
    /** poiCands[i]: candidates within pullRadius of POI i, ascending */
    poiCands: number[][],
    /** poiTerms[i][k] = wj^α · decay(d) for candidate poiCands[i][k] */
    poiTerms: number[][],
};

const reachTableCache = new WeakMap<PrecomputedData, Map<string, ReachTables>>();

function reachTables(
    numCandidates: number, pois: POI[], pullRadius: number, precomputed: PrecomputedData,
    alpha: number, beta: number, d0: number,
): ReachTables {
    const key = `${numCandidates}|${pullRadius}|${alpha}|${beta}|${d0}`;
    let byKey = reachTableCache.get(precomputed);
    if (!byKey) {
        byKey = new Map();
        reachTableCache.set(precomputed, byKey);
    }
    const cached = byKey.get(key);
    if (cached && cached.pois === pois) return cached;

    const { distMatrix, attractivenessCache } = precomputed;
    const reach: number[][] = Array.from({ length: numCandidates }, () => []);
    const poiCands: number[][] = Array.from({ length: pois.length }, () => []);
    const poiTerms: number[][] = Array.from({ length: pois.length }, () => []);
    for (let c = 0; c < numCandidates; c++) {
        const wPow = Math.pow(attractivenessCache.get(c)!, alpha);
        for (let i = 0; i < pois.length; i++) {
            const raw = distMatrix[c][i];
            if (raw <= pullRadius) {
                reach[c].push(i);
                poiCands[i].push(c);
                poiTerms[i].push(wPow * decay(raw, beta, d0));
            }
        }
    }
    const tables = { pois, reach, poiCands, poiTerms };
    byKey.set(key, tables);
    return tables;
}

/**
 * Incremental objective for SA swaps. Each POI's contribution is cached; a
 * swap recomputes only the POIs within pullRadius of the removed or added
 * candidate (everyone else's sum can't change), then re-adds the cached
 * contributions in POI order. Terms are summed in the same order as
 * scoreSelection, so total() is bit-identical to a full rescore.
 */
function createIncrementalScorer(
    numCandidates: number, pois: POI[], pullRadius: number, precomputed: PrecomputedData,
    objective: SICObjective, alpha: number, beta: number, d0: number,
) {
    const { reach, poiCands, poiTerms } = reachTables(numCandidates, pois, pullRadius, precomputed, alpha, beta, d0);
    const selected = new Uint8Array(numCandidates);
    const contrib = new Float64Array(pois.length); // 'accessibility'
    const shares: number[][] = Array.from({ length: objective === 'coverage' ? pois.length : 0 }, () => []);
    const stamp = new Int32Array(pois.length);
    let epoch = 0;

    const recompute = (i: number) => {
        const cands = poiCands[i];
        const terms = poiTerms[i];
        let denominator = 0;
        for (let k = 0; k < cands.length; k++) {
            if (selected[cands[k]]) denominator += terms[k];
        }
        const demand = pois[i].weight;
        if (objective === 'accessibility') {
            contrib[i] = demand * Math.log(1 + denominator);
            return;
        }
        const out = shares[i];
        out.length = 0;
        if (denominator === 0) return;
        for (let k = 0; k < cands.length; k++) {
            if (selected[cands[k]]) out.push((terms[k] / denominator) * demand);
        }
    };
    const touch = (c: number) => {
        for (const i of reach[c]) {
            if (stamp[i] !== epoch) {
                stamp[i] = epoch;
                recompute(i);
            }
        }
    };

    return {
        reset(selection: readonly number[]) {
            selected.fill(0);
            for (const c of selection) selected[c] = 1;
            for (let i = 0; i < pois.length; i++) recompute(i);
        },
        swap(removed: number, added: number) {
            selected[removed] = 0;
            selected[added] = 1;
            epoch++;
            touch(removed);
            touch(added);
        },
        total(): number {
            let z = 0;
            if (objective === 'accessibility') {
                for (let i = 0; i < contrib.length; i++) z += contrib[i];
            } else {
                for (const out of shares) for (const v of out) z += v;
            }
            return z;
        },
    };
}

/**
 * Compute the SA objective for a given set of selected station indices.
 * Higher = better.
 *
 * 'accessibility' (default):
 *   Z = Σi αi · log(1 + Σj∈Ni wj^α · (dij / D0)^−β)
 *   Closer and more attractive stops raise Z, with diminishing returns from
 *   stacking several stops on the same POI. Units matter here: log(1+x) is
 *   not scale-invariant, so D0 sets where the diminishing returns kick in
 *   (a stop at D0 contributes wj^α · 1 before the log).
 *
 * 'coverage' (kept for comparison only) — the original SIC formulation:
 *   Sij = [ wj^α * (dij/D0)^-β / Σk∈Ni(wk^α * (dik/D0)^-β) ] * αi * Xj
 *   Z   = Σi Σj Sij
 *
 *   WHY THIS IS INVARIANT TO wj, α, β AND D0: for a fixed POI i, the Sij are
 *   Huff shares of the same denominator, so Σj Sij = αi · (Σj num_j / Σk num_k)
 *   = αi whenever at least one selected stop is within pullRadius, and 0
 *   otherwise. Z therefore collapses to Σi αi · [i is covered], i.e. weighted
 *   set coverage. Attractiveness, the exponents and the priority boost only
 *   decide how a POI's demand is SPLIT between stops (see allocateRidership),
 *   never how much demand is captured, so they cannot influence which stops
 *   SA selects.
 *
 * Distances are clamped to ≥ 25 m so a POI located exactly at a stop counts
 * without dominating the sum.
 */
export function computeSIC(
    selectedIndices: Set<number>,
    pois: POI[],
    pullRadius: number,
    precomputed: PrecomputedData,
    params: SICParams = {},
): number {
    return scoreSelection(
        [...selectedIndices], pois, pullRadius, precomputed,
        params.objective ?? 'accessibility', params.alpha ?? SIC_ALPHA, params.beta ?? SIC_BETA,
        params.d0 ?? SIC_D0,
    );
}

/**
 * Demand (Σ POI weight) within pullRadius of at least one of `indices`.
 * With all candidates it is the coverable demand; with a selection, the
 * demand that selection covers.
 */
export function demandWithinReach(
    indices: Iterable<number>,
    pois: POI[],
    pullRadius: number,
    precomputed: PrecomputedData,
    /** Only count POIs marked true (default: all) */
    only?: readonly boolean[],
): number {
    const rows = [...indices].map(i => precomputed.distMatrix[i]);
    let total = 0;
    for (let poiIdx = 0; poiIdx < pois.length; poiIdx++) {
        if (only && !only[poiIdx]) continue;
        if (rows.some(row => row[poiIdx] <= pullRadius)) total += pois[poiIdx].weight;
    }
    return total;
}

/**
 * Huff allocation of each POI's demand to the selected stops (Σi Sij per
 * stop j). A reporting output — the expected ridership share each stop
 * captures — not an optimization objective.
 */
export function allocateRidership(
    selected: Set<number>,
    pois: POI[],
    pullRadius: number,
    precomputed: PrecomputedData,
    params: Pick<SICParams, 'alpha' | 'beta' | 'd0'> = {},
): Map<number, number> {
    const alpha = params.alpha ?? SIC_ALPHA;
    const beta = params.beta ?? SIC_BETA;
    const d0 = params.d0 ?? SIC_D0;
    const { distMatrix, attractivenessCache } = precomputed;
    const ridership = new Map<number, number>();
    for (const idx of selected) ridership.set(idx, 0);

    for (let poiIdx = 0; poiIdx < pois.length; poiIdx++) {
        const terms: Array<[number, number]> = [];
        let denominator = 0;
        for (const idx of selected) {
            const raw = distMatrix[idx][poiIdx];
            if (raw <= pullRadius) {
                const wj = attractivenessCache.get(idx)!;
                const term = Math.pow(wj, alpha) * decay(raw, beta, d0);
                terms.push([idx, term]);
                denominator += term;
            }
        }
        if (denominator === 0) continue;
        for (const [idx, term] of terms) {
            ridership.set(idx, ridership.get(idx)! + (term / denominator) * pois[poiIdx].weight);
        }
    }

    return ridership;
}

// ---------------------------------------------------------------------------
// Simulated Annealing
// ---------------------------------------------------------------------------

export interface SAOptions {
    /** PRNG seed (default: random, see SAResult.seed) */
    seed?: number;
    /** Moves evaluated at each temperature level (default 100) */
    movesPerTemp?: number;
    /** Geometric cooling factor per temperature level, in (0, 1) (default 0.95) */
    coolingRate?: number;
    /**
     * Calibrate T0 from 50 random swaps so a mean-sized worsening move is
     * accepted with probability 0.8 at the start (default true).
     */
    autoCalibrate?: boolean;
    /** Initial temperature when autoCalibrate is false (normalized scale, default 1) */
    initialTemp?: number;
    /** Final temperature when autoCalibrate is false (default initialTemp × 1e-3) */
    minTemp?: number;
    /** Indices that are always selected and never swapped out (e.g. route endpoints) */
    fixed?: number[];
    sic?: SICParams;
    /**
     * How each move is scored (default 'incremental'). 'full' rescores every
     * POI; both give identical results — 'full' exists to test that.
     */
    scoring?: 'incremental' | 'full';
    /**
     * Minimum along-route spacing: chainage (m) of every candidate and the
     * minimum gap between any two selected stops, fixed ones included. When
     * given, SA only visits feasible selections, and stationCount is lowered
     * to the most the candidates allow.
     */
    spacing?: { chainage: readonly number[]; minSpacing: number };
}

export interface SAResult extends SADiagnostics {
    best: Set<number>;
    /** Seed actually used */
    seed: number;
}

const SA_CALIBRATION_SAMPLES = 50;
const SA_CALIBRATION_ACCEPT_PROB = 0.8;
const SA_MIN_TEMP_RATIO = 1e-3;
/** Deltas below this are float noise from summing the same terms in another order */
const SA_DELTA_EPSILON = 1e-12;

/**
 * Simulated Annealing to find the subset of `stationCount` stations (plus any
 * fixed ones) from a dense set of candidates that maximizes the objective.
 *
 * DETERMINISTIC GIVEN A SEED: one seedable mulberry32 PRNG drives the initial
 * shuffle, the T0 calibration samples and every move, so identical inputs +
 * seed produce identical results. If no seed is given a random one is drawn
 * and returned in SAResult.seed, so any run can be replayed. This is critical for thesis-quality comparisons
 * (Grid-SA vs. Gravity-SA must be compared under controlled randomness).
 *
 * SCHEDULE: geometric cooling from T0 to T0 × 1e-3 with `movesPerTemp`
 * moves per level. Scores are divided by total demand Σαi inside SA so the
 * temperature scale doesn't depend on POI weights or count; the returned
 * bestScore is the raw objective value.
 *
 * Callers use (movesPerTemp 100, coolingRate 0.95) both for placement runs
 * and for the count search, whose best selection at optimalP is the final
 * placement (see COUNT_SEARCH_SA).
 */
export function simulatedAnnealingSIC(
    numCandidates: number,
    stationCount: number,
    pois: POI[],
    pullRadius: number,
    precomputed: PrecomputedData,
    options: SAOptions = {},
): SAResult {
    const {
        movesPerTemp = 100,
        coolingRate = 0.95,
        autoCalibrate = true,
        fixed = [],
        sic = {},
    } = options;
    if (!(coolingRate > 0 && coolingRate < 1)) {
        throw new Error(`coolingRate must be in (0, 1), got ${coolingRate}`);
    }

    const seed = options.seed ?? randomSeed();
    const objective = sic.objective ?? 'accessibility';
    const alpha = sic.alpha ?? SIC_ALPHA;
    const beta = sic.beta ?? SIC_BETA;
    const d0 = sic.d0 ?? SIC_D0;
    const rawScore = (sel: readonly number[]) =>
        scoreSelection(sel, pois, pullRadius, precomputed, objective, alpha, beta, d0);

    const fixedSet = new Set(fixed.filter(i => i >= 0 && i < numCandidates));
    const fixedArr = [...fixedSet];
    const free = Array.from({ length: numCandidates }, (_, i) => i).filter(i => !fixedSet.has(i));
    const spacing = options.spacing && options.spacing.minSpacing > 0 ? options.spacing : undefined;

    const trivial = (sel: number[]): SAResult => ({
        best: new Set(sel), bestScore: rawScore(sel), iterations: 0, acceptedWorse: 0, T0: 0, seed,
    });
    const p = spacing
        ? Math.min(stationCount, maxFeasibleStops(spacing.chainage, fixedArr, spacing.minSpacing))
        : stationCount;
    if (p <= 0) return trivial(fixedArr);
    if (!spacing && p >= free.length) return trivial([...fixedArr, ...free]);

    // Create a single seedable RNG instance for the entire SA run
    const rng = mulberry32(seed);

    // Fisher-Yates shuffle for unbiased initial selection
    fisherYatesShuffle(free, rng);
    const F = fixedArr.length;
    let initial: number[];
    if (spacing) {
        // Seeded random greedy: take shuffled candidates that keep the spacing; if
        // that gets stuck below p, start from the leftmost packing (always feasible)
        const { chainage, minSpacing } = spacing;
        const chosenCh = fixedArr.map(i => chainage[i]);
        initial = [];
        for (const c of free) {
            if (initial.length === p) break;
            if (chosenCh.every(x => Math.abs(chainage[c] - x) >= minSpacing)) {
                initial.push(c);
                chosenCh.push(chainage[c]);
            }
        }
        if (initial.length < p) initial = packFeasibleStops(chainage, fixedArr, minSpacing).slice(0, p);
    } else {
        initial = free.slice(0, p);
    }
    const initialSet = new Set(initial);
    const work = [...fixedArr, ...initial]; // work[F..F+p) are the swappable slots
    const unselected = free.filter(c => !initialSet.has(c));

    const totalDemand = pois.reduce((sum, poi) => sum + poi.weight, 0);
    const norm = totalDemand > 0 ? totalDemand : 1;
    const incremental = (options.scoring ?? 'incremental') === 'incremental'
        ? createIncrementalScorer(numCandidates, pois, pullRadius, precomputed, objective, alpha, beta, d0)
        : null;
    incremental?.reset(work);
    const score = incremental ? () => incremental.total() / norm : () => rawScore(work) / norm;

    // Spacing bookkeeping: selected stops in chainage order, and where each unselected candidate sits
    const feasibility = spacing ? createSpacingSampler(spacing.chainage, spacing.minSpacing, work, unselected) : null;

    // Swap one selected station for one unselected candidate (self-inverse)
    const swap = (slot: number, k: number) => {
        const removed = work[F + slot];
        const added = unselected[k];
        work[F + slot] = added;
        unselected[k] = removed;
        incremental?.swap(removed, added);
        feasibility?.swap(removed, added, k);
    };
    // Next move: a slot, then a replacement. With spacing, only replacements that keep
    // every gap ≥ minSpacing are drawn; null when the slot has none (the move is skipped).
    const nextMove = (): [number, number] | null => {
        const slot = Math.floor(rng() * p);
        if (!feasibility) return [slot, Math.floor(rng() * unselected.length)];
        const k = feasibility.sampleReplacement(work[F + slot], rng);
        return k === null ? null : [slot, k];
    };

    let currentScore = score();

    let T0: number;
    let minTemp: number;
    if (autoCalibrate) {
        // Mean |δ| over random (feasible) swaps from the initial solution, then
        // T0 = -mean / ln(0.8) so exp(-mean / T0) = 0.8
        let sum = 0;
        let n = 0;
        for (let i = 0; i < SA_CALIBRATION_SAMPLES; i++) {
            const move = nextMove();
            if (!move) continue;
            const [slot, k] = move;
            swap(slot, k);
            const delta = Math.abs(score() - currentScore);
            swap(slot, k);
            if (delta > SA_DELTA_EPSILON) {
                sum += delta;
                n++;
            }
        }
        T0 = n > 0 ? -(sum / n) / Math.log(SA_CALIBRATION_ACCEPT_PROB) : 1;
        minTemp = T0 * SA_MIN_TEMP_RATIO;
    } else {
        T0 = options.initialTemp ?? 1;
        minTemp = options.minTemp ?? T0 * SA_MIN_TEMP_RATIO;
    }

    let best = work.slice();
    let bestScore = currentScore;
    let iterations = 0;
    let acceptedWorse = 0;

    for (let temp = T0; temp > minTemp; temp *= coolingRate) {
        for (let m = 0; m < movesPerTemp; m++) {
            const move = nextMove();
            iterations++;
            if (!move) continue; // no feasible replacement for this slot
            const [slot, k] = move;
            swap(slot, k);
            const neighborScore = score();
            const delta = neighborScore - currentScore;

            // Accept if better, or probabilistically if worse (Boltzmann criterion)
            if (delta > 0 || rng() < Math.exp(delta / temp)) {
                if (delta < 0) acceptedWorse++;
                currentScore = neighborScore;
                if (currentScore > bestScore) {
                    best = work.slice();
                    bestScore = currentScore;
                }
            } else {
                swap(slot, k); // reject: undo
            }
        }
    }

    return { best: new Set(best), bestScore: rawScore(best), iterations, acceptedWorse, T0, seed };
}

/**
 * Feasible-move sampler for SA under a minimum along-route spacing.
 *
 * Removing stop r leaves the other selected stops R in chainage order; a
 * replacement is feasible iff its chainage lies in one of the gaps of R
 * shrunk by minSpacing on both sides ((−∞, R₁ − s], [Rᵢ + s, Rᵢ₊₁ − s], …).
 * Candidates are kept sorted by chainage, so each gap is a contiguous range
 * found by binary search, and a replacement is drawn uniformly over all of
 * them with one rng() call.
 */
function createSpacingSampler(
    chainage: readonly number[],
    minSpacing: number,
    work: readonly number[],
    unselected: readonly number[],
) {
    const byCh = orderByChainage(chainage);
    const sortedCh = byCh.map(c => chainage[c]);
    const posInUnselected = new Int32Array(chainage.length).fill(-1);
    unselected.forEach((c, k) => { posInUnselected[c] = k; });
    // Selected stops (fixed included) by chainage
    const selected = [...work].sort((a, b) => chainage[a] - chainage[b] || a - b);

    /** First index in sortedCh with value ≥ x (or > x when strict) */
    const bound = (x: number, strict: boolean) => {
        let lo = 0;
        let hi = sortedCh.length;
        while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if (strict ? sortedCh[mid] <= x : sortedCh[mid] < x) lo = mid + 1;
            else hi = mid;
        }
        return lo;
    };

    return {
        /** Index into `unselected` of a random feasible replacement for `removed`, or null */
        sampleReplacement(removed: number, rng: () => number): number | null {
            const ranges: Array<[number, number]> = [];
            let total = 0;
            let prev = -Infinity;
            const addGap = (left: number, right: number) => {
                if (left > right) return;
                const a = bound(left, false);
                const b = bound(right, true);
                if (b > a) {
                    ranges.push([a, b]);
                    total += b - a;
                }
            };
            for (const c of selected) {
                if (c === removed) continue;
                addGap(prev + minSpacing, chainage[c] - minSpacing);
                prev = chainage[c];
            }
            addGap(prev + minSpacing, Infinity);
            // The removed stop itself may sit in a gap; it is not a replacement
            const removedPos = byCh.indexOf(removed);
            const removedInRange = ranges.some(([a, b]) => removedPos >= a && removedPos < b);
            const count = total - (removedInRange ? 1 : 0);
            if (count <= 0) return null;

            let u = Math.floor(rng() * count);
            for (const [a, b] of ranges) {
                for (let i = a; i < b; i++) {
                    if (byCh[i] === removed) continue;
                    if (u-- === 0) return posInUnselected[byCh[i]];
                }
            }
            return null; // unreachable
        },
        /** Keep the bookkeeping in step with SA's swap */
        swap(removed: number, added: number, k: number) {
            posInUnselected[removed] = k;
            posInUnselected[added] = -1;
            selected.splice(selected.indexOf(removed), 1);
            let i = 0;
            while (i < selected.length && (chainage[selected[i]] < chainage[added] || (chainage[selected[i]] === chainage[added] && selected[i] < added))) i++;
            selected.splice(i, 0, added);
        },
    };
}

// ---------------------------------------------------------------------------
// Helper: build precomputed data bundle
// ---------------------------------------------------------------------------

/**
 * Fetch walking distance matrix and precompute attractiveness for a set of
 * candidates and POIs. Returns the PrecomputedData bundle used by SA + SIC.
 *
 * fallbackCellCount tracks how many distance cells used haversine×1.3
 * instead of real network distance (for thesis data-quality reporting).
 * With strictNetwork, more than 5% fallback cells throws.
 */
/**
 * Smallest straight-line cutoff for the distance matrix. Pairs beyond it are
 * never requested (Infinity). Covers the sensitivity analysis radii (up to
 * 600 m) so every radius reuses one cached matrix.
 */
export const MATRIX_CUTOFF_FLOOR = 600;

async function buildPrecomputedData(
    candidates: Point[],
    pois: POI[],
    pullRadius: number,
    priorityCategories: string[] | undefined,
    allCategories: string[] | undefined,
    network: { strictNetwork?: boolean; includeSnapDistance?: boolean; onProgress?: PlanOptions['onProgress'] },
): Promise<PrecomputedData> {
    // Walking distance ≥ straight-line distance, so pairs beyond the cutoff
    // (≥ pullRadius) can never be within pullRadius and aren't requested
    const { matrix: distMatrix, fallbackCellCount, skippedCellCount } = await timedAsync(
        `matrix fetch (${candidates.length}×${pois.length})`,
        () => fetchWalkingDistanceMatrix(candidates, pois, {
            cutoffMeters: Math.max(pullRadius, MATRIX_CUTOFF_FLOOR),
            includeSnapDistance: network.includeSnapDistance ?? true,
            splitColumnsAt: residentialColumnSplit(pois),
            onProgress: (done, total) => network.onProgress?.({ step: 'distances', done, total }),
        }),
    );

    // Fallback share among the cells that were actually requested
    const totalCells = candidates.length * pois.length - skippedCellCount;
    if (fallbackCellCount > 0) {
        const ratio = fallbackCellCount / totalCells;
        const pct = (ratio * 100).toFixed(1);
        if (network.strictNetwork && ratio > STRICT_NETWORK_MAX_FALLBACK_RATIO) {
            throw new Error(
                `[StationPlanner] strictNetwork: ${fallbackCellCount}/${totalCells} (${pct}%) ` +
                `distance cells used straight-line fallback ` +
                `(limit ${STRICT_NETWORK_MAX_FALLBACK_RATIO * 100}%)`,
            );
        }
        console.log(
            `[StationPlanner] PrecomputedData: ${fallbackCellCount}/${totalCells} ` +
            `(${pct}%) distance cells used straight-line fallback`,
        );
    }

    const attractivenessCache = timed('attractiveness precompute', () => precomputeAttractiveness(
        pois, distMatrix, pullRadius, priorityCategories, allCategories,
    ));

    return { distMatrix, attractivenessCache, fallbackCellCount, skippedCellCount };
}

// ---------------------------------------------------------------------------
// Helper: build nearby POIs list
// ---------------------------------------------------------------------------

/**
 * Up to 5 closest POIs within pullRadius. Uses the network distance row for
 * this candidate when given, haversine otherwise.
 */
function buildNearbyPOIs(
    position: Point,
    pois: POI[],
    pullRadius: number,
    distRow?: number[],
): PlannedStation['nearbyPOIs'] {
    return pois
        .map((poi, poiIdx) => ({ poi, raw: distRow?.[poiIdx] ?? haversine(position, poiToPoint(poi)) }))
        .filter(p => Number.isFinite(p.raw)) // beyond the matrix cutoff
        .map(({ poi, raw }) => ({
            name: poi.name,
            category: poi.categoryLabel,
            distance: Math.round(raw),
        }))
        .filter(p => p.distance <= pullRadius)
        .sort((a, b) => a.distance - b.distance)
        .slice(0, 5);
}

// ---------------------------------------------------------------------------
// Shared planning pipeline
// ---------------------------------------------------------------------------

const EMPTY_SA: SADiagnostics = { iterations: 0, acceptedWorse: 0, T0: 0, bestScore: 0 };

type CandidateSet = { candidates: Point[]; chainage: number[]; fixed: number[] };

/**
 * Candidates with their chainage, plus fixed stops: opts.fixedStops if given
 * (merged in chainage order), else optionally A and B at chainage 0 and the
 * route length. Index order is route order.
 */
function withEndpoints(opts: PlanOptions, interior: Candidate[]): CandidateSet {
    if (opts.fixedStops && opts.fixedStops.length > 0) {
        const all = [
            ...interior.map(c => ({ ...c, isFixed: false })),
            ...opts.fixedStops.map(c => ({ ...c, isFixed: true })),
        ].sort((a, b) => a.chainage - b.chainage);
        return {
            candidates: all.map(c => c.point),
            chainage: all.map(c => c.chainage),
            fixed: all.flatMap((c, i) => (c.isFixed ? [i] : [])),
        };
    }
    const candidates = interior.map(c => c.point);
    const chainage = interior.map(c => c.chainage);
    if (!opts.includeEndpoints) return { candidates, chainage, fixed: [] };
    const length = routeLength(resolvePath(opts));
    return {
        candidates: [opts.pointA, ...candidates, opts.pointB],
        chainage: [0, ...chainage, length],
        fixed: [0, interior.length + 1],
    };
}

async function precomputeFor(opts: PlanOptions, candidates: Point[]): Promise<PrecomputedData> {
    return buildPrecomputedData(
        candidates, opts.pois, opts.pullRadius ?? 500,
        opts.priorityCategories, opts.allCategories,
        { strictNetwork: opts.strictNetwork, includeSnapDistance: opts.includeSnapDistance, onProgress: opts.onProgress },
    );
}

/** Options after the public entry point has fixed the seed */
export type Seeded<T extends PlanOptions> = T & { seed: number };

export function withSeed<T extends PlanOptions>(opts: T): Seeded<T> {
    return { ...opts, seed: opts.seed ?? randomSeed() };
}

type SpacingDiagnostics = Pick<PlanDiagnostics, 'minStopSpacing' | 'achievedMinSpacing' | 'maxFeasibleP' | 'stationCountClamped'>;

/** The run's minimum spacing (opts.minStopSpacing, default MIN_STOP_SPACING_M) */
export function spacingOf(opts: PlanOptions): number {
    return opts.minStopSpacing ?? MIN_STOP_SPACING_M;
}

function spacingDiagnostics(
    set: CandidateSet,
    selected: Iterable<number>,
    maxFeasibleP: number,
    stationCountClamped: boolean,
    minStopSpacing: number,
): SpacingDiagnostics {
    return {
        minStopSpacing,
        achievedMinSpacing: smallestGap([...selected].map(i => set.chainage[i])),
        maxFeasibleP,
        stationCountClamped,
    };
}

function baseDiagnostics(
    opts: Seeded<PlanOptions>,
    methodRequested: CandidateMethod,
    methodUsed: MethodUsed,
    candidates: Point[],
    precomputed: PrecomputedData | null,
    sa: SADiagnostics,
    spacing: SpacingDiagnostics,
): PlanDiagnostics {
    return {
        methodRequested,
        methodUsed,
        candidateCount: candidates.length,
        fallbackCellCount: precomputed?.fallbackCellCount ?? 0,
        skippedCellCount: precomputed?.skippedCellCount ?? 0,
        totalCells: precomputed ? candidates.length * opts.pois.length : 0,
        sa,
        objective: opts.objective ?? 'accessibility',
        seed: opts.seed,
        ...spacing,
    };
}

/** SIC parameters a public call passes down to SA (undefined → module defaults) */
export function sicParams(opts: PlanOptions): SICParams {
    return { objective: opts.objective, alpha: opts.alpha, beta: opts.beta, d0: opts.d0 };
}

function saDiagnostics({ iterations, acceptedWorse, T0, bestScore }: SAResult): SADiagnostics {
    return { iterations, acceptedWorse, T0, bestScore };
}

/**
 * Place stationCount stops with SA. If the candidates can't hold that many
 * stops MIN_STOP_SPACING_M apart, the count is lowered to the maximum
 * feasible p and diagnostics.stationCountClamped is set.
 */
export async function runPlacement(
    opts: Seeded<StationPlanOptions>,
    interior: Candidate[],
    methodRequested: CandidateMethod,
    methodUsed: MethodUsed,
): Promise<PlanResult> {
    const pullRadius = opts.pullRadius ?? 500;
    const set = withEndpoints(opts, interior);
    const { candidates, chainage, fixed } = set;
    const minSpacing = spacingOf(opts);
    const maxFeasibleP = maxFeasibleStops(chainage, fixed, minSpacing);
    const stationCountClamped = opts.stationCount > maxFeasibleP;
    const stationCount = Math.min(opts.stationCount, maxFeasibleP);
    if (stationCountClamped) {
        console.warn(
            `[StationPlanner] ${opts.stationCount} stops can't be ${minSpacing} m apart along this route; ` +
            `placing ${maxFeasibleP}`,
        );
    }

    if (stationCount < 1 && fixed.length === 0) {
        return {
            stations: [],
            diagnostics: baseDiagnostics(opts, methodRequested, methodUsed, candidates, null, EMPTY_SA,
                spacingDiagnostics(set, [], maxFeasibleP, stationCountClamped, minSpacing)),
        };
    }

    // Precompute walking distance matrix + attractiveness ONCE before SA
    const precomputed = await precomputeFor(opts, candidates);

    opts.onProgress?.({ step: 'placing', stations: stationCount });
    // Find optimal station subset via SA, visiting only selections that keep the spacing
    const sa = timed(`final placement (p=${stationCount}, ${candidates.length} candidates)`, () => simulatedAnnealingSIC(
        candidates.length, stationCount, opts.pois, pullRadius, precomputed,
        {
            seed: opts.seed,
            movesPerTemp: 100,
            coolingRate: 0.95,
            fixed,
            sic: sicParams(opts),
            spacing: { chainage, minSpacing },
        },
    ));

    return {
        stations: stationsFor(set, sa.best, opts.pois, pullRadius, precomputed),
        diagnostics: baseDiagnostics(opts, methodRequested, methodUsed, candidates, precomputed, saDiagnostics(sa),
            spacingDiagnostics(set, sa.best, maxFeasibleP, stationCountClamped, minSpacing)),
    };
}

/** Selected candidates as stations, in route order */
function stationsFor(
    set: CandidateSet,
    selected: Set<number>,
    pois: POI[],
    pullRadius: number,
    precomputed: PrecomputedData,
): PlannedStation[] {
    return [...selected].sort((a, b) => a - b).map((candidateIdx, i) => ({
        position: set.candidates[candidateIdx],
        index: i + 1,
        chainage: set.chainage[candidateIdx],
        nearbyPOIs: buildNearbyPOIs(
            set.candidates[candidateIdx], pois, pullRadius, precomputed.distMatrix[candidateIdx],
        ),
    }));
}

/**
 * Station count search (coverage target): for p = 1..maxStations, place p
 * stops with SA on the accessibility objective (nSeeds seeds, best Z kept),
 * and measure the share of coverable demand those stops cover. optimalP is
 * the first p reaching coverageTarget (default 90%); if none does, the first
 * p with the highest coverage. scores keep the accessibility Z per p.
 * maxStations comes from the route length unless opts.maxStations is given,
 * and never exceeds the most stops that fit MIN_STOP_SPACING_M apart.
 */
/**
 * SA schedule of each count-search run (one per p per restart) — the same as
 * the placement schedule. The count search's selection at optimalP IS the
 * final placement, and a shorter schedule (30 moves, cooling 0.93) left some
 * seeds stuck: on HSL 1831K Gravity-SA, Z up to 10% below the median at the
 * chosen p and optimalP anywhere from 11 to 15 across seeds 1–10.
 */
const COUNT_SEARCH_SA = { movesPerTemp: 100, coolingRate: 0.95 };

export async function runCountSearch(
    opts: Seeded<StationCountOptions>,
    interior: Candidate[],
    methodRequested: CandidateMethod,
    methodUsed: MethodUsed,
): Promise<CountResult> {
    const pullRadius = opts.pullRadius ?? 500;
    const coverageTarget = opts.coverageTarget ?? COVERAGE_TARGET;
    const nSeeds = Math.max(1, opts.nSeeds ?? 3);
    const seed = opts.seed;
    const set = withEndpoints(opts, interior);
    const { candidates, chainage, fixed } = set;
    const minSpacing = spacingOf(opts);
    const maxFeasibleP = maxFeasibleStops(chainage, fixed, minSpacing);
    // The search normally ends by the route-length cap; if the coverage target isn't
    // reached by then it continues up to maxFeasibleP (beyond that p is infeasible).
    // An explicit opts.maxStations is a hard limit instead.
    const lengthCap = maxStationsForRoute(routeLength(resolvePath(opts)), candidates.length, fixed.length);
    const maxStations = opts.maxStations !== undefined
        ? Math.max(0, Math.min(opts.maxStations, interior.length, maxFeasibleP))
        : maxFeasibleP;
    const softCap = Math.min(lengthCap, maxStations);

    // Precompute walking distance matrix + attractiveness ONCE, reused for all p
    const precomputed = await precomputeFor(opts, candidates);

    // Demand any stop could reach: the denominator of every coverage — the caller's
    // route-level mask if given, else what this run's candidates can reach
    const mask = opts.coverable;
    const coverableDemand = mask
        ? opts.pois.reduce((sum, poi, j) => sum + (mask[j] ? poi.weight : 0), 0)
        : demandWithinReach(candidates.keys(), opts.pois, pullRadius, precomputed);
    const noCoverage = coverableDemand === 0;

    const scores: number[] = [];
    const coverages: number[] = [];
    const runs: SAResult[] = [];

    const searchStartedAt = performance.now();
    console.log(
        `[StationPlanner] count search: start (p = 1..${maxStations}, ${nSeeds} seeds each; ` +
        `route cap ${softCap}, up to ${maxStations} if the target isn't reached; max ${maxFeasibleP} stops ${minSpacing} m apart)`,
    );
    for (let p = 1; p <= (noCoverage ? Math.min(1, maxStations) : maxStations); p++) {
        if (p === softCap + 1) {
            console.log(
                `[StationPlanner] count search: ${(coverageTarget * 100).toFixed(0)}% not reached by the route cap p=${softCap} ` +
                `(${((coverages[softCap - 1] ?? 0) * 100).toFixed(1)}%) — continuing up to maxFeasibleP=${maxStations}`,
            );
        }
        const pStartedAt = performance.now();
        let runBest: SAResult | null = null;
        for (let k = 0; k < nSeeds; k++) {
            opts.onProgress?.({ step: 'testing', stations: p, run: k + 1, runs: nSeeds });
            const run = simulatedAnnealingSIC(
                candidates.length, p, opts.pois, pullRadius, precomputed,
                {
                    seed: deriveSeed(seed, p, k), // its own stream per (seed, p, k)
                    movesPerTemp: COUNT_SEARCH_SA.movesPerTemp,
                    coolingRate: COUNT_SEARCH_SA.coolingRate,
                    fixed,
                    sic: sicParams(opts),
                    spacing: { chainage, minSpacing },
                },
            );
            if (!runBest || run.bestScore > runBest.bestScore) runBest = run;
        }

        // Adding a stop can never make the true optimum worse, so a lower
        // score is an SA miss; carry the previous best forward instead.
        const score = p === 1 ? runBest!.bestScore : Math.max(runBest!.bestScore, scores[p - 2]);
        const coverage = noCoverage ? 0 : demandWithinReach(runBest!.best, opts.pois, pullRadius, precomputed, mask) / coverableDemand;
        scores.push(score);
        coverages.push(coverage);
        runs.push(runBest!);
        console.log(
            `[StationPlanner] count search p=${p}: score ${score.toPrecision(6)}, ` +
            `coverage ${(coverage * 100).toFixed(1)}% (${elapsedMs(pStartedAt)})`,
        );

        if (noCoverage || coverage >= coverageTarget) break;
    }

    const { p: optimalP, reached: coverageTargetReached } = coverageCountFor(coverages, coverageTarget);
    let optimalRun = runs[optimalP - 1];
    let finalCoverage = coverages[optimalP - 1] ?? 0;
    let finalSelection: CountDiagnostics['finalSelection'] = 'search';

    // The search's short SA schedule occasionally gets stuck at the chosen p. One
    // full-schedule run there (the placement schedule) replaces the search's best only
    // if it scores higher AND, when the target was reached, still covers ≥ the target —
    // so a p chosen for reaching the target always reports reaching it.
    if (optimalRun && !noCoverage) {
        opts.onProgress?.({ step: 'refining', stations: optimalP });
        const refined = simulatedAnnealingSIC(
            candidates.length, optimalP, opts.pois, pullRadius, precomputed,
            { seed, movesPerTemp: 100, coolingRate: 0.95, fixed, sic: sicParams(opts), spacing: { chainage, minSpacing } },
        );
        const refinedCoverage = demandWithinReach(refined.best, opts.pois, pullRadius, precomputed, mask) / coverableDemand;
        const keepsTarget = !coverageTargetReached || refinedCoverage >= coverageTarget;
        if (refined.bestScore > optimalRun.bestScore && keepsTarget) {
            console.log(
                `[StationPlanner] count search: refined p=${optimalP} placement scores higher ` +
                `(${refined.bestScore.toPrecision(6)} vs ${optimalRun.bestScore.toPrecision(6)}), coverage ${(refinedCoverage * 100).toFixed(1)}% — using it`,
            );
            optimalRun = refined;
            finalCoverage = refinedCoverage;
            finalSelection = 'refined';
        } else {
            console.log(
                `[StationPlanner] count search: kept the search's p=${optimalP} placement ` +
                `(refined ${refined.bestScore.toPrecision(6)} vs ${optimalRun.bestScore.toPrecision(6)}, ` +
                `refined coverage ${(refinedCoverage * 100).toFixed(1)}%${keepsTarget ? '' : ' < target'})`,
            );
        }
    }
    const optimalSA = optimalRun ? saDiagnostics(optimalRun) : EMPTY_SA;
    const optimalSet = optimalRun?.best ?? new Set<number>();
    if (!noCoverage && !coverageTargetReached) {
        console.warn(
            `[StationPlanner] no feasible p ≤ ${maxStations} covers ${coverageTarget * 100}% of coverable demand ` +
            `(stops must be ${minSpacing} m apart); using the highest coverage, p=${optimalP} ` +
            `(${((coverages[optimalP - 1] ?? 0) * 100).toFixed(1)}%)`,
        );
    }

    console.log(
        `[StationPlanner] count search: done in ${elapsedMs(searchStartedAt)} — ` +
        `optimalP ${optimalP} after ${scores.length} p value(s)`,
    );

    const diagnostics = baseDiagnostics(opts, methodRequested, methodUsed, candidates, precomputed, optimalSA,
        spacingDiagnostics(set, optimalSet, maxFeasibleP, false, minSpacing));
    return {
        optimalP,
        placement: { stations: stationsFor(set, optimalSet, opts.pois, pullRadius, precomputed), diagnostics },
        scores,
        coverages,
        diagnostics: {
            ...diagnostics,
            noCoverage,
            nSeeds,
            maxStations,
            coverageTarget,
            coverageTargetReached,
            coverableDemand,
            countMethod: COUNT_METHOD,
            finalSelection,
            finalCoverage,
        },
    };
}

// ---------------------------------------------------------------------------
// Scoring a given stop set (e.g. a route's real stops)
// ---------------------------------------------------------------------------

export interface StopSetEvaluation {
    /** Raw objective value of the whole set (same scale as SA's bestScore) */
    score: number;
    stopCount: number;
    /** Distinct locations: stops within 50 m of each other count once */
    locationCount: number;
    /** Demand-weighted share of coverable POIs within pullRadius walking of ≥ 1 stop (0..1; 0 if nothing is coverable) */
    coverage: number;
    /** The same per POI category: covered and coverable demand, and their ratio */
    coverageByCategory: Record<string, { covered: number, coverable: number, share: number }>;
    /** Per POI: within pullRadius walking of at least one stop */
    covered: boolean[];
    /** Per stop: POIs within pullRadius walking */
    poisWithinReach: number[];
    fallbackCellCount: number;
    skippedCellCount: number;
    /** Expected demand captured per stop (Huff allocation), in input order */
    ridership: number[];
}

/** Model stops within this distance count as one location */
const SAME_LOCATION_M = 50;

/** Stops within SAME_LOCATION_M of each other (directly or through a chain) as one location */
function locationCount(stops: Point[]): number {
    const parent = stops.map((_, i) => i);
    const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
    for (let i = 0; i < stops.length; i++) {
        for (let j = i + 1; j < stops.length; j++) {
            if (haversine(stops[i], stops[j]) <= SAME_LOCATION_M) parent[find(i)] = find(j);
        }
    }
    return new Set(stops.map((_, i) => find(i))).size;
}

/** Covered vs coverable demand per POI category */
function coverageShares(
    pois: POI[],
    coverable: readonly boolean[],
    covered: readonly boolean[],
): StopSetEvaluation['coverageByCategory'] {
    const out: StopSetEvaluation['coverageByCategory'] = {};
    pois.forEach((poi, j) => {
        if (!coverable[j]) return;
        const entry = (out[poi.categoryLabel] ??= { covered: 0, coverable: 0, share: 0 });
        entry.coverable += poi.weight;
        if (covered[j]) entry.covered += poi.weight;
    });
    for (const entry of Object.values(out)) entry.share = entry.coverable > 0 ? entry.covered / entry.coverable : 0;
    return out;
}

/**
 * Z of a stop set from its distance rows (stop × POI; every row is a
 * selected stop). A stop's attractiveness depends only on its own row, so
 * rows taken from a larger candidate matrix give the same Z as a matrix
 * fetched for these stops alone.
 */
export function scoreDistanceRows(
    distMatrix: DistanceMatrix,
    options: Pick<PlanOptions, 'pois' | 'pullRadius' | 'priorityCategories' | 'allCategories' | 'objective' | 'alpha' | 'beta' | 'd0'>,
): number {
    const pullRadius = options.pullRadius ?? 500;
    const precomputed: PrecomputedData = {
        distMatrix,
        attractivenessCache: precomputeAttractiveness(options.pois, distMatrix, pullRadius, options.priorityCategories, options.allCategories),
        fallbackCellCount: 0,
    };
    const { objective, alpha, beta, d0 } = options;
    return computeSIC(new Set(distMatrix.map((_, i) => i)), options.pois, pullRadius, precomputed, { objective, alpha, beta, d0 });
}

/**
 * Score a given set of stops — e.g. a GTFS route's real stops — with the
 * same objective, attractiveness and distance matrix pipeline as the
 * planner. No spacing constraint and no optimization: every stop counts.
 */
export async function evaluateStopSet(
    options: Omit<PlanOptions, 'pointA' | 'pointB' | 'routePath' | 'seed' | 'maxCandidates' | 'includeEndpoints'> & {
        stops: Point[],
        /**
         * Which POIs count as coverable (the coverage denominator), e.g. those
         * within reach of a dense grid along the route, so every stop set on a
         * route is measured against the same demand. Default: every POI.
         */
        coverable?: readonly boolean[],
    },
): Promise<StopSetEvaluation> {
    const { stops, pois } = options;
    const coverable = options.coverable ?? pois.map(() => true);
    if (stops.length === 0) {
        return {
            score: 0, stopCount: 0, locationCount: 0, coverage: 0,
            coverageByCategory: coverageShares(pois, coverable, pois.map(() => false)),
            covered: pois.map(() => false), poisWithinReach: [], fallbackCellCount: 0, skippedCellCount: 0, ridership: [],
        };
    }
    const pullRadius = options.pullRadius ?? 500;
    const precomputed = await buildPrecomputedData(
        stops, options.pois, pullRadius, options.priorityCategories, options.allCategories,
        { strictNetwork: options.strictNetwork, includeSnapDistance: options.includeSnapDistance },
    );
    const all = new Set(stops.map((_, i) => i));
    const params = sicParams({ ...options, pointA: stops[0], pointB: stops[stops.length - 1] });
    const ridership = allocateRidership(all, options.pois, pullRadius, precomputed, params);
    const { distMatrix } = precomputed;
    const covered = pois.map((_, j) => distMatrix.some(row => row[j] <= pullRadius));
    const coverableDemand = pois.reduce((sum, poi, j) => sum + (coverable[j] ? poi.weight : 0), 0);
    const coveredDemand = pois.reduce((sum, poi, j) => sum + (coverable[j] && covered[j] ? poi.weight : 0), 0);
    return {
        score: scoreDistanceRows(distMatrix, options),
        stopCount: stops.length,
        locationCount: locationCount(stops),
        coverage: coverableDemand > 0 ? coveredDemand / coverableDemand : 0,
        coverageByCategory: coverageShares(pois, coverable, covered),
        covered,
        poisWithinReach: distMatrix.map(row => row.filter(d => d <= pullRadius).length),
        fallbackCellCount: precomputed.fallbackCellCount,
        skippedCellCount: precomputed.skippedCellCount ?? 0,
        ridership: stops.map((_, i) => ridership.get(i) ?? 0),
    };
}
