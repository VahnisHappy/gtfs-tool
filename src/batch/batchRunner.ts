/**
 * LEGACY EXPERIMENT: not the thesis runner. The thesis results come from
 * positional.ts (`npm run batch -- --experiment positional`).
 *
 * The plans made here use the planner's shared defaults, not the thesis values:
 *   - minimum stop spacing 300 m (MIN_STOP_SPACING_M); thesis baseline 150 m
 *   - Gravity-SA potential radius 1000 m (GRAVITY_POTENTIAL_RADIUS_M); thesis 700 m
 * Don't change these numbers or compare results/ with the thesis results.
 *
 * Still in use, so don't delete this file: `--prefetch` (freezes the POI
 * snapshots the thesis runs read) and the route-zip helpers that positional.ts
 * imports (isCopyRoute, listRouteZips, routeCityOf, routeNameOf).
 *
 * Headless batch runner (Node only).
 *
 * For every one-trip GTFS route in <root>/routes/*.zip:
 *   1. POIs inside a poiAreaBufferM buffer of the trip's shape, fetched once
 *      per demand mode and frozen to <root>/frozen/<route>/pois_<mode>.json
 *   2. the real stops (unique stop_ids) evaluated once per demand mode × β
 *   3. Grid-SA / Gravity-SA plans per demand mode × β × seed (auto count,
 *      strictNetwork), each evaluated with evaluateStopSet
 *   4. a random reference per demand mode × β × seed: as many stops as that
 *      seed's Gravity-SA optimalP, at random along the route (300 m apart)
 *
 * The planner itself is untouched: plans go through runStationPlan with the
 * trip's shape as an imported route (never the Direction API).
 *
 * Coverage has ONE denominator per route and demand mode: the demand of POIs
 * within pullRadius walking of a dense reference set (the Grid-SA candidates,
 * about every 100 m along the shape). It is computed once, frozen next to the
 * POIs, and used both as the count search's target and for coverage_pct of
 * every method (real and random included).
 *
 * Every row is evaluated the same way — evaluateStopSet on the row's own stop
 * coordinates — so Z, coverage and the matrix cell counts never come from
 * another method's candidates.
 *
 * Outputs: <root>/results/runs/<route>/<mode>_b<β>_<method>[_s<seed>].json
 * (one per run; existing files are skipped on the next run), results.csv
 * rebuilt from all run files, and manifest.json.
 */

import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import type { CandidateMethod, ImportedRoute, Point, POI } from '../types';
import { osrmApi } from '../services/api';
import { searchPOIsComplete } from '../services/poiSearch';
import type { PoiFetchStats } from '../services/poiSearch';
import type { SearchPoisResponse } from '../services/api';
import { filterPOIsNearPath, routeQueryRing } from '../services/routeArea';
import {
    COVERAGE_TARGET,
    MATRIX_CUTOFF_FLOOR,
    SEED_STREAM_VERSION,
    MIN_STOP_SPACING_M,
    SIC_ALPHA,
    SIC_D0,
    evaluateStopSet,
    routeLength,
    smallestGap,
} from '../services/stationPlannerCore';
import type { Candidate, StopSetEvaluation } from '../services/stationPlannerCore';
import { gridSaCandidates } from '../services/gridSaPlanner';
import { methodRank } from '../constants/methods';
import { readRunFile, resolveRunFile } from './resultLoader';
import { buildComparisonExport, importedPlanRoute, runStationPlan } from '../services/stationPlanRunner';
import type { ComparisonExport } from '../services/stationPlanRunner';
import { countStopLocations, projectStopsOnShape, uniqueStopIds } from '../services/stopProjection';
import { loadRouteFromGtfsZip } from './gtfsZip';
import type { BatchRoute } from './gtfsZip';
import { plausibility } from './plausibility';
import type { Plausibility, RealStop } from './plausibility';
import { randomFeasibleStops } from './randomPlacement';

// ---------------------------------------------------------------------------
// Config, rows
// ---------------------------------------------------------------------------

export type BatchConfig = {
    seeds: number[],
    methods: CandidateMethod[],
    /** Only 'poi' exists; other modes are skipped with a warning */
    demandModes: string[],
    betas: number[],
    pullRadius: number,
    poiAreaBufferM: number,
    /** Optional city label per route name (default: the zip's agency_name) */
    cities?: Record<string, string>,
}

export const SUPPORTED_DEMAND_MODES = ['poi'];

export type BatchMethod = CandidateMethod | 'random' | 'real';

export const CSV_COLUMNS = [
    'city', 'route_id', 'direction_id', 'demandMode', 'beta', 'method', 'method_used', 'seed', 'optimalP',
    'location_count', 'n_real_stops', 'Z', 'coverage_pct', 'coverageTargetReached', 'precision200', 'recall200',
    'recallPOI200', 'achievedMinSpacing', 'candidateCount', 'gravityPeakCount', 'fillCount', 'fallbackCellCount',
    'skippedCellCount', 'total_cells', 'coverable_demand', 'runtime_ms',
] as const;

export type CsvRow = Record<(typeof CSV_COLUMNS)[number], string | number | boolean | null>;

export type BatchOptions = {
    /** Folder holding routes/, config.json; frozen/, cache/, results/ are written here */
    root: string,
    /** Run only this route (zip name without .zip) */
    route?: string,
    /** Override config seeds / methods (pilot runs) */
    seeds?: number[],
    methods?: CandidateMethod[],
    log?: (line: string) => void,
    /** Only fetch and freeze the POIs (Overpass) of every route — no planning, no OSRM */
    prefetch?: boolean,
    /** --prefetch: folder under root to freeze into (default 'frozen') */
    frozenDir?: string,
    /** --prefetch: pin the backend's Overpass endpoint (one OSM data version) */
    overpassEndpoint?: string,
    /** --prefetch with a pinned endpoint: max spread of timestamp_osm_base across routes (default 120 min) */
    maxOsmBaseSpreadMin?: number,
    /** Leave out route zips whose name contains " copy" (listed in the log) */
    excludeCopies?: boolean,
    /**
     * Rerun only what failed or is missing: routes whose runs all exist with a
     * valid row are skipped; runs with a missing or invalid row are recomputed.
     */
    onlyFailed?: boolean,
    /**
     * Test hook: where the random reference puts its stops (default: seeded
     * random positions on the Grid-SA grid, ≥ MIN_STOP_SPACING_M apart).
     */
    placeRandom?: (args: { grid: Candidate[], p: number, seed: number, ctx: RouteContext }) => { point: Point, chainage: number }[],
}

export type BatchSummary = {
    rows: CsvRow[],
    computed: number,
    skipped: number,
    failedRoutes: { route: string, reason: string }[],
    /** Runs that failed a sanity check (no JSON written, so the next run retries them) */
    failedRuns: { route: string, run: string, reason: string }[],
    /** --prefetch: POI snapshots now frozen (fetched or already present) */
    prefetched?: number,
}

type OverpassSource = NonNullable<SearchPoisResponse['source']>;
/**
 * `fetch` (snapshots frozen since the truncation fix): the query's limit, raw
 * Overpass counts by OSM type, truncated=false, and the OSM types kept after
 * the buffer filter. Older snapshots (frozen_v4 and earlier) have no `fetch`.
 */
type FrozenPois = {
    snapshotDate: string, pois: POI[], overpass?: OverpassSource | null,
    fetch?: PoiFetchStats & { keptTypeCounts: Record<NonNullable<POI['osmType']>, number> },
};

type RunFile = {
    row: CsvRow,
    /** Present for Grid-SA/Gravity-SA runs: the UI comparison export */
    export?: ComparisonExport,
    stops: [number, number][],
    real_stops: [number, number][],
    real_stop_ids: string[],
    real_visit_chainages: number[],
    evaluation: Omit<StopSetEvaluation, 'covered' | 'ridership'>,
    plausibility: Plausibility,
}

const latLon = (p: Point) => [p.lat, p.lng] as [number, number];

function readJson<T>(path: string): T {
    return JSON.parse(readFileSync(path, 'utf8')) as T;
}

function writeJson(path: string, data: unknown) {
    mkdirSync(join(path, '..'), { recursive: true });
    writeFileSync(path, JSON.stringify(data, null, 1));
}

export function runFileName(demandMode: string, beta: number, method: BatchMethod, seed: number | null): string {
    return `${demandMode}_b${beta}_${method}${seed === null ? '' : `_s${seed}`}.json`;
}

function csvValue(v: CsvRow[keyof CsvRow]): string {
    if (v === null || v === undefined) return '';
    const s = String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows: CsvRow[]): string {
    return [CSV_COLUMNS.join(','), ...rows.map(r => CSV_COLUMNS.map(c => csvValue(r[c])).join(','))].join('\n') + '\n';
}

// ---------------------------------------------------------------------------
// Per-route context
// ---------------------------------------------------------------------------

export type RouteContext = {
    route: BatchRoute,
    imported: ImportedRoute,
    pois: POI[],
    allCategories: string[],
    /** Per POI: within pullRadius walking of the dense reference set — the coverage denominator for every run */
    coverable: boolean[],
    /** Σ weight of coverable POIs */
    coverableDemand: number,
    /** Unique real stops with every visit's chainage and POIs in reach */
    realStops: RealStop[],
    realPoints: Point[],
    visitChainages: number[],
}

function toImportedRoute(route: BatchRoute, city: string | null): ImportedRoute {
    const ids = uniqueStopIds(route.visits.map(v => v.stopId));
    const firstVisit = new Map<string, Point>();
    for (const v of route.visits) if (!firstVisit.has(v.stopId)) firstVisit.set(v.stopId, v.point);
    return {
        shape: route.shape,
        realStops: ids.map(id => firstVisit.get(id)!),
        realStopIds: ids,
        pointA: route.shape[0],
        pointB: route.shape[route.shape.length - 1],
        city,
        routeId: route.routeId,
        shortName: route.shortName,
        directionId: route.directionId,
        shapeId: route.shapeId,
        shapeSource: 'shapes',
        sourceName: `${route.name} · trip ${route.tripId}`,
    };
}

/**
 * POIs for a route and demand mode: the frozen snapshot, or fetched once and
 * frozen. `frozenDir` (default 'frozen') is relative to root; `endpoint` pins
 * the backend's Overpass endpoint for a fresh fetch.
 */
export async function frozenPois(
    root: string,
    route: BatchRoute,
    demandMode: string,
    bufferM: number,
    log: (s: string) => void,
    options: { frozenDir?: string, endpoint?: string } = {},
): Promise<FrozenPois & { fresh: boolean }> {
    const path = join(root, options.frozenDir ?? 'frozen', route.name, `pois_${demandMode}.json`);
    if (existsSync(path)) {
        const frozen = readJson<FrozenPois>(path);
        log(`[batch] ${route.name}: ${frozen.pois.length} frozen POIs (${demandMode}, ${frozen.snapshotDate})`);
        return { ...frozen, fresh: false };
    }
    // A pinned snapshot is fetched fresh: a cached response could be from an older OSM data version
    // Never truncated: one query with a limit far above any route's count; fails the route otherwise
    const { pois: found, source, stats } = await searchPOIsComplete(routeQueryRing(route.shape, bufferM), {
        endpoint: options.endpoint, fresh: options.endpoint !== undefined,
    });
    if (options.endpoint && source && source.endpoint !== options.endpoint) {
        throw new Error(`${route.name}: POIs came from ${source.endpoint}, not the pinned ${options.endpoint}`);
    }
    const pois = filterPOIsNearPath(found, route.shape, bufferM);
    // Which Overpass instance answered and the OSM data version it served, for reproducibility
    const keptTypeCounts = { node: 0, way: 0, relation: 0 };
    for (const p of pois) keptTypeCounts[p.osmType!]++;
    const frozen = {
        snapshotDate: new Date().toISOString(), demandMode, poiAreaBufferM: bufferM, count: pois.length, overpass: source,
        fetch: { ...stats, keptTypeCounts }, pois,
    };
    writeJson(path, frozen);
    log(
        `[batch] ${route.name}: fetched and froze ${pois.length} POIs (${demandMode})` +
        (source ? ` from ${source.endpoint}${source.fromCache ? ' (backend disk cache)' : ''}, osm base ${source.timestampOsmBase}` : ''),
    );
    return { ...frozen, fresh: true };
}

/** A run file whose row is complete and passes the sanity checks */
function isValidRunFile(path: string): boolean {
    const found = resolveRunFile(path);
    if (!found) return false;
    try {
        const { row } = readRunFile<RunFile>(found);
        return Number.isFinite(Number(row.Z)) && row.Z !== null && sanityCheck(row) === null;
    } catch {
        return false;
    }
}

/** Per failed route: the error (for Overpass: last error and endpoints tried) */
function logFailures(log: (s: string) => void, failedRoutes: BatchSummary['failedRoutes']) {
    if (failedRoutes.length === 0) return;
    log(`[batch] failed routes (${failedRoutes.length}):`);
    for (const f of failedRoutes) log(`[batch]   ${f.route}: ${f.reason}`);
}

/** Routes whose zip name contains " copy" are duplicates and are left out when excludeCopies is set */
export function isCopyRoute(zipName: string): boolean {
    return / copy/i.test(basename(zipName, '.zip'));
}

/**
 * Route zips under routesDir, as paths relative to it, sorted: flat files
 * (`<name>.zip`) and one folder per city (`out_<city>/<name>.zip`).
 */
export function listRouteZips(routesDir: string): string[] {
    if (!existsSync(routesDir)) return [];
    const files: string[] = [];
    for (const entry of readdirSync(routesDir, { withFileTypes: true })) {
        if (entry.isFile() && entry.name.endsWith('.zip')) files.push(entry.name);
        if (entry.isDirectory()) {
            for (const f of readdirSync(join(routesDir, entry.name))) if (f.endsWith('.zip')) files.push(`${entry.name}/${f}`);
        }
    }
    return files.sort();
}

/** City of a route from its folder (out_chicago/… → chicago); null for a flat file */
export function routeCityOf(relPath: string): string | null {
    const parts = relPath.split('/');
    return parts.length > 1 ? parts[0].replace(/^out_/, '') : null;
}

/** Route name: "<city>-<file name>" for city folders (e.g. chicago-short_49B), else the file name */
export function routeNameOf(relPath: string): string {
    const city = routeCityOf(relPath);
    const file = basename(relPath, '.zip');
    return city ? `${city}-${file}` : file;
}

/**
 * The frozen snapshots must share one OSM data version: every file needs a
 * timestamp_osm_base, all within maxSpreadMin of each other (a live instance
 * advances its base every minute while the routes are being fetched).
 */
export function checkOsmBaseConsistency(
    snapshots: { route: string, timestampOsmBase: string | null | undefined }[],
    maxSpreadMin: number,
): string | null {
    const missing = snapshots.filter(s => !s.timestampOsmBase).map(s => s.route);
    if (missing.length > 0) return `no timestamp_osm_base for: ${missing.join(', ')}`;
    const times = snapshots.map(s => Date.parse(s.timestampOsmBase!));
    const spreadMin = (Math.max(...times) - Math.min(...times)) / 60_000;
    if (spreadMin > maxSpreadMin) {
        const sorted = [...snapshots].sort((a, b) => Date.parse(a.timestampOsmBase!) - Date.parse(b.timestampOsmBase!));
        return `timestamp_osm_base differs by ${spreadMin.toFixed(0)} min (> ${maxSpreadMin}): ` +
            `${sorted[0].route} ${sorted[0].timestampOsmBase} … ${sorted.at(-1)!.route} ${sorted.at(-1)!.timestampOsmBase}`;
    }
    return null;
}

/** --prefetch: fetch and freeze every route's POIs, nothing else */
async function prefetchAll(
    root: string,
    zips: string[],
    demandModes: string[],
    config: BatchConfig,
    log: (s: string) => void,
    options: { frozenDir?: string, endpoint?: string, maxOsmBaseSpreadMin?: number } = {},
): Promise<BatchSummary> {
    const routesDir = join(root, 'routes');
    const failedRoutes: BatchSummary['failedRoutes'] = [];
    const snapshots: { route: string, timestampOsmBase: string | null | undefined }[] = [];
    let prefetched = 0;
    if (options.frozenDir || options.endpoint) {
        log(`[batch] prefetch into ${options.frozenDir ?? 'frozen'}/${options.endpoint ? `, Overpass pinned to ${options.endpoint}` : ''}`);
    }
    for (const [r, zip] of zips.entries()) {
        const name = routeNameOf(zip);
        const tag = `[batch] prefetch ${r + 1}/${zips.length} ${name}`;
        try {
            const route = loadRouteFromGtfsZip(readFileSync(join(routesDir, zip)), name);
            for (const demandMode of demandModes) {
                const frozen = await frozenPois(root, route, demandMode, config.poiAreaBufferM, () => {}, options);
                prefetched++;
                snapshots.push({ route: `${name}/${demandMode}`, timestampOsmBase: frozen.overpass?.timestampOsmBase });
                const src = frozen.overpass;
                log(
                    `${tag} | ${demandMode} | ${frozen.pois.length} POIs | ${frozen.fresh ? 'fetched' : 'already frozen'}` +
                    (src ? ` | ${src.endpoint}${src.fromCache ? ' (backend disk cache)' : ''} | osm base ${src.timestampOsmBase}` : ''),
                );
            }
        } catch (err) {
            const reason = err instanceof Error ? err.message : String(err);
            failedRoutes.push({ route: name, reason });
            log(`${tag} FAILED: ${reason}`);
        }
    }
    log(`[batch] prefetch done: ${prefetched} POI snapshot(s) frozen, ${failedRoutes.length} route(s) failed`);
    logFailures(log, failedRoutes);
    if (options.endpoint && snapshots.length > 0) {
        // A pinned snapshot must be one OSM data version — fail loudly otherwise
        const problem = checkOsmBaseConsistency(snapshots, options.maxOsmBaseSpreadMin ?? 120);
        if (problem) {
            log(`[batch] PREFETCH INCONSISTENT: ${problem}`);
            failedRoutes.push({ route: '(snapshot)', reason: problem });
        } else {
            const times = snapshots.map(s => s.timestampOsmBase!).sort();
            log(`[batch] osm base consistent: ${times[0]} … ${times.at(-1)}`);
        }
    }
    return { rows: [], computed: 0, skipped: 0, failedRoutes, failedRuns: [], prefetched };
}

type CoverableFile = {
    pullRadius: number,
    /** Reference set: the route's Grid-SA candidates (about every 100 m) */
    referencePoints: number,
    poiIds: string[],
    coverable: boolean[],
    coverableDemand: number,
    computedAt: string,
}

/**
 * The route's coverage denominator for a demand mode: POIs within pullRadius
 * walking of ≥ 1 Grid-SA candidate. Computed once and frozen in
 * <root>/frozen/<route>/coverable_<mode>.json; recomputed only if the POIs or
 * pullRadius changed.
 */
async function frozenCoverable(
    root: string,
    route: BatchRoute,
    demandMode: string,
    pois: POI[],
    config: BatchConfig,
    common: Omit<Parameters<typeof evaluateStopSet>[0], 'stops'>,
    log: (s: string) => void,
): Promise<CoverableFile> {
    const path = join(root, 'frozen', route.name, `coverable_${demandMode}.json`);
    const poiIds = pois.map(p => p.id);
    if (existsSync(path)) {
        const frozen = readJson<CoverableFile>(path);
        if (frozen.pullRadius === config.pullRadius && frozen.poiIds.length === poiIds.length && frozen.poiIds.every((id, j) => id === poiIds[j])) {
            return frozen;
        }
        log(`[batch] ${route.name}: POIs or pullRadius changed — recomputing the coverable demand`);
    }
    const reference = gridSaCandidates(route.shape);
    const evaluation = await evaluateStopSet({ ...common, stops: reference.map(c => c.point) });
    const coverable = evaluation.covered;
    const frozen: CoverableFile = {
        pullRadius: config.pullRadius,
        referencePoints: reference.length,
        poiIds,
        coverable,
        coverableDemand: pois.reduce((sum, poi, j) => sum + (coverable[j] ? poi.weight : 0), 0),
        computedAt: new Date().toISOString(),
    };
    writeJson(path, frozen);
    log(`[batch] ${route.name}: coverable demand ${frozen.coverableDemand} (${coverable.filter(Boolean).length}/${pois.length} POIs within ${config.pullRadius} m of ${reference.length} reference points)`);
    return frozen;
}

async function buildContext(
    root: string,
    route: BatchRoute,
    imported: ImportedRoute,
    demandMode: string,
    pois: POI[],
    config: BatchConfig,
    log: (s: string) => void,
): Promise<RouteContext> {
    const allCategories = [...new Set(pois.map(p => p.categoryLabel))];
    const common = { pois, pullRadius: config.pullRadius, priorityCategories: allCategories, allCategories, strictNetwork: true };
    const reference = await frozenCoverable(root, route, demandMode, pois, config, common, log);

    // Real stop visits → chainage (DP projection), grouped by stop_id
    const projection = projectStopsOnShape(route.shape, route.visits.map(v => v.point), { stopIds: route.visits.map(v => v.stopId) });
    const realEval = await evaluateStopSet({ ...common, stops: imported.realStops });
    const realStops: RealStop[] = imported.realStopIds.map((id, k) => ({
        stopId: id,
        chainages: route.visits.flatMap((v, i) => (v.stopId === id ? [projection.stops[i].chainage] : [])),
        poisWithinReach: realEval.poisWithinReach[k],
    }));

    return {
        route, imported, pois, allCategories,
        coverable: reference.coverable,
        coverableDemand: reference.coverableDemand,
        realStops,
        realPoints: imported.realStops,
        visitChainages: projection.stops.map(p => p.chainage),
    };
}

/** The evaluation without its per-POI and per-stop arrays */
function evaluationSummary(e: StopSetEvaluation): RunFile['evaluation'] {
    return {
        score: e.score, stopCount: e.stopCount, locationCount: e.locationCount, coverage: e.coverage,
        coverageByCategory: e.coverageByCategory, poisWithinReach: e.poisWithinReach,
        fallbackCellCount: e.fallbackCellCount, skippedCellCount: e.skippedCellCount,
    };
}

// ---------------------------------------------------------------------------
// Runs
// ---------------------------------------------------------------------------

type RunSpec = { demandMode: string, beta: number, method: BatchMethod, seed: number | null };

/** Checks a row must pass before it is written (message if it fails) */
export function sanityCheck(row: CsvRow): string | null {
    const skipped = Number(row.skippedCellCount);
    const total = Number(row.total_cells);
    const coverage = Number(row.coverage_pct);
    if (!(skipped <= total)) return `skippedCellCount ${skipped} > total_cells ${total}`;
    if (!(coverage >= 0 && coverage <= 100)) return `coverage_pct ${coverage} outside 0..100`;
    return null;
}

async function executeRun(
    spec: RunSpec,
    ctx: RouteContext,
    config: BatchConfig,
    gravitySaOptimalP: (seed: number) => number | null,
    placeRandom: BatchOptions['placeRandom'],
    log: (line: string) => void,
): Promise<RunFile | null> {
    const startedAt = performance.now();
    const { route, imported } = ctx;
    const base = {
        city: imported.city, route_id: imported.routeId, direction_id: imported.directionId,
        demandMode: spec.demandMode, beta: spec.beta, method: spec.method, seed: spec.seed,
        n_real_stops: ctx.realStops.length,
    };
    // Grid/peak diagnostics belong to the planner methods only
    const noPlannerDiagnostics = { optimalP: null, coverageTargetReached: null, candidateCount: null, gravityPeakCount: null, fillCount: null };

    let stops: { point: Point, chainage: number }[];
    let exportData: ComparisonExport | undefined;
    let extra: Partial<CsvRow>;

    if (spec.method === 'real') {
        stops = ctx.realPoints.map((point, k) => ({ point, chainage: Math.min(...ctx.realStops[k].chainages) }));
        extra = { ...noPlannerDiagnostics, method_used: 'real', achievedMinSpacing: smallestGap(ctx.visitChainages) };
    } else if (spec.method === 'random') {
        const p = gravitySaOptimalP(spec.seed!);
        if (p === null) return null;
        const grid = gridSaCandidates(route.shape);
        stops = placeRandom
            ? placeRandom({ grid, p, seed: spec.seed!, ctx })
            : randomFeasibleStops(grid, p, spec.seed!).map(i => grid[i]);
        extra = {
            ...noPlannerDiagnostics, method_used: 'random', optimalP: stops.length,
            achievedMinSpacing: smallestGap(stops.map(s => s.chainage)),
        };
    } else {
        const run = await runStationPlan({
            route: importedPlanRoute(imported), pois: ctx.pois, method: spec.method,
            priorityCategories: ctx.allCategories, allCategories: ctx.allCategories,
            seed: spec.seed!, customStationCount: null,
            pullRadius: config.pullRadius, beta: spec.beta, strictNetwork: true,
            coverable: ctx.coverable, // same denominator as coverage_pct
        });
        exportData = buildComparisonExport(run, spec.method);
        const d = run.plan.diagnostics;
        stops = run.plan.stations.map(s => ({ point: s.position, chainage: s.chainage! }));
        extra = {
            method_used: d.methodUsed, optimalP: run.count?.optimalP ?? null,
            achievedMinSpacing: d.achievedMinSpacing, candidateCount: d.candidateCount,
            gravityPeakCount: d.gravityPeakCount ?? null, fillCount: d.fillCount ?? null,
        };
    }

    // Every method: evaluated on its own stop coordinates (stops as matrix sources)
    const evaluation = await evaluateStopSet({
        pois: ctx.pois, pullRadius: config.pullRadius, beta: spec.beta,
        priorityCategories: ctx.allCategories, allCategories: ctx.allCategories,
        strictNetwork: true, coverable: ctx.coverable, stops: stops.map(s => s.point),
    });
    const coveragePct = evaluation.coverage * 100;
    const isPlanner = spec.method === 'grid-sa' || spec.method === 'gravity-sa';
    // Real stops are the reference itself: no plausibility against themselves
    const plaus: Plausibility = spec.method === 'real'
        ? { precision200: null, recall200: null, recallPOI200: null }
        : plausibility(stops, ctx.realStops);
    const row: CsvRow = {
        ...base,
        method_used: null, optimalP: null, achievedMinSpacing: null,
        candidateCount: null, gravityPeakCount: null, fillCount: null,
        ...extra,
        // The placed stops reached the target, on the same denominator as coverage_pct
        coverageTargetReached: isPlanner ? coveragePct >= COVERAGE_TARGET * 100 : null,
        location_count: countStopLocations(stops.map(s => s.point)),
        Z: evaluation.score,
        coverage_pct: coveragePct,
        precision200: plaus.precision200,
        recall200: plaus.recall200,
        recallPOI200: plaus.recallPOI200,
        // Cells of this row's own evaluation matrix (stops × POIs)
        fallbackCellCount: evaluation.fallbackCellCount,
        skippedCellCount: evaluation.skippedCellCount,
        total_cells: stops.length * ctx.pois.length,
        coverable_demand: ctx.coverableDemand,
        runtime_ms: Math.round(performance.now() - startedAt),
    };
    if (spec.method === 'random' || spec.method === 'real') {
        log(referenceDiagnostics(spec, stops.map(s => s.chainage), routeLength(route.shape), evaluation, ctx.pois.length, config.pullRadius));
    }

    const problem = sanityCheck(row);
    if (problem) throw new SanityError(problem);
    return {
        row,
        ...(exportData ? { export: exportData } : {}),
        stops: stops.map(s => latLon(s.point)),
        real_stops: ctx.realPoints.map(latLon),
        real_stop_ids: ctx.imported.realStopIds,
        real_visit_chainages: ctx.visitChainages,
        evaluation: evaluationSummary(evaluation),
        plausibility: plaus,
    };
}

// ---------------------------------------------------------------------------
// Batch
// ---------------------------------------------------------------------------

function gitInfo(cwd: string): { commit: string | null, dirty: boolean | null } {
    try {
        const commit = execSync('git rev-parse HEAD', { cwd, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
        const dirty = execSync('git status --porcelain', { cwd, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() !== '';
        return { commit, dirty };
    } catch {
        return { commit: null, dirty: null };
    }
}

class SanityError extends Error {}

/**
 * Diagnostic line for the random and real references: where the stops sit
 * along the route, and how many POIs each stop has within the matrix cutoff
 * (straight line, the pairs requested from OSRM) and within pullRadius walking.
 */
export function referenceDiagnostics(
    spec: { method: string, seed: number | null },
    chainages: number[],
    length: number,
    evaluation: Pick<StopSetEvaluation, 'poisWithinReach' | 'skippedCellCount'>,
    poiCount: number,
    pullRadius: number,
): string {
    const n = chainages.length;
    const km = (m: number) => (m / 1000).toFixed(2);
    const mean = n > 0 ? chainages.reduce((a, b) => a + b, 0) / n : 0;
    const cutoff = Math.max(pullRadius, MATRIX_CUTOFF_FLOOR);
    const withinCutoff = n > 0 ? (n * poiCount - evaluation.skippedCellCount) / n : 0;
    const withinWalk = n > 0 ? evaluation.poisWithinReach.reduce((a, b) => a + b, 0) / n : 0;
    return `[batch] ${spec.method}${spec.seed === null ? '' : ` s${spec.seed}`} diag: ${n} stops, chainage ` +
        `min ${km(Math.min(...chainages))} / max ${km(Math.max(...chainages))} / mean ${km(mean)} km of ${km(length)} km ` +
        `(mean/length ${(mean / length).toFixed(3)}); POIs per stop: ${withinCutoff.toFixed(1)} within ${cutoff} m cutoff, ` +
        `${withinWalk.toFixed(1)} within ${pullRadius} m walking`;
}

/** results.csv from every run file on disk (includes earlier, resumed runs) */
export function rebuildResultsCsv(root: string): CsvRow[] {
    const runsDir = join(root, 'results', 'runs');
    const rows: CsvRow[] = [];
    if (existsSync(runsDir)) {
        for (const routeName of readdirSync(runsDir).sort()) {
            const dir = join(runsDir, routeName);
            for (const f of readdirSync(dir).filter(x => x.endsWith('.json')).sort()) {
                rows.push(readRunFile<RunFile>(join(dir, f)).row);
            }
        }
    }
    // Methods in METHODS order, then the random and real references
    const rank = (m: unknown) => methodRank(String(m), ['random', 'real']);
    rows.sort((a, b) =>
        String(a.route_id).localeCompare(String(b.route_id)) ||
        String(a.demandMode).localeCompare(String(b.demandMode)) ||
        Number(a.beta) - Number(b.beta) ||
        rank(a.method) - rank(b.method) ||
        Number(a.seed ?? 0) - Number(b.seed ?? 0));
    mkdirSync(join(root, 'results'), { recursive: true });
    writeFileSync(join(root, 'results', 'results.csv'), toCsv(rows));
    return rows;
}

export async function runBatch(options: BatchOptions): Promise<BatchSummary> {
    const log = options.log ?? (line => console.log(line));
    const { root } = options;
    const config = readJson<BatchConfig>(join(root, 'config.json'));
    const seeds = options.seeds ?? config.seeds;
    const methods = options.methods ?? config.methods;
    const demandModes = config.demandModes.filter(mode => {
        if (SUPPORTED_DEMAND_MODES.includes(mode)) return true;
        log(`[batch] demand mode '${mode}' is not implemented — skipped`);
        return false;
    });

    const routesDir = join(root, 'routes');
    let zips = listRouteZips(routesDir)
        .filter(f => !options.route || routeNameOf(f) === options.route || f === options.route);
    if (zips.length === 0) log(`[batch] no route zips in ${routesDir}${options.route ? ` matching ${options.route}` : ''}`);
    if (options.excludeCopies) {
        const copies = zips.filter(isCopyRoute);
        if (copies.length > 0) log(`[batch] excluded copy routes: ${copies.join(', ')}`);
        zips = zips.filter(z => !isCopyRoute(z));
    }
    if (options.prefetch) {
        return prefetchAll(root, zips, demandModes, config, log, {
            frozenDir: options.frozenDir, endpoint: options.overpassEndpoint, maxOsmBaseSpreadMin: options.maxOsmBaseSpreadMin,
        });
    }

    const runsDir = join(root, 'results', 'runs');
    let computed = 0;
    let skipped = 0;
    const failedRoutes: BatchSummary['failedRoutes'] = [];
    const failedRuns: BatchSummary['failedRuns'] = [];
    const poiSnapshots: Record<string, Record<string, { snapshotDate: string, endpoint: string | null, timestampOsmBase: string | null }>> = {};

    for (const [r, zip] of zips.entries()) {
        const name = routeNameOf(zip);
        const tag = `[batch] route ${r + 1}/${zips.length} ${name}`;
        try {
            const route = loadRouteFromGtfsZip(readFileSync(join(routesDir, zip)), name);
            const imported = toImportedRoute(route, config.cities?.[name] ?? route.agencyName);
            const routeDir = join(runsDir, name);

            for (const demandMode of demandModes) {
                // Every run of this route × mode, in dependency order (Gravity-SA before random)
                const specs: RunSpec[] = [];
                for (const beta of config.betas) {
                    specs.push({ demandMode, beta, method: 'real', seed: null });
                    for (const method of methods) for (const seed of seeds) specs.push({ demandMode, beta, method, seed });
                    for (const seed of seeds) specs.push({ demandMode, beta, method: 'random', seed });
                }
                const pathOf = (s: RunSpec) => join(routeDir, runFileName(s.demandMode, s.beta, s.method, s.seed));
                // Resume: skip runs already written; --only-failed also redoes runs whose row is invalid
                const pending = specs.filter(s => (options.onlyFailed ? !isValidRunFile(pathOf(s)) : resolveRunFile(pathOf(s)) === null));
                skipped += specs.length - pending.length;
                if (pending.length === 0) {
                    log(`${tag} | ${demandMode} | all ${specs.length} runs done — skipped`);
                    continue;
                }
                if (options.onlyFailed) log(`${tag} | ${demandMode} | ${pending.length}/${specs.length} run(s) missing or invalid — rerunning them`);

                const frozen = await frozenPois(root, route, demandMode, config.poiAreaBufferM, log);
                (poiSnapshots[name] ??= {})[demandMode] = {
                    snapshotDate: frozen.snapshotDate,
                    endpoint: frozen.overpass?.endpoint ?? null,
                    timestampOsmBase: frozen.overpass?.timestampOsmBase ?? null,
                };
                const ctx = await buildContext(root, route, imported, demandMode, frozen.pois, config, log);

                const gravitySaP = (beta: number) => (seed: number): number | null => {
                    const path = resolveRunFile(pathOf({ demandMode, beta, method: 'gravity-sa', seed }));
                    return path ? (readRunFile<RunFile>(path).row.optimalP as number | null) : null;
                };

                for (const spec of pending) {
                    const seedLabel = spec.seed === null ? '' : ` | seed ${seeds.indexOf(spec.seed) + 1}/${seeds.length}`;
                    const betaLabel = config.betas.length > 1 ? ` | β ${spec.beta}` : '';
                    log(`${tag} | ${demandMode}${betaLabel} | ${spec.method}${seedLabel}`);
                    let result: RunFile | null;
                    try {
                        result = await executeRun(spec, ctx, config, gravitySaP(spec.beta), options.placeRandom, log);
                    } catch (err) {
                        if (!(err instanceof SanityError)) throw err;
                        const run = runFileName(spec.demandMode, spec.beta, spec.method, spec.seed);
                        failedRuns.push({ route: name, run, reason: err.message });
                        log(`${tag} | ${run} FAILED sanity check: ${err.message}`);
                        continue;
                    }
                    if (!result) {
                        log(`${tag} | ${spec.method} seed ${spec.seed}: no Gravity-SA run for this seed — random reference skipped`);
                        continue;
                    }
                    writeJson(pathOf(spec), result);
                    computed++;
                }
            }
        } catch (err) {
            const reason = err instanceof Error ? err.message : String(err);
            failedRoutes.push({ route: name, reason });
            log(`${tag} FAILED: ${reason}`);
        }
    }

    const rows = rebuildResultsCsv(root);

    writeJson(join(root, 'results', 'manifest.json'), {
        runDate: new Date().toISOString(),
        git: gitInfo(root),
        osrmBaseUrl: osrmApi.baseUrl,
        config,
        filters: { route: options.route ?? null, seeds: options.seeds ?? null, methods: options.methods ?? null, onlyFailed: !!options.onlyFailed },
        poiSnapshots,
        constants: {
            COVERAGE_TARGET, MIN_STOP_SPACING_M, pullRadius: config.pullRadius, seedStreams: SEED_STREAM_VERSION,
            alpha: SIC_ALPHA, betas: config.betas, D0: SIC_D0,
        },
        computed, skipped, failedRoutes, failedRuns,
    });
    log(
        `[batch] done: ${computed} run(s) computed, ${skipped} skipped, ${failedRoutes.length} route(s) failed, ` +
        `${failedRuns.length} run(s) failed sanity checks — ${rows.length} rows in results.csv`,
    );
    logFailures(log, failedRoutes);
    return { rows, computed, skipped, failedRoutes, failedRuns };
}
