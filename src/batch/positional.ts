/**
 * Positional-accuracy experiment (Node only): how close do the methods' stops
 * come to a route's real stops when they place exactly as many stops as the
 * real trip has (count mode 'match-real')?
 *
 * Per route (copies excluded) and seed:
 *   - N = the trip's stop visits (stop_times rows). Real visits are placed on
 *     the shape with the sequence-aware DP projection (stopProjection.ts).
 *   - pinTerminals: the real first and last visits' projected positions are
 *     fixed stops for every method; the N − 2 interior stops are optimized.
 *   - Grid-SA / Gravity-SA: the tool's own candidate rules (N_cand =
 *     min(200, max(75, ⌈L/100⌉)), gravity-potential peaks + fill), SA with the
 *     accessibility objective, at each requested s_min. If N stops don't fit
 *     on the candidates at s_min, s_min is lowered (binary search) to the
 *     largest value at which they do — N is never reduced.
 *   - uniform: N stops evenly spaced between the terminals (no SA, no seed,
 *     no s_min), run once per route.
 *   - real: the trip's own stops (unique stop_ids at their GTFS coordinates),
 *     once per route; positional metrics against itself are trivially exact.
 *   - z_eval: every stop set scored by scoreDistanceRows on the same POIs and
 *     OSRM distances (SA methods: rows of their cached candidate matrix).
 *     `--rescore` adds it (and the real rows) to finished runs without re-running SA.
 *   - error: model and real chainages, both sorted, paired by index.
 *
 * Outputs (<root>/<resultsDir>): runs/<run_id>.json, results.csv rebuilt from
 * them, run_meta.json, errors.log. Finished run_ids are skipped on rerun. A
 * route's run files are written all-or-nothing: only once every one of its
 * pending runs succeeded (a failed route writes nothing and is logged). With
 * `--rerun-csv <file>` only this invocation's rows go to <resultsDir>/<file>
 * (plus run_meta_rerun.json); results.csv and run_meta.json are not touched.
 *
 * β-sensitivity mode (config `betas`, e.g. experiments/config_beta.json): every
 * route runs once per β in the list, each run with its own β for the Gravity-SA
 * candidate potential, the SA objective and z_eval (real and uniform are rescored
 * per β). Run ids get a `__b<β>` suffix, the shared s_min is computed within each
 * (route, β), and the CSV appends `beta` and `z_eval_beta2` (the same stop set
 * scored at β = 2). It refuses to write into results_positional.
 */

import { execSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Point, POI } from '../types';
import { cumulativeDistances, interpolateAlongPath } from '../factory';
import { osrmApi } from '../services/api';
import { gridSaCandidates } from '../services/gridSaPlanner';
import { gravitySaCandidates } from '../services/gravitySaPlanner';
import {
    MATRIX_CUTOFF_FLOOR,
    MIN_SIC_DIST,
    SEED_STREAM_VERSION,
    SIC_ALPHA,
    SIC_BETA,
    SIC_D0,
    evaluateStopSet,
    packFeasibleStops,
    runPlacement,
    scoreDistanceRows,
} from '../services/stationPlannerCore';
import type { Candidate, MethodUsed } from '../services/stationPlannerCore';
import { projectStopsOnShape, uniqueStopIds } from '../services/stopProjection';
import { fetchWalkingDistanceMatrix, getOsrmRequestStats, residentialColumnSplit, takeMatrixLog } from '../services/walkingDistanceMatrix';
import type { MatrixBlockEvent } from '../services/walkingDistanceMatrix';
import { isCopyRoute, listRouteZips, routeCityOf, routeNameOf } from './batchRunner';
import { loadRouteFromGtfsZip } from './gtfsZip';
import type { BatchRoute } from './gtfsZip';
import { plausibility } from './plausibility';
import type { RealStop } from './plausibility';
import { CANDIDATE_METHODS, METHOD_IDS } from '../constants/methods';
import { readRunFile, resolveRunFile } from './resultLoader';
import type { CandidateMethod, MethodId } from '../constants/methods';

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

/** The methods (METHODS order), then the real stops as a reference row */
export type PositionalMethod = MethodId | 'real';
const POSITIONAL_ORDER: readonly PositionalMethod[] = [...METHOD_IDS, 'real'];

export type PositionalConfig = {
    seeds: number[],
    methods: PositionalMethod[],
    /** s_min values for Grid-SA/Gravity-SA (Uniform ignores s_min). Required */
    sMins: number[],
    /** 'poi': pois_poi.json; 'poi+res': pois_poi+res.json (POIs + residential cells, scripts/prefetchResidential.ts) */
    demandMode: 'poi' | 'poi+res',
    countMode: 'match-real',
    pinTerminals: boolean,
    pullRadius: number,
    beta: number,
    /**
     * Gravity-SA only: POIs farther than this (straight line, m) do not
     * contribute to the gravity potential that picks its candidates. Required
     * (thesis: 700); the r1000 run (results_r1000.csv) used the planner default 1000.
     */
    gravityRadiusM: number,
    /** POI snapshots under root, e.g. 'frozen_v2' (never fetched by this experiment) */
    frozenDir: string,
    /** Output folder under root, e.g. 'results_positional' */
    resultsDir: string,
    /**
     * β-sensitivity mode: run every route once per β in this list (each run's
     * `beta` is overridden). Absent → the single `beta` above (positional mode).
     */
    betas?: number[],
    /**
     * Routes whose run files were copied into resultsDir/runs from an earlier
     * results folder (`from`, relative to root) instead of being computed. A
     * listed route with any run missing fails instead of being computed, and
     * run_meta.json records the copied and computed routes (routeProvenance).
     */
    copiedRuns?: { from: string, routes: string[] },
    /**
     * 'poi+res' only, recorded in run_meta: how the residential demand was
     * built (definition, aggregation, weight scheme). Each route's factor and
     * share are in its snapshot's fetch.residential block (poiSnapshots).
     */
    residential?: { definition: string, aggregationM: number, weightScheme: string },
}

/**
 * Defaults of the optional keys. sMins and gravityRadiusM have none: they decide
 * the results, so every config must set them (loadPositionalConfig).
 */
export const DEFAULT_POSITIONAL_CONFIG: Omit<PositionalConfig, 'sMins' | 'gravityRadiusM'> = {
    seeds: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
    methods: [...POSITIONAL_ORDER],
    demandMode: 'poi',
    countMode: 'match-real',
    pinTerminals: true,
    pullRadius: 500,
    beta: SIC_BETA,
    frozenDir: 'frozen_v2',
    resultsDir: 'results_positional',
};

const isPositive = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;

/**
 * Read <root>/<configFile>. Throws when the file is missing, or when it doesn't
 * set gravityRadiusM and sMins itself: a run never falls back to other values.
 */
export function loadPositionalConfig(root: string, configFile = 'config_positional.json'): PositionalConfig {
    const path = join(root, configFile);
    if (!existsSync(path)) throw new Error(`no config at ${path}`);
    const config = JSON.parse(readFileSync(path, 'utf8')) as Partial<PositionalConfig>;
    const { gravityRadiusM, sMins } = config;
    const got = (v: unknown) => (v === undefined ? 'it is missing' : `got ${JSON.stringify(v)}`);
    const problems: string[] = [];
    if (!isPositive(gravityRadiusM)) {
        problems.push(`"gravityRadiusM" must be a positive number of meters, e.g. 700 (${got(gravityRadiusM)})`);
    }
    if (!Array.isArray(sMins) || sMins.length === 0 || !sMins.every(isPositive)) {
        problems.push(`"sMins" must be a list of positive s_min values in meters, e.g. [150] (${got(sMins)})`);
    }
    if (problems.length > 0) throw new Error(`${path}: ${problems.join('; ')}. There is no default.`);
    return { ...DEFAULT_POSITIONAL_CONFIG, ...config } as PositionalConfig;
}

export type PositionalOptions = {
    root: string,
    /** Config file under root (default config_positional.json) */
    configFile?: string,
    /** One route name or file, or a comma-separated list */
    route?: string,
    /** β-sensitivity mode only: override the config's β list */
    betas?: number[],
    seeds?: number[],
    methods?: PositionalMethod[],
    sMins?: number[],
    /** Add z_eval (and the real rows) to finished runs; no SA */
    rescore?: boolean,
    /** Write only this invocation's rows to <resultsDir>/<rerunCsv>; results.csv and run_meta.json stay untouched */
    rerunCsv?: string,
    log?: (line: string) => void,
}

export const POSITIONAL_CSV_COLUMNS = [
    'route_file', 'city', 'route_id', 'demand', 'method', 'method_used', 'count_mode', 'pin_terminals',
    's_min_requested', 's_min_effective', 'smin_relaxed', 's_min_feasible_grid_sa', 's_min_feasible_gravity_sa', 'smin_binding_m',
    'seed', 'n_real_visits', 'n_real_unique_ids',
    'route_length_m', 'real_gap_mean_m', 'real_gap_cv', 'real_gap_min_m', 'n_candidates', 'mean_candidate_spacing_m', 'max_candidate_gap_m', 'quantization_floor_m',
    'mean_err_m', 'median_err_m', 'p90_err_m', 'pct_within_100m', 'pct_within_200m',
    'nn_real_to_model_mean_m', 'nn_real_to_model_median_m', 'nn_model_to_real_mean_m', 'nn_pct_real_within_100m',
    'real_order_violations', 'n_real_gaps_below_smin', 'model_min_gap_m',
    'precision200', 'recall200', 'objective_value', 'osrm_fallback_pct', 'runtime_ms',
    'z_eval', 'has_gap_over_2km', 'gravity_radius_m',
] as const;

/** Appended after POSITIONAL_CSV_COLUMNS in β-sensitivity mode only */
export const BETA_EXTRA_COLUMNS = ['beta', 'z_eval_beta2'] as const;
export const BETA_CSV_COLUMNS = [...POSITIONAL_CSV_COLUMNS, ...BETA_EXTRA_COLUMNS] as const;
/** β at which z_eval_beta2 rescores every stop set */
export const BETA_REFERENCE = 2;
/** The protected positional dataset: β-sensitivity runs never write here */
export const PROTECTED_RESULTS_DIR = 'results_positional';

type CsvValue = string | number | boolean | null;
export type PositionalRow = Record<(typeof POSITIONAL_CSV_COLUMNS)[number], CsvValue>
    & Partial<Record<(typeof BETA_EXTRA_COLUMNS)[number], CsvValue>>;

// ---------------------------------------------------------------------------
// Pure helpers (unit-tested)
// ---------------------------------------------------------------------------

/** N chainages evenly spaced from a to b inclusive (a single stop sits halfway) */
export function uniformChainages(a: number, b: number, n: number): number[] {
    if (n <= 0) return [];
    if (n === 1) return [(a + b) / 2];
    return Array.from({ length: n }, (_, i) => a + ((b - a) * i) / (n - 1));
}

/** Quantile by linear interpolation between order statistics (R type 7) */
export function quantile(sorted: readonly number[], q: number): number {
    if (sorted.length === 0) return NaN;
    const h = (sorted.length - 1) * q;
    const lo = Math.floor(h);
    const hi = Math.ceil(h);
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (h - lo);
}

export type PositionalErrors = {
    errors: number[],
    mean: number,
    median: number,
    p90: number,
    pctWithin100: number,
    pctWithin200: number,
}

/** Model and real chainages, each sorted, paired by index: err_i = |model_i − real_i| */
export function positionalErrors(model: readonly number[], real: readonly number[]): PositionalErrors {
    if (model.length !== real.length) throw new Error(`positional errors need equal counts (model ${model.length}, real ${real.length})`);
    const m = [...model].sort((x, y) => x - y);
    const r = [...real].sort((x, y) => x - y);
    const errors = m.map((c, i) => Math.abs(c - r[i]));
    const sorted = [...errors].sort((x, y) => x - y);
    const pct = (limit: number) => (100 * errors.filter(e => e <= limit).length) / errors.length;
    return {
        errors,
        mean: errors.reduce((s, e) => s + e, 0) / errors.length,
        median: quantile(sorted, 0.5),
        p90: quantile(sorted, 0.9),
        pctWithin100: pct(100),
        pctWithin200: pct(200),
    };
}

/**
 * Largest s_min ≤ requested at which `k` stops (besides `fixed`) fit on the
 * candidates: the requested value if it fits, else a binary search, rounded
 * down to 1 cm (feasibility only gets easier as s_min drops). null if even
 * s_min → 0 can't fit k (fewer candidates than stops).
 */
export function relaxedSpacing(
    chainage: readonly number[],
    fixed: readonly number[],
    k: number,
    requested: number,
): { sMin: number, relaxed: boolean } | null {
    const fits = (s: number) => packFeasibleStops(chainage, fixed, s).length >= k;
    if (fits(requested)) return { sMin: requested, relaxed: false };
    if (!fits(0)) return null;
    let lo = 0;
    let hi = requested;
    for (let i = 0; i < 60; i++) {
        const mid = (lo + hi) / 2;
        if (fits(mid)) lo = mid;
        else hi = mid;
    }
    const sMin = Math.floor(lo * 100) / 100;
    return { sMin, relaxed: true };
}

/** Mean distance from each real chainage to its nearest candidate chainage */
export function quantizationFloor(real: readonly number[], candidates: readonly number[]): number {
    const c = [...candidates].sort((x, y) => x - y);
    const nearest = (x: number) => {
        let lo = 0;
        let hi = c.length - 1;
        while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if (c[mid] < x) lo = mid + 1;
            else hi = mid;
        }
        return Math.min(Math.abs(c[lo] - x), lo > 0 ? Math.abs(c[lo - 1] - x) : Infinity);
    };
    return real.reduce((s, x) => s + nearest(x), 0) / real.length;
}

/** Mean spacing ((last − first) / (n − 1)) and largest gap of a candidate set */
/**
 * Real consecutive gaps (chainages sorted) shorter than sMin: stops the model
 * cannot reproduce under that spacing, whatever the method.
 */
export function gapsBelow(chainages: readonly number[], sMin: number): number {
    const c = [...chainages].sort((x, y) => x - y);
    let n = 0;
    for (let i = 1; i < c.length; i++) if (c[i] - c[i - 1] < sMin) n++;
    return n;
}

/** Along-route distance from each `from` chainage to the nearest `to` chainage */
export function nearestDistances(from: readonly number[], to: readonly number[]): number[] {
    const t = [...to].sort((x, y) => x - y);
    return from.map(x => {
        let lo = 0;
        let hi = t.length - 1;
        while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if (t[mid] < x) lo = mid + 1;
            else hi = mid;
        }
        return Math.min(Math.abs(t[lo] - x), lo > 0 ? Math.abs(t[lo - 1] - x) : Infinity);
    });
}

export type NearestMetrics = { realToModelMean: number, realToModelMedian: number, modelToRealMean: number, pctRealWithin100: number };

/** Nearest-neighbour errors, robust to one missing stop shifting every later index pair */
export function nearestMetrics(model: readonly number[], real: readonly number[]): NearestMetrics {
    const r2m = nearestDistances(real, model);
    const m2r = nearestDistances(model, real);
    const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
    return {
        realToModelMean: mean(r2m),
        realToModelMedian: quantile([...r2m].sort((x, y) => x - y), 0.5),
        modelToRealMean: mean(m2r),
        pctRealWithin100: (100 * r2m.filter(d => d <= 100).length) / r2m.length,
    };
}

/** Smallest and mean consecutive gap of a stop set's chainages */
export function stopGaps(chainages: readonly number[]): { min: number | null, mean: number | null } {
    const c = [...chainages].sort((x, y) => x - y);
    if (c.length < 2) return { min: null, mean: null };
    let min = Infinity;
    for (let i = 1; i < c.length; i++) min = Math.min(min, c[i] - c[i - 1]);
    return { min, mean: (c[c.length - 1] - c[0]) / (c.length - 1) };
}

export type RealGapStats = { mean: number | null, cv: number | null, min: number | null, max: number | null };

/** Express-route rule (Devunuri et al. 2024): any real consecutive gap above this */
export const EXPRESS_GAP_M = 2000;

/** Mean, coefficient of variation (sample SD / mean), minimum and maximum of the consecutive gaps (chainages sorted) */
export function realGapStats(chainages: readonly number[]): RealGapStats {
    const c = [...chainages].sort((x, y) => x - y);
    const gaps = c.slice(1).map((x, i) => x - c[i]);
    if (gaps.length === 0) return { mean: null, cv: null, min: null, max: null };
    const mean = gaps.reduce((s, g) => s + g, 0) / gaps.length;
    const sd = gaps.length > 1 ? Math.sqrt(gaps.reduce((s, g) => s + (g - mean) ** 2, 0) / (gaps.length - 1)) : 0;
    return { mean, cv: mean > 0 ? sd / mean : null, min: Math.min(...gaps), max: Math.max(...gaps) };
}

/**
 * The smallest gap between any two candidates that is ≥ sMin — the spacing
 * the candidate set really enforces (for an even grid: ⌈sMin / step⌉ · step).
 */
export function smallestAllowedGap(chainages: readonly number[], sMin: number): number | null {
    const c = [...chainages].sort((x, y) => x - y);
    let best = Infinity;
    for (let i = 0; i < c.length; i++) {
        let lo = i + 1;
        let hi = c.length;
        while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if (c[mid] - c[i] < sMin) lo = mid + 1;
            else hi = mid;
        }
        if (lo < c.length) best = Math.min(best, c[lo] - c[i]);
    }
    return Number.isFinite(best) ? best : null;
}

export function candidateSpacing(chainages: readonly number[]): { mean: number, maxGap: number } {
    const c = [...chainages].sort((x, y) => x - y);
    if (c.length < 2) return { mean: NaN, maxGap: NaN };
    let maxGap = 0;
    for (let i = 1; i < c.length; i++) maxGap = Math.max(maxGap, c[i] - c[i - 1]);
    return { mean: (c[c.length - 1] - c[0]) / (c.length - 1), maxGap };
}

export function runId(route: string, method: PositionalMethod, sMin: number | null, seed: number | null, beta?: number): string {
    // Unicode letters and digits are kept (e.g. Japanese route names)
    const safe = route.replace(/[^\p{L}\p{N}._-]+/gu, '_');
    const base = method === 'uniform' || method === 'real' ? `${safe}__${method}` : `${safe}__${method}__smin${sMin}__s${seed}`;
    return beta === undefined ? base : `${base}__b${beta}`;
}

// ---------------------------------------------------------------------------
// Route context
// ---------------------------------------------------------------------------

type RouteSetup = {
    route: BatchRoute,
    file: string,
    pois: POI[],
    categories: string[],
    length: number,
    cum: number[],
    /** Real visits' chainages in stop_sequence order (DP projection) */
    realChainages: number[],
    realOrderViolations: number,
    realStops: RealStop[],
    /** One point per unique stop_id (its GTFS coordinates), in realStops order */
    realPoints: Point[],
    /** Pinned terminals (first and last real visit, on the shape) */
    terminals: Candidate[],
    timestampOsmBase: string | null,
    /** Consecutive gaps of the real visits' chainages */
    realGaps: RealGapStats,
    /** Each method's candidate set per β (`<method>|b<β>`), built once per route (deterministic, reused by every run) */
    candidateCache: Map<string, MethodCandidateSet>,
}

type MethodCandidateSet = {
    interior: Candidate[],
    methodUsed: MethodUsed,
    /** Interior + fixed stops in chainage order (the SA's candidate list), and the fixed ones' indices */
    chainages: number[],
    points: Point[],
    fixedIdx: number[],
}

function setupRoute(root: string, config: PositionalConfig, file: string): RouteSetup {
    const name = routeNameOf(file);
    const route = loadRouteFromGtfsZip(readFileSync(join(root, 'routes', file)), name);
    const frozenPath = join(root, config.frozenDir, name, `pois_${config.demandMode}.json`);
    if (!existsSync(frozenPath)) {
        throw new Error(`no frozen POIs at ${frozenPath} — run the prefetch into ${config.frozenDir} first`);
    }
    const frozen = JSON.parse(readFileSync(frozenPath, 'utf8')) as {
        pois: POI[], overpass?: { timestampOsmBase?: string | null },
        fetch?: { poi?: { truncated?: boolean }, residential?: { truncated?: boolean } },
    };
    if (config.demandMode === 'poi+res' && (frozen.fetch?.poi?.truncated !== false || frozen.fetch?.residential?.truncated !== false)) {
        throw new Error(`${frozenPath}: poi+res snapshot needs fetch.poi and fetch.residential blocks with truncated=false`);
    }
    const cum = cumulativeDistances(route.shape);
    const projection = projectStopsOnShape(route.shape, route.visits.map(v => v.point), { stopIds: route.visits.map(v => v.stopId), log: false });
    const realChainages = projection.stops.map(p => p.chainage);
    const ids = uniqueStopIds(route.visits.map(v => v.stopId));
    const realStops: RealStop[] = ids.map(id => ({
        stopId: id,
        chainages: route.visits.flatMap((v, i) => (v.stopId === id ? [realChainages[i]] : [])),
        poisWithinReach: 0,
    }));
    const first = realChainages[0];
    const last = realChainages[realChainages.length - 1];
    const terminals = [first, last].map(c => ({ point: interpolateAlongPath(route.shape, cum, c), chainage: c }));
    return {
        route, file,
        pois: frozen.pois,
        categories: [...new Set(frozen.pois.map(p => p.categoryLabel))],
        length: cum[cum.length - 1],
        cum,
        realChainages,
        realOrderViolations: projection.orderViolations,
        realStops,
        realPoints: ids.map(id => route.visits.find(v => v.stopId === id)!.point),
        terminals,
        timestampOsmBase: frozen.overpass?.timestampOsmBase ?? null,
        realGaps: realGapStats(realChainages),
        candidateCache: new Map(),
    };
}

/** A method's candidate set for the route at config.beta (cached): interior candidates plus the pinned terminals */
function candidateSet(setup: RouteSetup, method: CandidateMethod, config: PositionalConfig): MethodCandidateSet {
    // Keyed by β too: Gravity-SA's candidate potential depends on it
    const key = `${method}|b${config.beta}`;
    const cached = setup.candidateCache.get(key);
    if (cached) return cached;
    const { interior, methodUsed } = methodCandidates(setup, method, config);
    const fixedStops = config.pinTerminals ? setup.terminals : [];
    const all = [
        ...interior.map(c => ({ c: c.chainage, point: c.point, fixed: false })),
        ...fixedStops.map(c => ({ c: c.chainage, point: c.point, fixed: true })),
    ].sort((x, y) => x.c - y.c);
    const set = {
        interior, methodUsed,
        chainages: all.map(x => x.c), points: all.map(x => x.point), fixedIdx: all.flatMap((x, i) => (x.fixed ? [i] : [])),
    };
    setup.candidateCache.set(key, set);
    return set;
}

/**
 * The s_min both methods use at a requested s_min: if N stops don't fit on
 * either method's candidates, the smaller of the two feasible maxima, so
 * Grid-SA and Gravity-SA always face the same constraint.
 */
export function sharedSpacing(
    feasible: Record<CandidateMethod, { sMin: number, relaxed: boolean } | null>,
    requested: number,
): { sMin: number, relaxed: boolean } {
    const fits = CANDIDATE_METHODS.map(m => feasible[m]);
    if (fits.some(f => !f)) throw new Error('N stops do not fit on the candidates even with no spacing');
    const sMin = Math.min(...fits.map(f => f!.sMin), requested);
    return { sMin, relaxed: sMin < requested };
}

/** A method's interior candidates: the tool's own rules, restricted to the span between pinned terminals */
function methodCandidates(
    setup: RouteSetup,
    method: CandidateMethod,
    config: PositionalConfig,
): { interior: Candidate[], methodUsed: MethodUsed } {
    let interior: Candidate[];
    let methodUsed: MethodUsed = method;
    if (method === 'gravity-sa') {
        const set = gravitySaCandidates(setup.route.shape, { pois: setup.pois, beta: config.beta, maxPOIDist: config.gravityRadiusM });
        if (set.kind === 'grid-sa') {
            interior = gridSaCandidates(setup.route.shape);
            methodUsed = 'grid-sa';
        } else {
            interior = set.candidates;
            methodUsed = set.methodUsed;
        }
    } else {
        interior = gridSaCandidates(setup.route.shape);
    }
    if (config.pinTerminals) {
        const [a, b] = [setup.terminals[0].chainage, setup.terminals[1].chainage];
        interior = interior.filter(c => c.chainage > a && c.chainage < b);
    }
    return { interior, methodUsed };
}

// ---------------------------------------------------------------------------
// Runs
// ---------------------------------------------------------------------------

type RunFile = {
    row: PositionalRow,
    config: Record<string, unknown>,
    model: { chainages: number[], latLon: [number, number][] },
    real: { chainages: number[], latLon: [number, number][], stopIds: string[] },
    errors_m: number[],
}

const latLon = (p: Point) => [p.lat, p.lng] as [number, number];

const hasExpressGap = (gaps: RealGapStats) => gaps.max !== null && gaps.max > EXPRESS_GAP_M;

/** Distance rows of `points` (same cutoff and snap settings as the planner's matrices, so cached ones are reused) */
async function distanceRows(setup: RouteSetup, config: PositionalConfig, points: Point[]) {
    return fetchWalkingDistanceMatrix(points, setup.pois, {
        cutoffMeters: Math.max(config.pullRadius, MATRIX_CUTOFF_FLOOR),
        includeSnapDistance: true,
        splitColumnsAt: residentialColumnSplit(setup.pois),
    });
}

/**
 * z_eval: the stop set scored by scoreDistanceRows. Grid-SA/Gravity-SA stops are
 * candidates, so their rows come from the method's candidate matrix at the
 * run's β (the one the SA used, from the cache); any other stop set gets its
 * own matrix. `scoreBeta` (default the run's β) is the β the rows are scored
 * at: z_eval_beta2 passes 2 while the candidates stay the run's.
 */
async function zEval(
    setup: RouteSetup,
    config: PositionalConfig,
    method: PositionalMethod,
    stops: Point[],
    scoreBeta: number = config.beta,
): Promise<number> {
    let rows;
    if (method === 'grid-sa' || method === 'gravity-sa') {
        const set = candidateSet(setup, method, config);
        const { matrix } = await distanceRows(setup, config, set.points);
        const index = new Map(set.points.map((p, i) => [`${p.lat},${p.lng}`, i]));
        rows = stops.map(p => {
            const i = index.get(`${p.lat},${p.lng}`);
            if (i === undefined) throw new Error(`z_eval: ${method} stop ${p.lat},${p.lng} is not one of its candidates`);
            return matrix[i];
        });
    } else {
        rows = (await distanceRows(setup, config, stops)).matrix;
    }
    return scoreDistanceRows(rows, {
        pois: setup.pois, pullRadius: config.pullRadius, beta: scoreBeta,
        priorityCategories: setup.categories, allCategories: setup.categories,
    });
}

async function executeRun(
    setup: RouteSetup,
    config: PositionalConfig,
    method: PositionalMethod,
    sMinRequested: number | null,
    seed: number | null,
): Promise<RunFile> {
    const started = performance.now();
    const n = setup.realChainages.length;
    const [a, b] = config.pinTerminals
        ? [setup.terminals[0].chainage, setup.terminals[1].chainage]
        : [0, setup.length];

    let modelChainages: number[];
    let modelPoints: Point[];
    let objective: number;
    let fallbackPct: number;
    let methodUsed: MethodUsed | 'uniform' | 'real' = method === 'real' ? 'real' : 'uniform';
    // The stop set z_eval and objective_value score (real: one point per unique stop_id)
    let scoredStops: Point[];
    let sMinEffective: number | null = null;
    let relaxed: boolean | null = null;
    let feasibleGridSa: number | null = null;
    let feasibleGravitySa: number | null = null;
    let candidateChainages: number[] | null = null;

    if (method === 'uniform' || method === 'real') {
        modelChainages = method === 'real' ? [...setup.realChainages] : uniformChainages(a, b, n);
        modelPoints = method === 'real'
            ? setup.route.visits.map(v => v.point)
            : modelChainages.map(c => interpolateAlongPath(setup.route.shape, setup.cum, c));
        scoredStops = method === 'real' ? setup.realPoints : modelPoints;
        const evaluation = await evaluateStopSet({
            stops: scoredStops, pois: setup.pois, pullRadius: config.pullRadius, beta: config.beta,
            priorityCategories: setup.categories, allCategories: setup.categories, strictNetwork: true,
        });
        objective = evaluation.score;
        const requested = scoredStops.length * setup.pois.length - evaluation.skippedCellCount;
        fallbackPct = requested > 0 ? (100 * evaluation.fallbackCellCount) / requested : 0;
    } else {
        const own = candidateSet(setup, method, config);
        const { interior } = own;
        const used = own.methodUsed;
        methodUsed = used;
        const fixedStops = config.pinTerminals ? setup.terminals : [];
        const k = n - fixedStops.length;
        candidateChainages = own.chainages;
        // Same constraint for both methods: the smaller feasible s_min of the two candidate sets
        const fits = Object.fromEntries(CANDIDATE_METHODS.map(m => {
            const set = candidateSet(setup, m, config);
            return [m, relaxedSpacing(set.chainages, set.fixedIdx, k, sMinRequested!)];
        })) as Parameters<typeof sharedSpacing>[0];
        feasibleGridSa = fits['grid-sa']?.sMin ?? null;
        feasibleGravitySa = fits['gravity-sa']?.sMin ?? null;
        const shared = sharedSpacing(fits, sMinRequested!);
        sMinEffective = shared.sMin;
        relaxed = shared.relaxed;
        const plan = await runPlacement(
            {
                pointA: setup.route.shape[0], pointB: setup.route.shape[setup.route.shape.length - 1],
                routePath: setup.route.shape, pois: setup.pois, pullRadius: config.pullRadius, beta: config.beta,
                priorityCategories: setup.categories, allCategories: setup.categories,
                seed: seed!, stationCount: k, minStopSpacing: sMinEffective, fixedStops, strictNetwork: true,
            },
            interior, method, used,
        );
        const d = plan.diagnostics;
        if (d.stationCountClamped || plan.stations.length !== n) {
            throw new Error(`placement returned ${plan.stations.length} stops, expected ${n} (s_min ${sMinEffective})`);
        }
        modelChainages = plan.stations.map(s => s.chainage!);
        modelPoints = plan.stations.map(s => s.position);
        scoredStops = modelPoints;
        objective = d.sa.bestScore;
        const requested = d.totalCells - d.skippedCellCount;
        fallbackPct = requested > 0 ? (100 * d.fallbackCellCount) / requested : 0;
    }

    const err = positionalErrors(modelChainages, setup.realChainages);
    const nn = nearestMetrics(modelChainages, setup.realChainages);
    const modelGaps = stopGaps(modelChainages);
    const plaus = plausibility(modelPoints.map((point, i) => ({ point, chainage: modelChainages[i] })), setup.realStops);
    const spacing = candidateChainages ? candidateSpacing(candidateChainages) : null;
    const realLatLon = setup.route.visits.map(v => latLon(v.point));

    const row: PositionalRow = {
        route_file: setup.file,
        city: routeCityOf(setup.file) ?? setup.route.agencyName,
        route_id: setup.route.routeId,
        demand: config.demandMode,
        method,
        method_used: methodUsed,
        count_mode: config.countMode,
        pin_terminals: config.pinTerminals,
        s_min_requested: sMinRequested,
        s_min_effective: sMinEffective,
        smin_relaxed: relaxed,
        s_min_feasible_grid_sa: feasibleGridSa,
        s_min_feasible_gravity_sa: feasibleGravitySa,
        // The smallest gap this method's candidates actually allow under s_min_effective
        smin_binding_m: candidateChainages && sMinEffective !== null ? smallestAllowedGap(candidateChainages, sMinEffective) : null,
        seed,
        n_real_visits: n,
        n_real_unique_ids: setup.realStops.length,
        route_length_m: setup.length,
        real_gap_mean_m: setup.realGaps.mean,
        real_gap_cv: setup.realGaps.cv,
        real_gap_min_m: setup.realGaps.min,
        n_candidates: candidateChainages ? candidateChainages.length : null,
        mean_candidate_spacing_m: spacing ? spacing.mean : null,
        max_candidate_gap_m: spacing ? spacing.maxGap : null,
        quantization_floor_m: candidateChainages ? quantizationFloor(setup.realChainages, candidateChainages) : null,
        mean_err_m: err.mean,
        median_err_m: err.median,
        p90_err_m: err.p90,
        pct_within_100m: err.pctWithin100,
        pct_within_200m: err.pctWithin200,
        nn_real_to_model_mean_m: nn.realToModelMean,
        nn_real_to_model_median_m: nn.realToModelMedian,
        nn_model_to_real_mean_m: nn.modelToRealMean,
        nn_pct_real_within_100m: nn.pctRealWithin100,
        real_order_violations: setup.realOrderViolations,
        // Uniform has no s_min: empty
        n_real_gaps_below_smin: sMinEffective === null ? null : gapsBelow(setup.realChainages, sMinEffective),
        model_min_gap_m: modelGaps.min,
        precision200: plaus.precision200,
        recall200: plaus.recall200,
        objective_value: objective,
        osrm_fallback_pct: fallbackPct,
        runtime_ms: Math.round(performance.now() - started),
        z_eval: await zEval(setup, config, method, scoredStops),
        has_gap_over_2km: hasExpressGap(setup.realGaps),
        // Only Gravity-SA's candidates depend on it
        gravity_radius_m: method === 'gravity-sa' ? config.gravityRadiusM : null,
    };
    if (config.betas) {
        // β-sensitivity mode: the run's β and the same stop set scored at β = 2
        row.beta = config.beta;
        row.z_eval_beta2 = await zEval(setup, config, method, scoredStops, BETA_REFERENCE);
    }
    const order = modelChainages.map((c, i) => [c, i] as const).sort((x, y) => x[0] - y[0]).map(([, i]) => i);
    return {
        row,
        config: { ...config, method, s_min_requested: sMinRequested, seed, seedStreams: SEED_STREAM_VERSION },
        model: { chainages: order.map(i => modelChainages[i]), latLon: order.map(i => latLon(modelPoints[i])) },
        real: { chainages: setup.realChainages, latLon: realLatLon, stopIds: setup.route.visits.map(v => v.stopId) },
        errors_m: err.errors,
    };
}

// ---------------------------------------------------------------------------
// Experiment
// ---------------------------------------------------------------------------

function csvValue(v: PositionalRow[keyof PositionalRow]): string {
    if (v === null || v === undefined) return '';
    const s = String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** CSV order: route, β (β mode only), method (METHODS order, then real), s_min, seed */
function sortPositionalRows(rows: PositionalRow[]): PositionalRow[] {
    const order = POSITIONAL_ORDER;
    return rows.sort((x, y) =>
        String(x.route_file).localeCompare(String(y.route_file)) ||
        Number(x.beta ?? 0) - Number(y.beta ?? 0) ||
        order.indexOf(x.method as PositionalMethod) - order.indexOf(y.method as PositionalMethod) ||
        Number(x.s_min_requested ?? 0) - Number(y.s_min_requested ?? 0) ||
        Number(x.seed ?? 0) - Number(y.seed ?? 0));
}

function writePositionalCsv(path: string, rows: PositionalRow[], columns: readonly (keyof PositionalRow)[] = POSITIONAL_CSV_COLUMNS): void {
    writeFileSync(path,
        [columns.join(','), ...rows.map(r => columns.map(c => csvValue(r[c] ?? null)).join(','))].join('\n') + '\n');
}

/** results.csv from every run file (resumed runs included); β mode passes BETA_CSV_COLUMNS */
export function rebuildPositionalCsv(outDir: string, columns: readonly (keyof PositionalRow)[] = POSITIONAL_CSV_COLUMNS): PositionalRow[] {
    const runsDir = join(outDir, 'runs');
    const rows = sortPositionalRows(existsSync(runsDir)
        ? readdirSync(runsDir).filter(f => f.endsWith('.json')).sort()
            .map(f => readRunFile<RunFile>(join(runsDir, f)).row)
        : []);
    writePositionalCsv(join(outDir, 'results.csv'), rows, columns);
    return rows;
}

function gitInfo(cwd: string): { commit: string | null, dirty: boolean | null } {
    try {
        const commit = execSync('git rev-parse HEAD', { cwd, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
        const dirty = execSync('git status --porcelain', { cwd, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() !== '';
        return { commit, dirty };
    } catch {
        return { commit: null, dirty: null };
    }
}

/** Matrix events of one route: persistent-cache hits, OSRM fetches (with request counts), merges */
export function summarizeMatrixLog(events: MatrixBlockEvent[]) {
    const size = (e: MatrixBlockEvent) => `${e.rows}×${e.cols}`;
    const fetched = events.filter(e => e.source === 'fetched');
    return {
        fromCache: events.filter(e => e.source === 'store').map(size),
        fetched: fetched.map(e => ({ size: size(e), requests: e.chunks ?? 0, failedChunks: e.failedChunks ?? 0, fallbackCells: e.fallbackCells })),
        merged: events.filter(e => e.source === 'merged').map(size),
        memoryHits: events.filter(e => e.source === 'memory').length,
        osrmRequests: fetched.reduce((s, e) => s + (e.chunks ?? 0), 0),
    };
}

type FetchBlock = { limit: number, rawCount: number, rawTypeCounts: Record<string, number>, truncated: boolean };
type ResidentialFetchBlock = FetchBlock & {
    mode: string, queries: unknown[], timestampOsmBase: string | null, buildingsWithinBuffer: number, residentialBuildings: number,
    residentialPoints: number, aggregation: { cellM: number }, weightScheme: string, weightFactor: number, residentialWeightShare: number,
};

/** Every route's frozen POI snapshot (count, OSM data version, endpoint), whether or not this invocation ran it */
export function poiSnapshotTable(root: string, config: PositionalConfig, files: string[]) {
    return files.map(file => {
        const route = routeNameOf(file);
        const path = join(root, config.frozenDir, route, `pois_${config.demandMode}.json`);
        if (!existsSync(path)) return { route, routeFile: file, poiCount: null, timestampOsmBase: 'missing', endpoint: null, snapshotDate: null };
        const frozen = JSON.parse(readFileSync(path, 'utf8')) as {
            pois: unknown[], snapshotDate?: string, overpass?: { timestampOsmBase?: string | null, endpoint?: string } | null,
            fetch?: FetchBlock | { poi: FetchBlock, residential: ResidentialFetchBlock },
        };
        // poi+res snapshots carry one block per source; POI-only snapshots a single block
        const poiFetch = frozen.fetch && 'poi' in frozen.fetch ? frozen.fetch.poi : frozen.fetch;
        const res = frozen.fetch && 'residential' in frozen.fetch ? frozen.fetch.residential : null;
        const gtfs = loadRouteFromGtfsZip(readFileSync(join(root, 'routes', file)), route);
        const gaps = realGapStats(projectStopsOnShape(gtfs.shape, gtfs.visits.map(v => v.point), { log: false }).stops.map(p => p.chainage));
        return {
            route,
            routeFile: file,
            city: routeCityOf(file),
            poiCount: frozen.pois.length,
            timestampOsmBase: frozen.overpass?.timestampOsmBase ?? 'missing',
            endpoint: frozen.overpass?.endpoint ?? null,
            snapshotDate: frozen.snapshotDate ?? null,
            // null for snapshots frozen before the truncation fix (frozen_v4 and earlier)
            fetchLimit: poiFetch?.limit ?? null,
            rawCount: poiFetch?.rawCount ?? null,
            rawTypeCounts: poiFetch?.rawTypeCounts ?? null,
            truncated: poiFetch === undefined ? null : res ? poiFetch.truncated || res.truncated : poiFetch.truncated,
            ...(res ? {
                residential: {
                    limit: res.limit, rawCount: res.rawCount, rawTypeCounts: res.rawTypeCounts, truncated: res.truncated,
                    mode: res.mode, queries: res.queries.length, timestampOsmBase: res.timestampOsmBase,
                    buildingsWithinBuffer: res.buildingsWithinBuffer, residentialBuildings: res.residentialBuildings,
                    residentialPoints: res.residentialPoints, aggregationM: res.aggregation.cellM,
                    weightScheme: res.weightScheme, weightFactor: res.weightFactor, residentialWeightShare: res.residentialWeightShare,
                },
            } : {}),
            nRealVisits: gtfs.visits.length,
            realGapMean_m: gaps.mean,
            realGapCv: gaps.cv,
            realGapMin_m: gaps.min,
            realGapMax_m: gaps.max,
            hasGapOver2km: hasExpressGap(gaps),
        };
    });
}

export type PositionalSummary = { rows: PositionalRow[], computed: number, skipped: number, failedRoutes: { route: string, reason: string }[], excluded: string[] };

export async function runPositional(options: PositionalOptions): Promise<PositionalSummary> {
    const log = options.log ?? (line => console.log(line));
    const { root, rerunCsv } = options;
    if (rerunCsv !== undefined && (rerunCsv === 'results.csv' || !/^[\w.-]+\.csv$/.test(rerunCsv))) {
        throw new Error(`--rerun-csv needs a .csv file name other than results.csv (got "${rerunCsv}")`);
    }
    const configFile = options.configFile ?? 'config_positional.json';
    const config = loadPositionalConfig(root, configFile);
    if (options.betas) {
        if (!config.betas) throw new Error('--betas needs a β-sensitivity config (one with a "betas" list)');
        config.betas = options.betas;
    }
    const betaMode = config.betas !== undefined;
    if (betaMode) {
        if (config.betas!.length === 0 || config.betas!.some(b => !Number.isFinite(b) || b <= 0)) throw new Error(`betas must be positive numbers (got ${JSON.stringify(config.betas)})`);
        if (config.resultsDir.replace(/\/+$/, '') === PROTECTED_RESULTS_DIR) throw new Error(`β-sensitivity runs never write to ${PROTECTED_RESULTS_DIR}/`);
        if (options.rescore || rerunCsv) throw new Error('--rescore and --rerun-csv are not supported in β-sensitivity mode');
    }
    /** β values this invocation runs (positional mode: the config's single β, no run-id suffix) */
    const betaList: (number | undefined)[] = betaMode ? config.betas! : [undefined];
    const csvColumns = betaMode ? BETA_CSV_COLUMNS : POSITIONAL_CSV_COLUMNS;
    const seeds = options.seeds ?? config.seeds;
    const methods = options.methods ?? config.methods;
    const sMins = options.sMins ?? config.sMins;
    const outDir = join(root, config.resultsDir);
    const runsDir = join(outDir, 'runs');
    mkdirSync(runsDir, { recursive: true });
    const errorLog = join(outDir, 'errors.log');
    const logError = (msg: string) => {
        appendFileSync(errorLog, `${new Date().toISOString()} ${msg}\n`);
        log(`[positional] ERROR ${msg}`);
    };

    log('[positional] note: experiments/results/ predates the seed-stream change (seeds are now derived with ' +
        `${SEED_STREAM_VERSION}); its SA selections are not reproducible with this code`);
    const all = listRouteZips(join(root, 'routes'));
    const excluded = all.filter(isCopyRoute);
    if (excluded.length > 0) log(`[positional] excluded copy routes: ${excluded.join(', ')}`);
    const wanted = options.route?.split(',').map(r => r.trim()).filter(Boolean);
    const files = all.filter(f => !isCopyRoute(f)).filter(f => !wanted || wanted.some(r => routeNameOf(f) === r || f === r));
    if (wanted) {
        const missing = wanted.filter(r => !files.some(f => routeNameOf(f) === r || f === r));
        if (missing.length > 0) throw new Error(`unknown route(s): ${missing.join(', ')}`);
    }

    let computed = 0;
    let skipped = 0;
    const failedRoutes: PositionalSummary['failedRoutes'] = [];
    const snapshots: Record<string, string> = {};
    /** Rows of the runs computed by this invocation (what --rerun-csv writes) */
    const computedRows: PositionalRow[] = [];
    /** Per route: which distance matrices (or split blocks) came from a cache and which were fetched from OSRM */
    const matrixBlocks: Record<string, ReturnType<typeof summarizeMatrixLog>> = {};
    takeMatrixLog();
    let current: string | null = null;
    const flushMatrixLog = () => {
        const events = takeMatrixLog();
        if (current !== null && events.length > 0) matrixBlocks[current] = summarizeMatrixLog(events);
    };

    for (const [r, file] of files.entries()) {
        const name = routeNameOf(file);
        flushMatrixLog();
        current = name;
        const tag = `[positional] route ${r + 1}/${files.length} ${name}`;
        const specs: { method: PositionalMethod, sMin: number | null, seed: number | null, beta: number | undefined }[] = [];
        for (const beta of betaList) {
            if (methods.includes('uniform')) specs.push({ method: 'uniform', sMin: null, seed: null, beta });
            for (const method of CANDIDATE_METHODS) {
                if (!methods.includes(method)) continue;
                for (const sMin of sMins) for (const seed of seeds) specs.push({ method, sMin, seed, beta });
            }
            if (methods.includes('real')) specs.push({ method: 'real', sMin: null, seed: null, beta });
        }
        const idOf = (s: (typeof specs)[number]) => runId(name, s.method, s.sMin, s.seed, s.beta);
        const runPath = (s: (typeof specs)[number]) => join(runsDir, `${idOf(s)}.json`);
        /** The config a run executes with: its own β in β mode */
        const runConfig = (s: (typeof specs)[number]): PositionalConfig => (s.beta === undefined ? config : { ...config, beta: s.beta });
        // A finished run, possibly saved under its pre-rename file name
        const finishedRun = (s: (typeof specs)[number]) => resolveRunFile(runPath(s));
        if (options.rescore) {
            try {
                const setup = setupRoute(root, config, file);
                snapshots[name] = setup.timestampOsmBase ?? 'missing';
                let added = 0;
                for (const spec of specs) {
                    const path = finishedRun(spec) ?? runPath(spec);
                    const id = idOf(spec);
                    try {
                        if (!existsSync(path)) {
                            // Only the real reference is computed here: no SA in a rescore
                            if (spec.method !== 'real') continue;
                            writeFileSync(path, JSON.stringify(await executeRun(setup, config, 'real', null, null), null, 1));
                            computed++;
                            continue;
                        }
                        const run = readRunFile<RunFile>(path);
                        const hasZ = typeof run.row.z_eval === 'number';
                        const hasGapFlag = typeof run.row.has_gap_over_2km === 'boolean';
                        if (hasZ && hasGapFlag) { skipped++; continue; }
                        if (!hasZ) {
                            const stops = run.model.latLon.map(([lat, lng]) => ({ lat, lng }));
                            // Uniform's objective_value scored its own points; real scores its unique stops
                            run.row.z_eval = await zEval(setup, config, spec.method, spec.method === 'real' ? setup.realPoints : stops);
                        }
                        if (!hasGapFlag) run.row.has_gap_over_2km = hasExpressGap(setup.realGaps);
                        writeFileSync(path, JSON.stringify(run, null, 1));
                        added++;
                    } catch (err) {
                        logError(`${id}: rescore: ${err instanceof Error ? err.message : String(err)}`);
                    }
                }
                log(`${tag} | rescore: z_eval / has_gap_over_2km added to ${added} run(s)`);
            } catch (err) {
                const reason = err instanceof Error ? err.message : String(err);
                failedRoutes.push({ route: name, reason });
                logError(`${name}: route failed: ${reason}`);
            }
            continue;
        }
        const pending = specs.filter(s => finishedRun(s) === null);
        skipped += specs.length - pending.length;
        if (config.copiedRuns?.routes.includes(name) && pending.length > 0) {
            // A copied route is never recomputed: its runs must all come from copiedRuns.from
            const reason = `listed in copiedRuns but ${pending.length}/${specs.length} run(s) missing — copy them from ${config.copiedRuns.from}`;
            failedRoutes.push({ route: name, reason });
            logError(`${name}: route failed: ${reason}`);
            continue;
        }
        try {
            const setup = setupRoute(root, config, file);
            snapshots[name] = setup.timestampOsmBase ?? 'missing';
            if (pending.length === 0) {
                log(`${tag} | all ${specs.length} runs done — skipped`);
                continue;
            }
            log(`${tag} | N=${setup.realChainages.length} visits (${setup.realStops.length} unique ids), L=${(setup.length / 1000).toFixed(1)} km, ` +
                `real order violations ${setup.realOrderViolations}, ${pending.length}/${specs.length} run(s) to do`);
            // All-or-nothing: the route's runs are buffered and written only once every one of them succeeded
            const finished: { id: string, result: RunFile }[] = [];
            for (const spec of pending) {
                const id = idOf(spec);
                log(`${tag}${spec.beta === undefined ? '' : ` | β ${spec.beta}`} | ${spec.method}${spec.sMin === null ? '' : ` | s_min ${spec.sMin}`}${spec.seed === null ? '' : ` | seed ${spec.seed}`}`);
                try {
                    finished.push({ id, result: await executeRun(setup, runConfig(spec), spec.method, spec.sMin, spec.seed) });
                } catch (err) {
                    throw new Error(`${id}: ${err instanceof Error ? err.message : String(err)}`);
                }
            }
            for (const { id, result } of finished) writeFileSync(join(runsDir, `${id}.json`), JSON.stringify(result, null, 1));
            computed += finished.length;
            computedRows.push(...finished.map(f => f.result.row));
            log(`${tag} | ${finished.length} run(s) written`);
        } catch (err) {
            const reason = err instanceof Error ? err.message : String(err);
            failedRoutes.push({ route: name, reason });
            logError(`${name}: route failed: ${reason}`);
        }
    }

    flushMatrixLog();
    // Kept across invocations (a resumed run keeps the earlier routes' entries)
    const blocksPath = join(outDir, rerunCsv ? 'matrix_blocks_rerun.json' : 'matrix_blocks.json');
    const allBlocks = { ...(existsSync(blocksPath) ? JSON.parse(readFileSync(blocksPath, 'utf8')) as Record<string, unknown> : {}), ...matrixBlocks };
    writeFileSync(blocksPath, JSON.stringify(allBlocks, null, 1));

    let rows: PositionalRow[];
    if (rerunCsv) {
        // Only this invocation's rows; results.csv and run_meta.json stay as they are
        rows = sortPositionalRows(computedRows);
        writePositionalCsv(join(outDir, rerunCsv), rows);
    } else {
        rows = rebuildPositionalCsv(outDir, csvColumns);
    }
    writeFileSync(join(outDir, rerunCsv ? 'run_meta_rerun.json' : 'run_meta.json'), JSON.stringify({
        date: new Date().toISOString(),
        git: gitInfo(root),
        osrmBaseUrl: osrmApi.baseUrl,
        osrmRequests: getOsrmRequestStats(),
        rerunCsv: rerunCsv ?? null,
        configFile,
        ...(betaMode ? {
            betas: config.betas,
            betaReference: BETA_REFERENCE,
            zEvalBeta2: 'z_eval_beta2: the run\'s stop set (SA methods: rows of the candidate matrix at the run\'s β) scored by scoreDistanceRows at β = 2',
            csvColumns,
        } : {}),
        seeds,
        methods,
        sMins,
        config,
        candidateCountRule: `N_cand = min(200, max(75, ceil(L/100))); Grid-SA: even lattice; Gravity-SA: gravity-potential peaks (20 m sampling, ≥150 m apart, POIs within gravityRadius_m = ${config.gravityRadiusM} m) + fill ≥75 m from peaks; ` +
            (config.pinTerminals ? 'restricted to the span between the pinned real terminals, which are added as fixed candidates' : 'whole route'),
        gravityRadius_m: config.gravityRadiusM,
        sMinRelaxation: 'if N stops do not fit at s_min, the largest s_min ≤ requested that fits (binary search, 1 cm); N is never reduced',
        zEval: 'z_eval: scoreDistanceRows (the evaluator evaluateStopSet uses) on the run\'s stop set — Grid-SA/Gravity-SA: rows of the method\'s cached candidate matrix; uniform: its own points; real: one point per unique stop_id at its GTFS coordinates',
        objective: { name: 'accessibility', alpha: SIC_ALPHA, beta: betaMode ? config.betas : config.beta, D0: SIC_D0, distanceFloor_m: MIN_SIC_DIST, pullRadius_m: config.pullRadius },
        saSchedule: { T0: 'auto: -mean|Δ| / ln 0.8 over 50 feasible moves (score normalized by total demand)', coolingRate: 0.95, movesPerTemp: 100, Tmin: 'T0 × 1e-3', prng: 'mulberry32', seedStreams: SEED_STREAM_VERSION },
        errorPairing: 'model and real chainages each sorted, paired by index; real visits projected with the sequence-aware DP (stopProjection.ts)',
        nearestNeighbour: 'nn_* columns: along-route distance from each real stop to the nearest model stop (and model → real)',
        sminBinding: 'smin_binding_m: the smallest gap between two candidates that is ≥ s_min_effective (for an even grid ⌈s/step⌉·step)',
        realGapCovariates: 'real_gap_*: consecutive gaps of the real visits\' chainages; cv = sample SD / mean',
        expressRule: `has_gap_over_2km: any real consecutive gap (along-route chainage) > ${EXPRESS_GAP_M} m (Devunuri et al. 2024)`,
        routes: 'routes/out_<city>/<name>.zip; route name = <city>-<name>',
        timestampOsmBase: snapshots,
        poiSnapshots: poiSnapshotTable(root, config, all.filter(f => !isCopyRoute(f))),
        excludedCopyRoutes: excluded,
        // Which routes' run files were copied from an earlier folder and which were computed into this one
        routeProvenance: config.copiedRuns ? {
            copiedFrom: config.copiedRuns.from,
            copiedRoutes: config.copiedRuns.routes,
            computedRoutes: all.filter(f => !isCopyRoute(f)).map(routeNameOf).filter(r => !config.copiedRuns!.routes.includes(r)),
        } : null,
        matrixBlocks: {
            note: 'per route: matrices (and splitColumnsAt blocks) read from the persistent cache vs fetched from OSRM; merged = POI head + residential tail; memoryHits = reuses within the run. Routes of earlier invocations are kept (matrix_blocks.json)',
            routes: allBlocks,
        },
        note: 'experiments/results/ predates the seed-stream change',
        computed, skipped, failedRoutes,
    }, null, 1));
    log(`[positional] done: ${computed} run(s) computed, ${skipped} skipped, ${failedRoutes.length} route(s) failed — ${rows.length} rows in ${rerunCsv ?? 'results.csv'}`);
    for (const f of failedRoutes) log(`[positional]   failed ${f.route}: ${f.reason}`);
    return { rows, computed, skipped, failedRoutes, excluded };
}
