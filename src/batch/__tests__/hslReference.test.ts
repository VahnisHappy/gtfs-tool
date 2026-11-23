/**
 * Random reference diagnostics on the real HSL 1831K route
 * (experiments/routes/hsl-1831K-*.zip). Skipped when the route is absent;
 * the evaluation test also needs the pilot's frozen POIs and OSRM cache and
 * runs on a copy of them with the network disabled.
 */

import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { gridSaCandidates } from '../../services/gridSaPlanner';
import { SEED_STREAM_VERSION, routeLength } from '../../services/stationPlannerCore';
import { clearWalkingDistanceCache, setMatrixStore } from '../../services/walkingDistanceMatrix';
import { runBatch } from '../batchRunner';
import { createFsMatrixStore } from '../fsMatrixStore';
import { loadRouteFromGtfsZip } from '../gtfsZip';
import { randomFeasibleStops } from '../randomPlacement';

const EXPERIMENTS = resolve(__dirname, '../../../experiments');
const zipName = existsSync(join(EXPERIMENTS, 'routes'))
    ? readdirSync(join(EXPERIMENTS, 'routes')).find(f => /1831K/.test(f) && f.endsWith('.zip'))
    : undefined;
const routeName = zipName?.replace(/\.zip$/, '');
const hasPilotData = !!routeName
    && existsSync(join(EXPERIMENTS, 'frozen', routeName, 'pois_poi.json'))
    && existsSync(join(EXPERIMENTS, 'frozen', routeName, 'coverable_poi.json'))
    && existsSync(join(EXPERIMENTS, 'cache', 'osrm'));

afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    setMatrixStore(null);
});

/** All 10 seeds × Grid-SA/Gravity-SA of the full batch exist → every matrix they need is cached */
const manifestPath = join(EXPERIMENTS, 'results', 'manifest.json');
/** The batch on disk was produced with the current seed streams (its selections' matrices are cached) */
const currentSeedStreams = existsSync(manifestPath)
    && JSON.parse(readFileSync(manifestPath, 'utf8')).constants?.seedStreams === SEED_STREAM_VERSION;
const hasFullBatch = hasPilotData && currentSeedStreams && Array.from({ length: 10 }, (_, k) => k + 1).every(seed =>
    ['grid-sa', 'gravity-sa'].every(m => existsSync(join(EXPERIMENTS, 'results', 'runs', routeName!, `poi_b2_${m}_s${seed}.json`))));

const median = (xs: number[]) => {
    const s = [...xs].sort((a, b) => a - b);
    return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

describe('HSL 1831K final placement consistency (seeds 1–10, cached, offline)', () => {
    it.skipIf(!hasFullBatch)('coverageTargetReached ⇒ coverage_pct ≥ 90; no seed\'s Z more than 5% below its method\'s median', async () => {
        vi.spyOn(console, 'log').mockImplementation(() => {});
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('network disabled in this test')));
        vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} });

        const root = mkdtempSync(join(tmpdir(), 'hsl10-'));
        try {
            cpSync(join(EXPERIMENTS, 'routes', zipName!), join(root, 'routes', zipName!));
            cpSync(join(EXPERIMENTS, 'frozen', routeName!), join(root, 'frozen', routeName!), { recursive: true });
            writeFileSync(join(root, 'config.json'), JSON.stringify({
                seeds: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], methods: ['grid-sa', 'gravity-sa'], demandModes: ['poi'],
                betas: [2], pullRadius: 500, poiAreaBufferM: 700,
            }));
            setMatrixStore(createFsMatrixStore(join(root, 'cache', 'osrm')));
            await clearWalkingDistanceCache();
            cpSync(join(EXPERIMENTS, 'cache', 'osrm'), join(root, 'cache', 'osrm'), { recursive: true });

            const summary = await runBatch({ root, log: () => {} });
            expect(summary.failedRoutes).toEqual([]);
            expect(summary.failedRuns).toEqual([]);

            for (const method of ['grid-sa', 'gravity-sa']) {
                const rows = summary.rows.filter(r => r.method === method);
                expect(rows).toHaveLength(10);
                for (const r of rows) {
                    if (r.coverageTargetReached === true) expect(Number(r.coverage_pct)).toBeGreaterThanOrEqual(90);
                }
                const zs = rows.map(r => Number(r.Z));
                const m = median(zs);
                console.info(`[HSL ${method}] Z median ${m.toFixed(2)}, min ${Math.min(...zs).toFixed(2)} (${((Math.min(...zs) / m - 1) * 100).toFixed(1)}%), p ${rows.map(r => r.optimalP).join(',')}`);
                for (const z of zs) expect(z).toBeGreaterThanOrEqual(0.95 * m);
            }
        } finally {
            rmSync(root, { recursive: true, force: true });
        }
    }, 600_000);
});

describe('HSL 1831K random reference', () => {
    it.skipIf(!zipName)('1,000 seeds: mean chainage within 5% of L/2, stops in every 10% segment', () => {
        vi.spyOn(console, 'log').mockImplementation(() => {});
        const route = loadRouteFromGtfsZip(readFileSync(join(EXPERIMENTS, 'routes', zipName!)), routeName!);
        const length = routeLength(route.shape);
        const grid = gridSaCandidates(route.shape);
        const p = 12; // Gravity-SA optimalP of the seed-1 pilot

        const chainages: number[] = [];
        for (let seed = 1; seed <= 1000; seed++) {
            for (const i of randomFeasibleStops(grid, p, seed)) chainages.push(grid[i].chainage);
        }
        const mean = chainages.reduce((a, b) => a + b, 0) / chainages.length;
        const segments = Array.from({ length: 10 }, (_, k) =>
            chainages.filter(c => c >= (k * length) / 10 && c < ((k + 1) * length) / 10).length);
        console.info(`[random 1000 seeds] L ${(length / 1000).toFixed(2)} km, mean ${(mean / 1000).toFixed(2)} km (L/2 ${(length / 2000).toFixed(2)}), stops per 10%: ${segments.join(', ')}`);

        expect(chainages).toHaveLength(1000 * p);
        expect(Math.abs(mean - length / 2)).toBeLessThanOrEqual(0.05 * (length / 2));
        segments.forEach(n => expect(n).toBeGreaterThan(0));
    });

    it.skipIf(!hasPilotData)('real stop coordinates through the random evaluation path → same Z and coverage_pct as the real row', async () => {
        vi.spyOn(console, 'log').mockImplementation(() => {});
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        // Network off: everything must come from the pilot's cache
        vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('network disabled in this test')));
        vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} });

        const root = mkdtempSync(join(tmpdir(), 'hsl-'));
        try {
            cpSync(join(EXPERIMENTS, 'routes', zipName!), join(root, 'routes', zipName!));
            cpSync(join(EXPERIMENTS, 'frozen', routeName!), join(root, 'frozen', routeName!), { recursive: true });
            writeFileSync(join(root, 'config.json'), JSON.stringify({
                seeds: [1], methods: ['gravity-sa'], demandModes: ['poi'], betas: [2], pullRadius: 500, poiAreaBufferM: 700,
            }));
            // Empty in-memory cache, then the pilot's matrix files as the persistent cache
            setMatrixStore(createFsMatrixStore(join(root, 'cache', 'osrm')));
            await clearWalkingDistanceCache();
            cpSync(join(EXPERIMENTS, 'cache', 'osrm'), join(root, 'cache', 'osrm'), { recursive: true });
            // Stub Gravity-SA run: gives the random reference its p, and resume skips Gravity-SA itself,
            // so only the real-stop matrix is needed
            const runs = join(root, 'results', 'runs', routeName!);
            mkdirSync(runs, { recursive: true });
            writeFileSync(join(runs, 'poi_b2_gravity-sa_s1.json'), JSON.stringify({ row: { method: 'gravity-sa', seed: 1, optimalP: 12 } }));

            const summary = await runBatch({
                root, log: () => {},
                placeRandom: ({ ctx }) => ctx.realPoints.map((point, k) => ({ point, chainage: Math.min(...ctx.realStops[k].chainages) })),
            });
            expect(summary.failedRoutes).toEqual([]);
            const real = summary.rows.find(r => r.method === 'real')!;
            const random = summary.rows.find(r => r.method === 'random')!;
            expect(random.Z).toBe(real.Z);
            expect(random.coverage_pct).toBe(real.coverage_pct);
            expect(random.fallbackCellCount).toBe(0);

            // And the same as the real row of the pilot on disk, if present
            const pilotReal = join(EXPERIMENTS, 'results', 'runs', routeName!, 'poi_b2_real.json');
            if (existsSync(pilotReal)) {
                const row = JSON.parse(readFileSync(pilotReal, 'utf8')).row;
                expect(real.Z).toBe(row.Z);
                expect(real.coverage_pct).toBe(row.coverage_pct);
            }
        } finally {
            rmSync(root, { recursive: true, force: true });
        }
    }, 120_000);
});
