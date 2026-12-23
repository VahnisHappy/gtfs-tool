/**
 * Batch runner dry runs: one synthetic out-and-back GTFS route, mocked POI
 * search and OSRM table (no network), outputs in a temp folder.
 */

import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crc32 } from 'node:zlib';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { haversine } from '../../factory';
import { clearWalkingDistanceCache, setMatrixStore } from '../../services/walkingDistanceMatrix';
import { projectStopsOnShape, uniqueStopIds } from '../../services/stopProjection';
import { CSV_COLUMNS, rebuildResultsCsv, runBatch, sanityCheck } from '../batchRunner';
import type { BatchConfig, CsvRow } from '../batchRunner';
import { createFsMatrixStore } from '../fsMatrixStore';
import { loadRouteFromGtfsZip, parseCsv, readZip } from '../gtfsZip';
import { defaultProgressLog, parseArgs } from '../cli';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

/** Minimal zip writer (stored entries) */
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

// Local meters → lat/lng around Helsinki
const ORIGIN = { lat: 60.17, lng: 24.94 };
const KY = 111_320;
const KX = 111_320 * Math.cos((ORIGIN.lat * Math.PI) / 180);
const at = (x: number, y: number) => ({ lat: ORIGIN.lat + y / KY, lng: ORIGIN.lng + x / KX });

/**
 * Out-and-back trip: 2.4 km east along y = 0, back along y = 15 m. Stops
 * S0..S4 out, S5 at the turn, and S3/S1 visited again on the way back
 * (stops on the middle line, so either pass is 7.5 m away).
 */
function outAndBackGtfs(directionId = '1'): Record<string, string> {
    const out = Array.from({ length: 25 }, (_, i) => at(i * 100, 0));
    const back = Array.from({ length: 25 }, (_, i) => at(2400 - i * 100, 15));
    const shape = [...out, ...back];
    const stops: Record<string, { lat: number, lng: number }> = {
        S0: at(50, 7.5), S1: at(500, 7.5), S2: at(1000, 7.5), S3: at(1500, 7.5), S4: at(2000, 7.5), S5: at(2400, 7.5),
    };
    const visits = ['S0', 'S1', 'S2', 'S3', 'S4', 'S5', 'S3', 'S1'];
    return {
        'agency.txt': 'agency_id,agency_name,agency_url,agency_timezone\nA,Testville,https://x,Europe/Helsinki\n',
        'routes.txt': 'route_id,agency_id,route_short_name,route_type\nR9,A,9X,3\n',
        'trips.txt': `route_id,service_id,trip_id,direction_id,shape_id\nR9,WK,T1,${directionId},SH1\n`,
        'shapes.txt': 'shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence\n'
            + shape.map((p, i) => `SH1,${p.lat},${p.lng},${i + 1}`).join('\n') + '\n',
        'stops.txt': 'stop_id,stop_name,stop_lat,stop_lon\n'
            + Object.entries(stops).map(([id, p]) => `${id},"Stop, ${id}",${p.lat},${p.lng}`).join('\n') + '\n',
        'stop_times.txt': 'trip_id,arrival_time,departure_time,stop_id,stop_sequence\n'
            + visits.map((id, i) => `T1,08:0${i}:00,08:0${i}:00,${id},${(i + 1) * 10}`).join('\n') + '\n',
    };
}

/** POIs along the route (backend /poi/search shape) */
const overpassPois = Array.from({ length: 40 }, (_, j) => {
    const p = at(60 * j, ((j * 37) % 300) - 150);
    return { id: 1000 + j, type: 'node', lat: p.lat, lon: p.lng, name: `poi-${j}`, tags: { amenity: j % 3 ? 'restaurant' : 'school' } };
});

/** What the mocked Overpass returns; a test may swap it (reset in afterEach) */
let poiItems: { id: number, type: string, lat: number, lon: number, name: string, tags: Record<string, string> }[] = overpassPois;
/** Overrides the element count the mocked backend reports (to simulate a truncated response) */
let rawCountOverride: number | null = null;

type Calls = { poi: number, table: number, route: number };

/** Mocked backend + OSRM: POI search and walking table (haversine × 1.2) */
function mockNetwork(calls: Calls) {
    return vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
        const url = new URL(String(input));
        if (url.pathname.endsWith('/poi/search')) {
            calls.poi++;
            // Like the backend: limit from the request (default 1000), Overpass asked for limit+1
            const limit = (init?.body ? JSON.parse(String(init.body)).limit : undefined) ?? 1000;
            const rawCount = rawCountOverride ?? poiItems.length;
            const rawTypeCounts = { node: 0, way: 0, relation: 0 } as Record<string, number>;
            for (const item of poiItems) rawTypeCounts[item.type]++;
            return new Response(JSON.stringify({
                areaKm2: 1, count: Math.min(poiItems.length, limit), truncated: rawCount > limit,
                items: poiItems.slice(0, limit), limit, rawCount, rawTypeCounts,
                source: { endpoint: 'https://b.test/api/interpreter', fetchedAt: '2026-10-18T08:00:00Z', timestampOsmBase: '2026-10-18T07:55:00Z', fromCache: false },
            }));
        }
        if (url.pathname.includes('/table/v1/foot/')) {
            calls.table++;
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
        }
        if (url.pathname.includes('/geo/route')) calls.route++;
        return new Response('not found', { status: 404 });
    });
}

const config: BatchConfig = {
    seeds: [1, 2], methods: ['grid-sa', 'gravity-sa'], demandModes: ['poi'], betas: [2], pullRadius: 500, poiAreaBufferM: 700,
};

function makeRoot(): string {
    const root = mkdtempSync(join(tmpdir(), 'batch-'));
    mkdirSync(join(root, 'routes'), { recursive: true });
    writeFileSync(join(root, 'config.json'), JSON.stringify(config));
    writeFileSync(join(root, 'routes', 'test-9X.zip'), writeZip(outAndBackGtfs()));
    return root;
}

const roots: string[] = [];
let calls: Calls;

beforeEach(async () => {
    calls = { poi: 0, table: 0, route: 0 };
    vi.stubGlobal('fetch', mockNetwork(calls));
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} });
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    setMatrixStore(null);
    await clearWalkingDistanceCache();
});

afterEach(() => {
    poiItems = overpassPois;
    rawCountOverride = null;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    setMatrixStore(null);
});

afterAll(() => {
    for (const r of roots) rmSync(r, { recursive: true, force: true });
});

const withoutRuntime = (rows: CsvRow[]) => rows.map(row => ({ ...row, runtime_ms: null }));

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('batch dry run', () => {
    it('writes one row per run; a second run skips everything (resume)', async () => {
        const root = makeRoot();
        roots.push(root);
        setMatrixStore(createFsMatrixStore(join(root, 'cache', 'osrm')));
        const lines: string[] = [];

        const first = await runBatch({ root, log: l => lines.push(l) });
        // real + 2 methods × 2 seeds + random × 2 seeds
        expect(first.failedRoutes).toEqual([]);
        expect(first.computed).toBe(7);
        expect(first.rows).toHaveLength(7);
        expect(first.rows.map(r => r.method)).toEqual(['grid-sa', 'grid-sa', 'gravity-sa', 'gravity-sa', 'random', 'random', 'real']);
        expect(calls.route).toBe(0); // never the Direction API
        expect(calls.poi).toBe(1); // POIs fetched once, then frozen
        expect(lines).toContain('[batch] route 1/1 test-9X | poi | gravity-sa | seed 2/2');

        const csv = readFileSync(join(root, 'results', 'results.csv'), 'utf8').trim().split('\n');
        expect(csv[0]).toBe(CSV_COLUMNS.join(','));
        expect(csv).toHaveLength(8);
        expect(existsSync(join(root, 'frozen', 'test-9X', 'pois_poi.json'))).toBe(true);
        expect(readdirSync(join(root, 'cache', 'osrm')).length).toBeGreaterThan(0);
        const manifest = JSON.parse(readFileSync(join(root, 'results', 'manifest.json'), 'utf8'));
        expect(manifest.constants).toMatchObject({ COVERAGE_TARGET: 0.9, MIN_STOP_SPACING_M: 300, pullRadius: 500, alpha: 1, D0: 100 });
        expect(manifest.poiSnapshots['test-9X'].poi).toBeTruthy();

        // Row contents
        for (const row of first.rows) {
            expect(row).toMatchObject({ city: 'Testville', route_id: 'R9', direction_id: '1', demandMode: 'poi', beta: 2, n_real_stops: 6 });
            expect(Number(row.coverage_pct)).toBeGreaterThanOrEqual(0);
            expect(Number(row.coverage_pct)).toBeLessThanOrEqual(100);
        }
        const gravitySa1 = first.rows.find(r => r.method === 'gravity-sa' && r.seed === 1)!;
        const random1 = first.rows.find(r => r.method === 'random' && r.seed === 1)!;
        expect(random1.optimalP).toBe(gravitySa1.optimalP); // same number of stops as that seed's Gravity-SA plan
        expect(String(gravitySa1.method_used)).toMatch(/^(gravity-sa|gravity-sa\+fill|grid-sa)$/);
        // Real stops are the reference: no plausibility against themselves
        const real = first.rows.find(r => r.method === 'real')!;
        expect(real).toMatchObject({ precision200: null, recall200: null, recallPOI200: null });

        // Grid / peak diagnostics only for the planner methods
        for (const row of first.rows.filter(r => r.method === 'real' || r.method === 'random')) {
            expect(row).toMatchObject({ candidateCount: null, gravityPeakCount: null, fillCount: null, coverageTargetReached: null });
        }
        expect(first.rows.find(r => r.method === 'grid-sa')!.candidateCount).toBe(75);

        // One coverage denominator for every row; flag agrees with coverage_pct; cell counts consistent
        const coverable = JSON.parse(readFileSync(join(root, 'frozen', 'test-9X', 'coverable_poi.json'), 'utf8'));
        expect(coverable.referencePoints).toBe(75);
        for (const row of first.rows) {
            expect(row.coverable_demand).toBe(coverable.coverableDemand);
            expect(Number(row.skippedCellCount)).toBeLessThanOrEqual(Number(row.total_cells));
            expect(Number(row.total_cells)).toBeGreaterThan(0);
            if (row.method === 'grid-sa' || row.method === 'gravity-sa') {
                expect(row.coverageTargetReached).toBe(Number(row.coverage_pct) >= 90);
            }
        }
        // Random: its own stops, its own spacing
        const randomRun = JSON.parse(readFileSync(join(root, 'results', 'runs', 'test-9X', 'poi_b2_random_s1.json'), 'utf8'));
        expect(random1.total_cells).toBe(randomRun.stops.length * 40);
        expect(Number(random1.achievedMinSpacing)).toBeGreaterThanOrEqual(300);

        // Run JSON: UI export + real stops + per-p curves
        const run = JSON.parse(readFileSync(join(root, 'results', 'runs', 'test-9X', 'poi_b2_gravity-sa_s1.json'), 'utf8'));
        expect(run.export.countMethod).toBe('coverage-target-90');
        expect(run.export.minStopSpacing).toBe(300);
        expect(run.export.coverages.length).toBe(run.export.scores.length);
        expect(run.real_stop_ids).toEqual(['S0', 'S1', 'S2', 'S3', 'S4', 'S5']);

        // Resume: nothing recomputed, no network at all
        calls.poi = 0;
        calls.table = 0;
        const second = await runBatch({ root, log: () => {} });
        expect(second.computed).toBe(0);
        expect(second.skipped).toBe(7);
        expect(second.rows).toEqual(first.rows);
        expect(calls).toEqual({ poi: 0, table: 0, route: 0 });

        // CSV-only rebuild gives the same rows
        expect(rebuildResultsCsv(root)).toEqual(first.rows);
    });

    it('random stops placed exactly at the real stops score the same Z and coverage as the real row', async () => {
        const root = makeRoot();
        roots.push(root);
        const summary = await runBatch({
            root, log: () => {},
            placeRandom: ({ ctx }) => ctx.realPoints.map((point, k) => ({ point, chainage: Math.min(...ctx.realStops[k].chainages) })),
        });
        const real = summary.rows.find(r => r.method === 'real')!;
        const randoms = summary.rows.filter(r => r.method === 'random');
        expect(randoms).toHaveLength(2);
        for (const r of randoms) {
            expect(r.Z).toBe(real.Z);
            expect(r.coverage_pct).toBe(real.coverage_pct);
            expect(r.total_cells).toBe(real.total_cells);
        }
    });

    it('sanity checks: skipped cells within total, coverage within 0..100', () => {
        const row = { skippedCellCount: 5, total_cells: 10, coverage_pct: 50 } as unknown as CsvRow;
        expect(sanityCheck(row)).toBeNull();
        expect(sanityCheck({ ...row, skippedCellCount: 11 })).toMatch(/skippedCellCount 11 > total_cells 10/);
        expect(sanityCheck({ ...row, coverage_pct: 100.5 })).toMatch(/outside 0\.\.100/);
        expect(sanityCheck({ ...row, coverage_pct: -1 })).toMatch(/outside/);
    });

    it('same seed → identical rows on two independent runs', async () => {
        const a = makeRoot();
        const b = makeRoot();
        roots.push(a, b);
        const rowsA = (await runBatch({ root: a, log: () => {} })).rows;
        await clearWalkingDistanceCache();
        const rowsB = (await runBatch({ root: b, log: () => {} })).rows;
        expect(withoutRuntime(rowsB)).toEqual(withoutRuntime(rowsA));
    }, 30_000); // two full batch runs (~4.5 s): over the 5 s default when the suite runs in parallel

    it('CLI filters narrow the run (pilot): one seed, Gravity-SA only', async () => {
        const root = makeRoot();
        roots.push(root);
        const options = parseArgs(['--route', 'test-9X', '--seeds', '2', '--methods', 'gravity-sa', '--root', root], '/');
        expect(options).toMatchObject({ root, route: 'test-9X', seeds: [2], methods: ['gravity-sa'] });
        const summary = await runBatch({ ...options, log: () => {} });
        expect(summary.rows.map(r => `${r.method}:${r.seed ?? ''}`)).toEqual(['gravity-sa:2', 'random:2', 'real:']);
        expect(() => parseArgs(['--methods', 'random'], '/')).toThrow(/grid-sa, gravity-sa/);
    });

    it('a route over 5% straight-line fallback is marked failed and the batch continues', async () => {
        const root = makeRoot();
        roots.push(root);
        writeFileSync(join(root, 'routes', 'z-second.zip'), writeZip(outAndBackGtfs()));
        vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request, init?: RequestInit) =>
            String(input).includes('/table/v1/foot/')
                ? Promise.reject(new TypeError('offline'))
                : mockNetwork(calls)(input, init)));
        const summary = await runBatch({ root, log: () => {} });
        expect(summary.failedRoutes.map(f => f.route)).toEqual(['test-9X', 'z-second']);
        expect(summary.failedRoutes[0].reason).toMatch(/strictNetwork/);
    });
});

describe('defaultProgressLog', () => {
    it('logs into the folder the invocation writes, never results_positional/ by default', () => {
        expect(defaultProgressLog(['--experiment', 'positional', '--config', 'c.json'], '/r', 'results_positional_v2')).toBe('/r/results_positional_v2/progress.log');
        expect(defaultProgressLog(['--prefetch', '--frozen-dir', 'frozen_v5'], '/r', 'results_positional')).toBe('/r/frozen_v5/progress.log');
        expect(defaultProgressLog(['--prefetch'], '/r', 'results_positional')).toBe('/r/frozen/progress.log');
        expect(defaultProgressLog(['--rebuild-csv'], '/r', 'results_positional')).toBe('/r/results/progress.log');
        expect(defaultProgressLog([], '/r', 'results_positional')).toBe('/r/results/progress.log');
    });
});

describe('Overpass resilience options', () => {
    it('--prefetch only fetches and freezes POIs (with the Overpass source): no OSRM, no runs', async () => {
        const root = makeRoot();
        roots.push(root);
        const lines: string[] = [];
        const summary = await runBatch({ root, prefetch: true, log: l => lines.push(l) });
        expect(summary).toMatchObject({ prefetched: 1, computed: 0, failedRoutes: [] });
        expect(calls).toEqual({ poi: 1, table: 0, route: 0 });
        expect(existsSync(join(root, 'results', 'runs'))).toBe(false);
        const frozen = JSON.parse(readFileSync(join(root, 'frozen', 'test-9X', 'pois_poi.json'), 'utf8'));
        expect(frozen.overpass).toMatchObject({ endpoint: 'https://b.test/api/interpreter', timestampOsmBase: '2026-10-18T07:55:00Z' });
        expect(lines.some(l => /prefetch 1\/1 test-9X \| poi \| \d+ POIs \| fetched \| https:\/\/b\.test/.test(l))).toBe(true);
        // The snapshot records that the fetch was complete: limit, raw counts by OSM type, truncated=false
        expect(frozen.fetch).toMatchObject({
            limit: 100000, rawCount: 40, rawTypeCounts: { node: 40, way: 0, relation: 0 },
            truncated: false, dedupKey: 'type/id', duplicates: 0,
        });
        expect(frozen.fetch.keptTypeCounts.node).toBe(frozen.pois.length);

        // A second prefetch reuses the frozen file
        await runBatch({ root, prefetch: true, log: () => {} });
        expect(calls.poi).toBe(1);

        // The experiment run then needs no Overpass call, and records the snapshot in the manifest
        await runBatch({ root, log: () => {} });
        expect(calls.poi).toBe(1);
        const manifest = JSON.parse(readFileSync(join(root, 'results', 'manifest.json'), 'utf8'));
        expect(manifest.poiSnapshots['test-9X'].poi).toMatchObject({ endpoint: 'https://b.test/api/interpreter', timestampOsmBase: '2026-10-18T07:55:00Z' });
    });

    it('a POI response that reaches its limit fails the route; nothing is frozen', async () => {
        const root = makeRoot();
        roots.push(root);
        rawCountOverride = 100000;
        const lines: string[] = [];
        const summary = await runBatch({ root, prefetch: true, log: l => lines.push(l) });
        expect(summary.failedRoutes).toEqual([{ route: 'test-9X', reason: 'POI search truncated: 100000 elements for a limit of 100000' }]);
        expect(existsSync(join(root, 'frozen', 'test-9X', 'pois_poi.json'))).toBe(false);
    });

    it('dedups by (OSM type, id): a node and a way with the same numeric id both stay', async () => {
        const root = makeRoot();
        roots.push(root);
        const node = overpassPois[0];
        poiItems = [node, { ...node }, { ...node, type: 'way', name: 'way-twin' }];
        await runBatch({ root, prefetch: true, log: () => {} });
        const frozen = JSON.parse(readFileSync(join(root, 'frozen', 'test-9X', 'pois_poi.json'), 'utf8'));
        expect(frozen.pois.map((p: { id: string, osmType: string }) => `${p.osmType}/${p.id}`)).toEqual(['node/1000', 'way/1000']);
        expect(frozen.fetch).toMatchObject({ rawCount: 3, duplicates: 1, keptTypeCounts: { node: 1, way: 1, relation: 0 } });
    });

    it('--only-failed reruns only missing or invalid runs; complete routes are skipped', async () => {
        const root = makeRoot();
        roots.push(root);
        await runBatch({ root, log: () => {} });
        const runFile = join(root, 'results', 'runs', 'test-9X', 'poi_b2_grid-sa_s2.json');
        const broken = JSON.parse(readFileSync(runFile, 'utf8'));
        broken.row.Z = null; // invalid row
        writeFileSync(runFile, JSON.stringify(broken));

        // A plain resume trusts existing files
        expect((await runBatch({ root, log: () => {} })).computed).toBe(0);
        // --only-failed redoes exactly the invalid one
        const lines: string[] = [];
        const summary = await runBatch({ root, onlyFailed: true, log: l => lines.push(l) });
        expect(summary.computed).toBe(1);
        expect(lines).toContain('[batch] route 1/1 test-9X | poi | 1/7 run(s) missing or invalid — rerunning them');
        expect(Number(JSON.parse(readFileSync(runFile, 'utf8')).row.Z)).toBeGreaterThan(0);
        expect((await runBatch({ root, onlyFailed: true, log: () => {} })).computed).toBe(0);
        expect(parseArgs(['--resume'], '/').onlyFailed).toBe(true);
        expect(parseArgs(['--prefetch'], '/').prefetch).toBe(true);
    });

    it('a route whose POI search fails is listed at the end with the upstream error', async () => {
        const root = makeRoot();
        roots.push(root);
        vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
            statusCode: 503,
            message: 'Overpass API failed after 6 attempts; last error: HTTP 504 (c.test); endpoints tried: a.test, b.test, c.test',
        }), { status: 503, headers: { 'Retry-After': '60' } })));
        const lines: string[] = [];
        const summary = await runBatch({ root, prefetch: true, log: l => lines.push(l) });
        expect(summary.failedRoutes).toHaveLength(1);
        expect(lines).toContain('[batch] failed routes (1):');
        expect(lines).toContain('[batch]   test-9X: Overpass API failed after 6 attempts; last error: HTTP 504 (c.test); endpoints tried: a.test, b.test, c.test');
    });
});

describe('out-and-back GTFS fixture', () => {
    it('any direction_id is accepted; visits keep repeats; real stop set = unique stop_ids; chainages monotonic', () => {
        const route = loadRouteFromGtfsZip(writeZip(outAndBackGtfs('0')), 'oab');
        expect(route.directionId).toBe('0');
        expect(route.shortName).toBe('9X');
        expect(route.visits.map(v => v.stopId)).toEqual(['S0', 'S1', 'S2', 'S3', 'S4', 'S5', 'S3', 'S1']);
        expect(uniqueStopIds(route.visits.map(v => v.stopId))).toEqual(['S0', 'S1', 'S2', 'S3', 'S4', 'S5']);

        const { stops, orderViolations } = projectStopsOnShape(route.shape, route.visits.map(v => v.point), { log: false });
        expect(orderViolations).toBe(0);
        stops.forEach((s, i) => { if (i > 0) expect(s.chainage).toBeGreaterThan(stops[i - 1].chainage); });
        // The repeated S3/S1 visits land on the return pass
        expect(stops[6].chainage).toBeGreaterThan(2400);
    });

    it('zip and CSV parsing: quoted commas, CRLF, BOM', () => {
        const zip = readZip(writeZip({ 'a/stops.txt': '﻿stop_id,stop_name\r\nS1,"Main St, ""North"""\r\n' }));
        expect(parseCsv(zip.get('stops.txt')!.toString('utf8'))).toEqual([{ stop_id: 'S1', stop_name: 'Main St, "North"' }]);
    });

    it('a zip with more than one trip is rejected', () => {
        const files = outAndBackGtfs();
        files['trips.txt'] += 'R9,WK,T2,0,SH1\n';
        expect(() => loadRouteFromGtfsZip(writeZip(files), 'two')).toThrow(/expected exactly 1 trip, found 2/);
    });
});
