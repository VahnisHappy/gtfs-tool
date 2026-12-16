/**
 * Positional-accuracy experiment: metric helpers, s_min relaxation, and a dry
 * run on a synthetic one-trip route (frozen POIs on disk, OSRM mocked).
 */

import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crc32 } from 'node:zlib';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { haversine } from '../../factory';
import { clearWalkingDistanceCache, setMatrixStore } from '../../services/walkingDistanceMatrix';
import { packFeasibleStops } from '../../services/stationPlannerCore';
import {
    BETA_CSV_COLUMNS,
    POSITIONAL_CSV_COLUMNS,
    runId,
    candidateSpacing,
    gapsBelow,
    loadPositionalConfig,
    nearestDistances,
    nearestMetrics,
    positionalErrors,
    quantile,
    quantizationFloor,
    realGapStats,
    relaxedSpacing,
    runPositional,
    sharedSpacing,
    smallestAllowedGap,
    stopGaps,
    uniformChainages,
} from '../positional';
import type { PositionalRow } from '../positional';
import { main, parsePositionalArgs } from '../cli';
import { listRouteZips, routeCityOf, routeNameOf } from '../batchRunner';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

describe('metric helpers', () => {
    it('uniform chainages: N evenly spaced, both ends included', () => {
        expect(uniformChainages(100, 1000, 4)).toEqual([100, 400, 700, 1000]);
        expect(uniformChainages(0, 10, 1)).toEqual([5]);
    });

    it('quantile (type 7), errors paired by index after sorting both sides', () => {
        expect(quantile([0, 10, 20, 30, 40], 0.5)).toBe(20);
        expect(quantile([0, 10, 20, 30, 40], 0.9)).toBeCloseTo(36, 10);
        const e = positionalErrors([300, 0, 110], [0, 250, 100]); // sorted: [0,110,300] vs [0,100,250]
        expect(e.errors).toEqual([0, 10, 50]);
        expect(e.mean).toBeCloseTo(20, 10);
        expect(e.median).toBe(10);
        expect(e.pctWithin100).toBe(100);
        expect(positionalErrors([0, 500], [0, 250]).pctWithin200).toBe(50);
        expect(() => positionalErrors([1], [1, 2])).toThrow(/equal counts/);
    });

    it('nearest-neighbour metrics do not cascade when one stop is missing', () => {
        // Model misses the real stop at 250: index pairing shifts every later pair by ~250 m
        const real = [0, 250, 500, 750, 1000];
        const model = [0, 500, 750, 1000, 1250];
        expect(positionalErrors(model, real).mean).toBe(200);
        expect(nearestDistances(real, model)).toEqual([0, 250, 0, 0, 0]);
        const nn = nearestMetrics(model, real);
        expect(nn.realToModelMean).toBe(50);
        expect(nn.realToModelMedian).toBe(0);
        expect(nn.modelToRealMean).toBe(50); // the extra 1250 is 250 m from 1000
        expect(nn.pctRealWithin100).toBe(80);
    });

    it('model gaps and the shared s_min (the smaller feasible value for both methods)', () => {
        expect(stopGaps([0, 300, 450, 1000])).toEqual({ min: 150, mean: 1000 / 3 });
        expect(stopGaps([5])).toEqual({ min: null, mean: null });
        expect(sharedSpacing({ 'grid-sa': { sMin: 250, relaxed: false }, 'gravity-sa': { sMin: 168.8, relaxed: true } }, 250))
            .toEqual({ sMin: 168.8, relaxed: true });
        expect(sharedSpacing({ 'grid-sa': { sMin: 150, relaxed: false }, 'gravity-sa': { sMin: 150, relaxed: false } }, 150))
            .toEqual({ sMin: 150, relaxed: false });
        expect(() => sharedSpacing({ 'grid-sa': null, 'gravity-sa': { sMin: 1, relaxed: true } }, 100)).toThrow(/do not fit/);
    });

    it('binding spacing: the smallest candidate gap ≥ s_min (even grid: ⌈s/step⌉·step)', () => {
        const grid = Array.from({ length: 50 }, (_, i) => i * 81.4);
        expect(smallestAllowedGap(grid, 100)).toBeCloseTo(162.8, 6);
        expect(smallestAllowedGap(grid, 162.8)).toBeCloseTo(162.8, 6);
        expect(smallestAllowedGap(grid, 200)).toBeCloseTo(244.2, 6);
        expect(smallestAllowedGap([0, 56, 180], 100)).toBe(124);
        expect(smallestAllowedGap([0, 50], 100)).toBeNull();
    });

    it('real gap covariates: mean, CV (sample SD / mean), min', () => {
        const g = realGapStats([0, 100, 300, 600]); // gaps 100, 200, 300
        expect(g.mean).toBe(200);
        expect(g.cv).toBeCloseTo(100 / 200, 10);
        expect(g.min).toBe(100);
        expect(g.max).toBe(300);
        expect(realGapStats([5])).toEqual({ mean: null, cv: null, min: null, max: null });
    });

    it('routes in city folders: listing and names', () => {
        const dir = mkdtempSync(join(tmpdir(), 'routes-'));
        try {
            mkdirSync(join(dir, 'out_japan'));
            mkdirSync(join(dir, 'out_chicago'));
            writeFileSync(join(dir, 'out_japan', 'long_橋63.zip'), '');
            writeFileSync(join(dir, 'out_japan', 'long_橋63.geojson'), '');
            writeFileSync(join(dir, 'out_chicago', 'short_49B.zip'), '');
            writeFileSync(join(dir, 'flat.zip'), '');
            expect(listRouteZips(dir)).toEqual(['flat.zip', 'out_chicago/short_49B.zip', 'out_japan/long_橋63.zip']);
            expect(routeNameOf('out_japan/long_橋63.zip')).toBe('japan-long_橋63');
            expect(routeCityOf('out_chicago/short_49B.zip')).toBe('chicago');
            expect(routeNameOf('flat.zip')).toBe('flat');
            expect(routeCityOf('flat.zip')).toBeNull();
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });

    it('real gaps below s_min', () => {
        expect(gapsBelow([0, 90, 300, 340, 1000], 100)).toBe(2); // 90 and 40
        expect(gapsBelow([1000, 0, 90], 50)).toBe(0); // sorted first
    });

    it('quantization floor and candidate spacing', () => {
        expect(quantizationFloor([0, 55, 210], [0, 100, 200])).toBeCloseTo((0 + 45 + 10) / 3, 10);
        expect(candidateSpacing([0, 100, 150, 400])).toEqual({ mean: 400 / 3, maxGap: 250 });
    });

    it('s_min relaxation: requested if it fits; else the largest that fits; never fewer stops', () => {
        const chainage = Array.from({ length: 31 }, (_, i) => i * 100); // 0..3000, every 100 m
        const fixed = [0, 30];
        expect(relaxedSpacing(chainage, fixed, 9, 300)).toEqual({ sMin: 300, relaxed: false });
        const r = relaxedSpacing(chainage, fixed, 20, 300)!;
        expect(r.relaxed).toBe(true);
        expect(r.sMin).toBeLessThan(300);
        expect(packFeasibleStops(chainage, fixed, r.sMin).length).toBeGreaterThanOrEqual(20);
        expect(packFeasibleStops(chainage, fixed, r.sMin + 0.02).length).toBeLessThan(20);
        expect(relaxedSpacing(chainage, fixed, 40, 300)).toBeNull(); // more stops than candidates
    });
});

// ---------------------------------------------------------------------------
// Dry run
// ---------------------------------------------------------------------------

function writeZip(files: Record<string, string>): Buffer {
    const locals: Buffer[] = [];
    const centrals: Buffer[] = [];
    let offset = 0;
    for (const [name, text] of Object.entries(files)) {
        const data = Buffer.from(text, 'utf8');
        const nameBuf = Buffer.from(name, 'utf8');
        const crc = crc32(data);
        const local = Buffer.alloc(30);
        local.writeUInt32LE(0x04034b50, 0);
        local.writeUInt16LE(20, 4);
        local.writeUInt32LE(crc, 14);
        local.writeUInt32LE(data.length, 18);
        local.writeUInt32LE(data.length, 22);
        local.writeUInt16LE(nameBuf.length, 26);
        const central = Buffer.alloc(46);
        central.writeUInt32LE(0x02014b50, 0);
        central.writeUInt16LE(20, 4);
        central.writeUInt16LE(20, 6);
        central.writeUInt32LE(crc, 16);
        central.writeUInt32LE(data.length, 20);
        central.writeUInt32LE(data.length, 24);
        central.writeUInt16LE(nameBuf.length, 28);
        central.writeUInt32LE(offset, 42);
        locals.push(local, nameBuf, data);
        centrals.push(central, nameBuf);
        offset += local.length + nameBuf.length + data.length;
    }
    const cd = Buffer.concat(centrals);
    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0);
    eocd.writeUInt16LE(Object.keys(files).length, 8);
    eocd.writeUInt16LE(Object.keys(files).length, 10);
    eocd.writeUInt32LE(cd.length, 12);
    eocd.writeUInt32LE(offset, 16);
    return Buffer.concat([...locals, cd, eocd]);
}

const ORIGIN = { lat: 60.17, lng: 24.94 };
const KY = 111_320;
const KX = 111_320 * Math.cos((ORIGIN.lat * Math.PI) / 180);
const at = (x: number, y: number) => ({ lat: ORIGIN.lat + y / KY, lng: ORIGIN.lng + x / KX });

/** 3 km straight route, 12 stop visits (S3 twice is not possible on a straight line, so ids are unique) */
function straightGtfs(): Record<string, string> {
    const shape = Array.from({ length: 31 }, (_, i) => at(i * 100, 0));
    const visits = Array.from({ length: 12 }, (_, i) => ({ id: `S${i}`, p: at(40 + i * 265, 6) }));
    return {
        'agency.txt': 'agency_id,agency_name,agency_url,agency_timezone\nA,Testville,https://x,Europe/Helsinki\n',
        'routes.txt': 'route_id,agency_id,route_short_name,route_type\nR1,A,1,3\n',
        'trips.txt': 'route_id,service_id,trip_id,direction_id,shape_id\nR1,WK,T1,0,SH1\n',
        'shapes.txt': 'shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence\n' + shape.map((p, i) => `SH1,${p.lat},${p.lng},${i + 1}`).join('\n') + '\n',
        'stops.txt': 'stop_id,stop_name,stop_lat,stop_lon\n' + visits.map(v => `${v.id},${v.id},${v.p.lat},${v.p.lng}`).join('\n') + '\n',
        'stop_times.txt': 'trip_id,arrival_time,departure_time,stop_id,stop_sequence\n' + visits.map((v, i) => `T1,08:00:00,08:00:00,${v.id},${i + 1}`).join('\n') + '\n',
    };
}

const pois = Array.from({ length: 30 }, (_, j) => {
    const p = at(100 * j, ((j * 37) % 300) - 150);
    return { id: String(j), name: '', categoryLabel: j % 3 ? 'sustenance' : 'education', coordinates: [p.lng, p.lat], weight: 1 };
});

function mockOsrm() {
    return vi.fn(async (input: string | URL | Request) => {
        const url = new URL(String(input));
        if (!url.pathname.includes('/table/v1/foot/')) return new Response('unexpected', { status: 500 });
        const coords = decodeURIComponent(url.pathname.split('/table/v1/foot/')[1]).split(';').map(c => {
            const [lng, lat] = c.split(',').map(Number);
            return { lat, lng };
        });
        const src = url.searchParams.get('sources')!.split(';').map(Number);
        const dst = url.searchParams.get('destinations')!.split(';').map(Number);
        return new Response(JSON.stringify({
            code: 'Ok',
            distances: src.map(s => dst.map(d => haversine(coords[s], coords[d]) * 1.2)),
            sources: src.map(() => ({ distance: 0 })),
            destinations: dst.map(() => ({ distance: 0 })),
        }));
    });
}

function makeRoot(): string {
    const root = mkdtempSync(join(tmpdir(), 'positional-'));
    mkdirSync(join(root, 'routes'), { recursive: true });
    writeFileSync(join(root, 'routes', 'test-1.zip'), writeZip(straightGtfs()));
    writeFileSync(join(root, 'routes', 'test-1 copy.zip'), writeZip(straightGtfs()));
    mkdirSync(join(root, 'frozen_v2', 'test-1'), { recursive: true });
    writeFileSync(join(root, 'frozen_v2', 'test-1', 'pois_poi.json'), JSON.stringify({
        snapshotDate: '2026-10-28T00:00:00Z', pois, overpass: { endpoint: 'https://o.test', timestampOsmBase: '2026-10-27T16:58:19Z' },
    }));
    writeFileSync(join(root, 'config_positional.json'), JSON.stringify({ seeds: [1, 2], sMins: [100, 400], gravityRadiusM: 700 }));
    return root;
}

const roots: string[] = [];
let fetchMock: ReturnType<typeof mockOsrm>;

beforeEach(async () => {
    fetchMock = mockOsrm();
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    setMatrixStore(null);
    await clearWalkingDistanceCache();
});

afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

afterAll(() => {
    for (const r of roots) rmSync(r, { recursive: true, force: true });
});

const withoutRuntime = (rows: PositionalRow[]) => rows.map(r => ({ ...r, runtime_ms: null }));

describe('positional dry run', () => {
    it('one row per run; relaxation, pinned terminals, copy exclusion, resume', async () => {
        const root = makeRoot();
        roots.push(root);
        const lines: string[] = [];
        const summary = await runPositional({ root, log: l => lines.push(l) });

        // uniform and real once + 2 methods × 2 s_min × 2 seeds
        expect(summary.failedRoutes).toEqual([]);
        expect(summary.computed).toBe(10);
        expect(summary.excluded).toEqual(['test-1 copy.zip']);
        expect(lines).toContain('[positional] excluded copy routes: test-1 copy.zip');

        const csv = readFileSync(join(root, 'results_positional', 'results.csv'), 'utf8').trim().split('\n');
        expect(csv[0]).toBe(POSITIONAL_CSV_COLUMNS.join(','));
        expect(csv).toHaveLength(11);

        const rows = summary.rows;
        const uniform = rows.filter(r => r.method === 'uniform');
        expect(uniform).toHaveLength(1);
        expect(uniform[0]).toMatchObject({
            seed: null, s_min_requested: null, s_min_effective: null, n_candidates: null, quantization_floor_m: null, n_real_gaps_below_smin: null,
        });
        // Real visits are 265 m apart: no gap is below 100 m
        rows.filter(r => r.s_min_requested === 100).forEach(r => expect(r.n_real_gaps_below_smin).toBe(0));
        // Grid-SA and Gravity-SA face the same s_min at the same requested value
        for (const req of [100, 400]) {
            const effs = new Set(rows.filter(r => r.s_min_requested === req).map(r => r.s_min_effective));
            expect(effs.size).toBe(1);
        }
        // Every stop set re-scored by the same evaluator: equal to what each method optimized or scored
        rows.forEach(r => expect(Number(r.z_eval)).toBeCloseTo(Number(r.objective_value), 9));
        const real = rows.filter(r => r.method === 'real');
        expect(real).toHaveLength(1);
        expect(real[0]).toMatchObject({ seed: null, s_min_requested: null, mean_err_m: 0, pct_within_100m: 100 });
        rows.forEach(r => {
            if (r.method === 'uniform' || r.method === 'real') return;
            expect(Number(r.model_min_gap_m)).toBeGreaterThanOrEqual(Number(r.smin_binding_m) - 1e-6);
            expect(Number(r.smin_binding_m)).toBeGreaterThanOrEqual(Number(r.s_min_effective) - 1e-6);
            expect(Number(r.s_min_effective)).toBe(Math.min(Number(r.s_min_feasible_grid_sa), Number(r.s_min_feasible_gravity_sa), Number(r.s_min_requested)));
            expect(Number(r.nn_real_to_model_mean_m)).toBeLessThanOrEqual(Number(r.mean_err_m) + 1e-9);
        });
        for (const r of rows) {
            expect(r).toMatchObject({ n_real_visits: 12, n_real_unique_ids: 12, count_mode: 'match-real', pin_terminals: true, demand: 'poi' });
            expect(Number(r.real_gap_mean_m)).toBeCloseTo(265, 0); // visits 265 m apart
            expect(Number(r.real_gap_cv)).toBeLessThan(0.01);
            expect(r).not.toHaveProperty('model_mean_gap_m');
            expect(Number(r.osrm_fallback_pct)).toBe(0);
            expect(r.has_gap_over_2km).toBe(false); // max gap 265 m
            // The gravity radius is recorded on the rows it affects only
            expect(r.gravity_radius_m).toBe(r.method === 'gravity-sa' ? 700 : null);
        }
        // 12 stops on 3 km: 100 m fits, 400 m doesn't → relaxed below 400, still 12 stops
        const fit = rows.filter(r => r.s_min_requested === 100);
        const tight = rows.filter(r => r.s_min_requested === 400);
        fit.forEach(r => expect(r).toMatchObject({ s_min_effective: 100, smin_relaxed: false }));
        tight.forEach(r => {
            expect(r.smin_relaxed).toBe(true);
            expect(Number(r.s_min_effective)).toBeLessThan(400);
            expect(Number(r.s_min_effective)).toBeGreaterThan(100);
        });
        rows.filter(r => r.method === 'grid-sa' || r.method === 'gravity-sa').forEach(r => {
            expect(Number(r.n_candidates)).toBeGreaterThan(12);
            expect(Number(r.quantization_floor_m)).toBeGreaterThanOrEqual(0);
            expect(Number(r.max_candidate_gap_m)).toBeGreaterThanOrEqual(Number(r.mean_candidate_spacing_m));
        });

        // Run JSON: terminals pinned at the real first/last visit; N model stops; spacing respected
        const runFiles = readdirSync(join(root, 'results_positional', 'runs'));
        expect(runFiles).toContain('test-1__uniform.json');
        const run = JSON.parse(readFileSync(join(root, 'results_positional', 'runs', 'test-1__gravity-sa__smin400__s1.json'), 'utf8'));
        expect(run.model.chainages).toHaveLength(12);
        expect(run.model.chainages[0]).toBeCloseTo(run.real.chainages[0], 6);
        expect(run.model.chainages[11]).toBeCloseTo(run.real.chainages[11], 6);
        expect(run.errors_m[0]).toBeCloseTo(0, 6);
        const sEff = run.row.s_min_effective as number;
        run.model.chainages.slice(1).forEach((c: number, i: number) => expect(c - run.model.chainages[i]).toBeGreaterThanOrEqual(sEff - 1e-6));
        expect(run.config).toMatchObject({ method: 'gravity-sa', s_min_requested: 400, seed: 1, frozenDir: 'frozen_v2', gravityRadiusM: 700 });

        const meta = JSON.parse(readFileSync(join(root, 'results_positional', 'run_meta.json'), 'utf8'));
        expect(meta).toMatchObject({ excludedCopyRoutes: ['test-1 copy.zip'], timestampOsmBase: { 'test-1': '2026-10-27T16:58:19Z' }, gravityRadius_m: 700 });
        expect(meta.candidateCountRule).toMatch(/gravityRadius_m = 700 m/);
        expect(meta.objective).toMatchObject({ alpha: 1, beta: 2, D0: 100 });
        // Matrix provenance: the route's matrices were fetched (no cache in this test), with their request counts
        const blocks = meta.matrixBlocks.routes['test-1'];
        expect(blocks.fetched.length).toBeGreaterThan(0);
        expect(blocks.osrmRequests).toBe(blocks.fetched.reduce((s: number, f: { requests: number }) => s + f.requests, 0));
        expect(blocks.osrmRequests).toBeGreaterThan(0);

        // Resume: nothing recomputed, and the first invocation's matrix entries are kept
        const second = await runPositional({ root, log: () => {} });
        expect(second).toMatchObject({ computed: 0, skipped: 10 });
        const meta2 = JSON.parse(readFileSync(join(root, 'results_positional', 'run_meta.json'), 'utf8'));
        expect(meta2.matrixBlocks.routes['test-1']).toEqual(blocks);
    });

    it('a route is all-or-nothing; --rerun-csv writes only this invocation\'s rows and leaves results.csv alone', async () => {
        // Warm the matrix cache with uniform's own matrix, so that in the failing run
        // uniform succeeds (cache hit) before the SA candidate matrix meets a dead server
        const warm = makeRoot();
        const root = makeRoot();
        roots.push(warm, root);
        await runPositional({ root: warm, methods: ['uniform'], log: () => {} });

        const dead = vi.fn(async () => { throw new TypeError('fetch failed'); });
        vi.stubGlobal('fetch', dead);
        const failed = await runPositional({ root, log: () => {} });
        expect(failed.computed).toBe(0);
        expect(failed.failedRoutes).toHaveLength(1);
        expect(failed.failedRoutes[0].reason).toMatch(/grid-sa__smin100__s1: .*strictNetwork/);
        // uniform had succeeded, but a failed route writes no run file and no row
        expect(readdirSync(join(root, 'results_positional', 'runs'))).toEqual([]);
        expect(readFileSync(join(root, 'results_positional', 'results.csv'), 'utf8').trim().split('\n')).toHaveLength(1);
        expect(readFileSync(join(root, 'results_positional', 'errors.log'), 'utf8')).toMatch(/route failed/);
        // every chunk was retried 5 times (first try + 5) before falling back
        expect(dead.mock.calls.length).toBeGreaterThan(0);
        expect(dead.mock.calls.length % 6).toBe(0);

        // Server back: the rerun computes the route and writes its rows to results_rerun.csv only
        vi.stubGlobal('fetch', mockOsrm());
        const resultsBefore = readFileSync(join(root, 'results_positional', 'results.csv'), 'utf8');
        const rerun = await runPositional({ root, rerunCsv: 'results_rerun.csv', log: () => {} });
        expect(rerun.failedRoutes).toEqual([]);
        expect(rerun.computed).toBe(10);
        const rerunCsv = readFileSync(join(root, 'results_positional', 'results_rerun.csv'), 'utf8').trim().split('\n');
        expect(rerunCsv[0]).toBe(POSITIONAL_CSV_COLUMNS.join(','));
        expect(rerunCsv).toHaveLength(11);
        expect(readFileSync(join(root, 'results_positional', 'results.csv'), 'utf8')).toBe(resultsBefore);
        const meta = JSON.parse(readFileSync(join(root, 'results_positional', 'run_meta_rerun.json'), 'utf8'));
        expect(meta.rerunCsv).toBe('results_rerun.csv');
        expect(meta.osrmRequests.retries).toBeGreaterThan(0);
        // A second rerun has nothing left to compute: header only
        const again = await runPositional({ root, rerunCsv: 'results_rerun.csv', log: () => {} });
        expect(again).toMatchObject({ computed: 0, skipped: 10 });
        expect(readFileSync(join(root, 'results_positional', 'results_rerun.csv'), 'utf8').trim().split('\n')).toHaveLength(1);
        await expect(runPositional({ root, rerunCsv: 'results.csv', log: () => {} })).rejects.toThrow(/results\.csv/);
        expect(parsePositionalArgs(['--rerun-csv', 'results_rerun.csv'], '/')).toMatchObject({ rerunCsv: 'results_rerun.csv' });
    });

    it('--rescore adds z_eval and the real row to finished runs without touching their other values', async () => {
        const root = makeRoot();
        roots.push(root);
        writeFileSync(join(root, 'config_positional.json'), JSON.stringify({ seeds: [1], sMins: [100], gravityRadiusM: 700, methods: ['uniform', 'grid-sa', 'gravity-sa'] }));
        const before = (await runPositional({ root, log: () => {} })).rows;
        // Runs finished before z_eval existed
        const runsDir = join(root, 'results_positional', 'runs');
        for (const f of readdirSync(runsDir)) {
            const run = JSON.parse(readFileSync(join(runsDir, f), 'utf8'));
            delete run.row.z_eval;
            delete run.row.has_gap_over_2km;
            writeFileSync(join(runsDir, f), JSON.stringify(run));
        }
        const requests = fetchMock.mock.calls.length;
        const rescored = await runPositional({ root, rescore: true, methods: ['uniform', 'grid-sa', 'gravity-sa', 'real'], log: () => {} });
        // Only the real stops need a new matrix; the others' rows are cached
        expect(fetchMock.mock.calls.length).toBeGreaterThan(requests);
        expect(rescored.computed).toBe(1);
        const old = rescored.rows.filter(r => r.method !== 'real');
        expect(withoutRuntime(old).map(r => ({ ...r, z_eval: null, has_gap_over_2km: null })))
            .toEqual(withoutRuntime(before).map(r => ({ ...r, z_eval: null, has_gap_over_2km: null })));
        old.forEach(r => expect(Number(r.z_eval)).toBeCloseTo(Number(r.objective_value), 9));
        rescored.rows.forEach(r => expect(r.has_gap_over_2km).toBe(false));
        expect(rescored.rows.filter(r => r.method === 'real')).toHaveLength(1);
    });

    it('same seeds → identical rows on two independent runs', async () => {
        const a = makeRoot();
        const b = makeRoot();
        roots.push(a, b);
        const rowsA = (await runPositional({ root: a, log: () => {} })).rows;
        await clearWalkingDistanceCache();
        const rowsB = (await runPositional({ root: b, log: () => {} })).rows;
        expect(withoutRuntime(rowsB)).toEqual(withoutRuntime(rowsA));
    });

    it('copiedRuns: a copied route with missing runs fails (never recomputed); complete → run_meta records provenance', async () => {
        const root = makeRoot();
        roots.push(root);
        writeFileSync(join(root, 'config_positional.json'), JSON.stringify({
            seeds: [1], sMins: [100], gravityRadiusM: 700, copiedRuns: { from: 'results_positional_v1', routes: ['test-1'] },
        }));
        const missing = await runPositional({ root, log: () => {} });
        expect(missing.computed).toBe(0);
        expect(missing.failedRoutes).toEqual([{ route: 'test-1', reason: expect.stringMatching(/listed in copiedRuns but \d+\/\d+ run\(s\) missing — copy them from results_positional_v1/) }]);

        // With every run present (here computed first without copiedRuns), the route is skipped and recorded as copied
        writeFileSync(join(root, 'config_positional.json'), JSON.stringify({ seeds: [1], sMins: [100], gravityRadiusM: 700 }));
        await runPositional({ root, log: () => {} });
        writeFileSync(join(root, 'config_positional.json'), JSON.stringify({
            seeds: [1], sMins: [100], gravityRadiusM: 700, copiedRuns: { from: 'results_positional_v1', routes: ['test-1'] },
        }));
        const copied = await runPositional({ root, log: () => {} });
        expect(copied).toMatchObject({ computed: 0, failedRoutes: [] });
        const meta = JSON.parse(readFileSync(join(root, 'results_positional', 'run_meta.json'), 'utf8'));
        expect(meta.routeProvenance).toEqual({ copiedFrom: 'results_positional_v1', copiedRoutes: ['test-1'], computedRoutes: [] });
    });

    it('missing frozen_v2 POIs fail the route into errors.log; CLI parses the grid flags', async () => {
        const root = makeRoot();
        roots.push(root);
        rmSync(join(root, 'frozen_v2'), { recursive: true });
        const summary = await runPositional({ root, log: () => {} });
        expect(summary.failedRoutes[0].reason).toMatch(/no frozen POIs/);
        expect(existsSync(join(root, 'results_positional', 'errors.log'))).toBe(true);
        expect(parsePositionalArgs(['--route', 'x', '--seeds', '1', '--s-min', '100,250', '--methods', 'uniform,gravity-sa'], '/'))
            .toMatchObject({ route: 'x', seeds: [1], sMins: [100, 250], methods: ['uniform', 'gravity-sa'] });
        expect(() => parsePositionalArgs(['--methods', 'random'], '/')).toThrow(/uniform, grid-sa, gravity-sa, real/);
        expect(parsePositionalArgs(['--rescore', '--methods', 'real'], '/')).toMatchObject({ rescore: true, methods: ['real'] });
    });
});

describe('required config values', () => {
    const rootWith = (config: Record<string, unknown> | null): string => {
        const root = makeRoot();
        roots.push(root);
        if (config) writeFileSync(join(root, 'config_positional.json'), JSON.stringify(config));
        else rmSync(join(root, 'config_positional.json'));
        return root;
    };

    it.each([
        ['no gravityRadiusM', { sMins: [150] }, /"gravityRadiusM" must be .*it is missing/],
        ['no sMins', { gravityRadiusM: 700 }, /"sMins" must be .*it is missing/],
        ['an empty sMins', { gravityRadiusM: 700, sMins: [] }, /"sMins" must be .*got \[\]/],
        ['a null radius', { gravityRadiusM: null, sMins: [150] }, /"gravityRadiusM" must be .*got null/],
        ['no config file', null, /no config at/],
    ])('%s → a clear error, nothing written', async (_, config, message) => {
        const root = rootWith(config);
        await expect(runPositional({ root, log: () => {} })).rejects.toThrow(message);
        await expect(main(['--experiment', 'positional', '--root', root])).rejects.toThrow(message);
        expect(existsSync(join(root, 'results_positional'))).toBe(false);
    });

    it('names both values when both are missing; --s-min does not replace the config value', async () => {
        const root = rootWith({ seeds: [1] });
        await expect(runPositional({ root, sMins: [150], log: () => {} })).rejects.toThrow(/gravityRadiusM.*sMins/);
    });

    // config.json is the legacy batch's (batchRunner.ts), not a positional config
    const committed = readdirSync('experiments').filter(f => /^config_.*\.json$/.test(f));
    it('finds the committed experiment configs', () => expect(committed).toContain('config_positional_v2.json'));
    it.each(committed)('%s sets both: 700 m and its own s_min list', file => {
        const raw = JSON.parse(readFileSync(join('experiments', file), 'utf8'));
        const config = loadPositionalConfig('experiments', file);
        expect(config.gravityRadiusM).toBe(700);
        expect(config.sMins).toEqual(raw.sMins);
    });
});

describe('β-sensitivity mode', () => {
    const betaConfig = (root: string, extra: Record<string, unknown> = {}) => writeFileSync(join(root, 'config_beta.json'), JSON.stringify({
        seeds: [1, 2], sMins: [100], gravityRadiusM: 700, frozenDir: 'frozen_v2', betas: [1, 2, 3], resultsDir: 'results_beta', ...extra,
    }));

    it('run ids get a β suffix only in β mode', () => {
        expect(runId('r', 'grid-sa', 150, 3)).toBe('r__grid-sa__smin150__s3');
        expect(runId('r', 'grid-sa', 150, 3, 1.5)).toBe('r__grid-sa__smin150__s3__b1.5');
        expect(runId('r', 'real', null, null, 2)).toBe('r__real__b2');
        expect(BETA_CSV_COLUMNS.slice(0, POSITIONAL_CSV_COLUMNS.length)).toEqual([...POSITIONAL_CSV_COLUMNS]);
        expect(BETA_CSV_COLUMNS.slice(POSITIONAL_CSV_COLUMNS.length)).toEqual(['beta', 'z_eval_beta2']);
    });

    it('one row set per β; β = 2 reproduces positional mode; shared s_min per (route, β); results_positional untouched', async () => {
        const root = makeRoot();
        roots.push(root);
        betaConfig(root);
        const beta = await runPositional({ root, configFile: 'config_beta.json', log: () => {} });
        expect(beta.failedRoutes).toEqual([]);
        expect(existsSync(join(root, 'results_positional'))).toBe(false);
        const csv = readFileSync(join(root, 'results_beta', 'results.csv'), 'utf8').trim().split('\n');
        expect(csv[0]).toBe(BETA_CSV_COLUMNS.join(','));
        // per β: uniform + real + 2 methods × 1 s_min × 2 seeds
        for (const b of [1, 2, 3]) expect(beta.rows.filter(r => r.beta === b)).toHaveLength(6);
        beta.rows.forEach(r => expect(Number(r.z_eval)).toBeCloseTo(Number(r.objective_value), 9));
        beta.rows.filter(r => r.beta === 2).forEach(r => expect(r.z_eval_beta2).toBe(r.z_eval));
        beta.rows.filter(r => r.beta !== 2).forEach(r => expect(r.z_eval_beta2).not.toBe(r.z_eval));
        for (const b of [1, 2, 3]) {
            const effs = new Set(beta.rows.filter(r => r.beta === b && r.s_min_requested === 100).map(r => r.s_min_effective));
            expect(effs.size).toBe(1);
        }
        const meta = JSON.parse(readFileSync(join(root, 'results_beta', 'run_meta.json'), 'utf8'));
        expect(meta.betas).toEqual([1, 2, 3]);

        // β = 2 control: the positional run of the same config reproduces every original column
        writeFileSync(join(root, 'config_positional.json'), JSON.stringify({ seeds: [1, 2], sMins: [100], gravityRadiusM: 700 }));
        await clearWalkingDistanceCache();
        const pos = await runPositional({ root, log: () => {} });
        const key = (r: PositionalRow) => `${r.method}|${r.s_min_requested}|${r.seed}`;
        const strip = (r: PositionalRow) => Object.fromEntries(POSITIONAL_CSV_COLUMNS.filter(c => c !== 'runtime_ms').map(c => [c, r[c]]));
        const b2 = new Map(beta.rows.filter(r => r.beta === 2).map(r => [key(r), strip(r)]));
        expect(pos.rows).toHaveLength(6);
        pos.rows.forEach(r => expect(b2.get(key(r))).toEqual(strip(r)));
    });

    it('refuses results_positional, --rescore and --betas without a β config; CLI parses the new flags', async () => {
        const root = makeRoot();
        roots.push(root);
        betaConfig(root, { resultsDir: 'results_positional' });
        await expect(runPositional({ root, configFile: 'config_beta.json', log: () => {} })).rejects.toThrow(/never write to results_positional/);
        betaConfig(root);
        await expect(runPositional({ root, configFile: 'config_beta.json', rescore: true, log: () => {} })).rejects.toThrow(/not supported/);
        await expect(runPositional({ root, betas: [1], log: () => {} })).rejects.toThrow(/betas/);
        await expect(runPositional({ root, configFile: 'config_beta.json', route: 'nope', log: () => {} })).rejects.toThrow(/unknown route/);
        expect(parsePositionalArgs(['--config', 'config_beta.json', '--betas', '1,3', '--route', 'a,b'], '/'))
            .toMatchObject({ configFile: 'config_beta.json', betas: [1, 3], route: 'a,b' });
    });
});
