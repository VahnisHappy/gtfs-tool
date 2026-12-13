import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Point, POI } from '../types';
import { haversine } from '../factory';
import {
    allocateRidership,
    clearWalkingDistanceCache,
    computeSIC,
    fetchWalkingDistanceMatrix,
    findOptimalStationCountGridSa,
    planStationsGridSa,
    planStationsGravitySa,
    setOsrmRequestPolicyForTests,
    simulatedAnnealingSIC,
} from './stationPlanner';
import type { PrecomputedData } from './stationPlanner';
import { OSRM_MAX_RETRY_AFTER_MS } from './walkingDistanceMatrix';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function poi(id: number, lng: number, lat: number, weight = 1, categoryLabel = 'food'): POI {
    return { id: String(id), name: `poi-${id}`, categoryLabel, coordinates: [lng, lat], weight };
}

function precomputed(distMatrix: number[][], attractiveness: number[]): PrecomputedData {
    return {
        distMatrix,
        attractivenessCache: new Map(attractiveness.map((w, i) => [i, w])),
        fallbackCellCount: 0,
    };
}

// ~2.2 km east-west route
const A: Point = { lat: 13.75, lng: 100.50 };
const B: Point = { lat: 13.75, lng: 100.52 };

/** POIs scattered just north/south of the route */
function routePOIs(n: number): POI[] {
    return Array.from({ length: n }, (_, i) =>
        poi(i, 100.501 + (0.018 * i) / n, 13.75 + (i % 2 ? 0.002 : -0.0015), 1 + (i % 3)),
    );
}

/**
 * Fake OSRM /table service: walking distance = haversine × 1.2, with
 * optional nulls and snap offsets. Records every request URL.
 */
function mockOsrm({ nullCell, srcSnap = 0, dstSnap = 0 }: {
    nullCell?: (src: Point, dst: Point) => boolean;
    srcSnap?: number;
    dstSnap?: number;
} = {}) {
    return vi.fn(async (input: string | URL | Request) => {
        const url = new URL(String(input));
        const coords = decodeURIComponent(url.pathname.split('/table/v1/foot/')[1])
            .split(';')
            .map(c => {
                const [lng, lat] = c.split(',').map(Number);
                return { lat, lng };
            });
        const sources = url.searchParams.get('sources')!.split(';').map(Number);
        const destinations = url.searchParams.get('destinations')!.split(';').map(Number);
        const distances = sources.map(s => destinations.map(d =>
            nullCell?.(coords[s], coords[d]) ? null : haversine(coords[s], coords[d]) * 1.2,
        ));
        return new Response(JSON.stringify({
            code: 'Ok',
            distances,
            sources: sources.map(() => ({ distance: srcSnap })),
            destinations: destinations.map(() => ({ distance: dstSnap })),
        }));
    });
}

beforeEach(async () => {
    await clearWalkingDistanceCache();
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// SIC objective
// ---------------------------------------------------------------------------

describe('computeSIC', () => {
    // 3 candidates × 3 POIs; POI 2 is out of range of every candidate
    const dist = [
        [100, 450, 900],
        [300, 50, 800],
        [480, 200, 700],
    ];
    const pois = [poi(0, 0, 0, 2), poi(1, 0, 0, 3), poi(2, 0, 0, 5)];

    it('coverage objective is invariant to beta and attractiveness', () => {
        const selected = new Set([0, 2]);
        const coverage = { objective: 'coverage' } as const;
        const base = computeSIC(selected, pois, 500, precomputed(dist, [1, 1, 1]), coverage);
        const otherBeta = computeSIC(selected, pois, 500, precomputed(dist, [1, 1, 1]), { ...coverage, beta: 0.5 });
        const otherW = computeSIC(selected, pois, 500, precomputed(dist, [7, 0.2, 30]), coverage);
        const otherAlpha = computeSIC(selected, pois, 500, precomputed(dist, [7, 0.2, 30]), { ...coverage, alpha: 3, beta: 4, d0: 37 });

        expect(base).toBeCloseTo(2 + 3, 10); // weighted coverage of POIs 0 and 1
        expect(otherBeta).toBeCloseTo(base, 10);
        expect(otherW).toBeCloseTo(base, 10);
        expect(otherAlpha).toBeCloseTo(base, 10);
    });

    it('accessibility objective increases when a stop moves closer to a POI', () => {
        const far = computeSIC(new Set([0]), [pois[0]], 500, precomputed([[400]], [1]), { objective: 'accessibility' });
        const near = computeSIC(new Set([0]), [pois[0]], 500, precomputed([[40]], [1]), { objective: 'accessibility' });
        expect(near).toBeGreaterThan(far);
        expect(far).toBeGreaterThan(0);
    });

    it('counts a POI at distance 0 from a selected stop', () => {
        const z = computeSIC(new Set([0]), [poi(0, 0, 0, 4)], 500, precomputed([[0]], [1]), { objective: 'coverage' });
        expect(z).toBeCloseTo(4, 10);
        const acc = computeSIC(new Set([0]), [poi(0, 0, 0, 4)], 500, precomputed([[0]], [1]), { objective: 'accessibility' });
        expect(Number.isFinite(acc)).toBe(true);
        expect(acc).toBeGreaterThan(0);
    });

    it('allocateRidership splits each covered POI demand across stops', () => {
        const ridership = allocateRidership(new Set([0, 1, 2]), pois, 500, precomputed(dist, [1, 2, 3]));
        const total = [...ridership.values()].reduce((a, b) => a + b, 0);
        expect(total).toBeCloseTo(2 + 3, 10);
        expect(ridership.size).toBe(3);
    });
});

// ---------------------------------------------------------------------------
// Simulated Annealing
// ---------------------------------------------------------------------------

describe('simulatedAnnealingSIC', () => {
    const dist = [
        [10, 600, 600],
        [600, 10, 600],
        [600, 600, 10],
    ];
    const pois = [poi(0, 0, 0), poi(1, 0, 0), poi(2, 0, 0)];
    const pre = precomputed(dist, [1, 1, 1]);

    it('returns all candidates when stationCount === numCandidates', () => {
        const result = simulatedAnnealingSIC(3, 3, pois, 500, pre, { sic: { objective: 'coverage' } });
        expect([...result.best].sort()).toEqual([0, 1, 2]);
        expect(result.bestScore).toBeCloseTo(3, 10);
    });

    it('returns all candidates when stationCount > numCandidates', () => {
        expect(() => simulatedAnnealingSIC(3, 10, pois, 500, pre)).not.toThrow();
        expect(simulatedAnnealingSIC(3, 10, pois, 500, pre).best.size).toBe(3);
    });

    it('returns an empty set when stationCount === 0', () => {
        const result = simulatedAnnealingSIC(3, 0, pois, 500, pre);
        expect(result.best.size).toBe(0);
        expect(result.iterations).toBe(0);
    });

    it('reports a calibrated T0 and iteration count', () => {
        const result = simulatedAnnealingSIC(3, 1, pois, 500, pre, { movesPerTemp: 10, sic: { objective: 'coverage' } });
        expect(result.T0).toBeGreaterThan(0);
        expect(result.iterations).toBeGreaterThan(0);
        expect(result.bestScore).toBeCloseTo(1, 10);
    });
});

// ---------------------------------------------------------------------------
// Determinism
// ---------------------------------------------------------------------------

describe('determinism', () => {
    it('same seed gives identical stations across runs', async () => {
        vi.stubGlobal('fetch', mockOsrm());
        const opts = { pointA: A, pointB: B, pois: routePOIs(12), stationCount: 4, seed: 7 };
        const first = await planStationsGridSa(opts);
        const second = await planStationsGridSa(opts);
        expect(second.stations.map(s => s.position)).toEqual(first.stations.map(s => s.position));
        expect(second.diagnostics.sa).toEqual(first.diagnostics.sa);
        expect(first.stations).toHaveLength(4);
        expect(first.diagnostics.seed).toBe(7);
    });

    it('omitted seed is random but reported, and replaying it reproduces the run', async () => {
        vi.stubGlobal('fetch', mockOsrm());
        const opts = { pointA: A, pointB: B, pois: routePOIs(12), stationCount: 4 };
        const first = await planStationsGridSa(opts);
        const second = await planStationsGridSa(opts);
        expect(Number.isInteger(first.diagnostics.seed)).toBe(true);
        expect(second.diagnostics.seed).not.toBe(first.diagnostics.seed);

        const replay = await planStationsGridSa({ ...opts, seed: first.diagnostics.seed });
        expect(replay.stations.map(s => s.position)).toEqual(first.stations.map(s => s.position));
        expect(replay.diagnostics.sa).toEqual(first.diagnostics.sa);
    });

    it('Gravity-SA → Grid-SA fallback keeps the resolved seed', async () => {
        vi.stubGlobal('fetch', mockOsrm());
        const pois = [poi(0, 100.505, 13.7502, 5)]; // one peak → full Grid-SA fallback
        const result = await planStationsGravitySa({ pointA: A, pointB: B, pois, stationCount: 5 });
        expect(result.diagnostics.methodUsed).toBe('grid-sa');
        const replay = await planStationsGridSa({ pointA: A, pointB: B, pois, stationCount: 5, seed: result.diagnostics.seed });
        expect(replay.stations.map(s => s.position)).toEqual(result.stations.map(s => s.position));
    });

    it('SA without a seed reports the one it drew', () => {
        const pois = [poi(0, 0, 0), poi(1, 0, 0), poi(2, 0, 0)];
        const pre = precomputed([[10, 600, 600], [600, 10, 600], [600, 600, 10]], [1, 1, 1]);
        const run = simulatedAnnealingSIC(3, 1, pois, 500, pre, { movesPerTemp: 10 });
        const replay = simulatedAnnealingSIC(3, 1, pois, 500, pre, { movesPerTemp: 10, seed: run.seed });
        expect(replay).toEqual(run);
    });
});

// ---------------------------------------------------------------------------
// OSRM chunking and fallback reporting
// ---------------------------------------------------------------------------

describe('fetchWalkingDistanceMatrix', () => {
    const candidates: Point[] = Array.from({ length: 12 }, (_, i) => ({ lat: 13.75, lng: 100.50 + i * 0.001 }));
    const pois = Array.from({ length: 15 }, (_, i) => poi(i, 100.5 + i * 0.0008, 13.751));

    it('splitColumnsAt: the merged matrix equals one fetch, and a cached head block is reused', async () => {
        const fetchMock = mockOsrm();
        vi.stubGlobal('fetch', fetchMock);
        const all = await fetchWalkingDistanceMatrix(candidates, pois, { cutoffMeters: 600, maxTableSize: 10 });

        await clearWalkingDistanceCache();
        // POI-only matrix first (the head block), then the split fetch requests only the tail
        await fetchWalkingDistanceMatrix(candidates, pois.slice(0, 9), { cutoffMeters: 600, maxTableSize: 10 });
        fetchMock.mockClear();
        const split = await fetchWalkingDistanceMatrix(candidates, pois, { cutoffMeters: 600, maxTableSize: 10, splitColumnsAt: 9 });
        expect(split.matrix).toEqual(all.matrix);
        expect(split.skippedCellCount).toBe(all.skippedCellCount);
        const tailCoords = new Set(pois.slice(9).map(p => `${p.coordinates[0]},${p.coordinates[1]}`));
        expect(fetchMock.mock.calls.length).toBeGreaterThan(0);
        for (const [url] of fetchMock.mock.calls) {
            const u = new URL(String(url));
            const coords = u.pathname.split('/').pop()!.split(';');
            for (const d of u.searchParams.get('destinations')!.split(';').map(Number)) expect(tailCoords.has(coords[d])).toBe(true);
        }
        // Same object on the next call (memory hit on the full key)
        fetchMock.mockClear();
        expect(await fetchWalkingDistanceMatrix(candidates, pois, { cutoffMeters: 600, maxTableSize: 10, splitColumnsAt: 9 })).toBe(split);
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('stitches chunked requests into the same matrix as a single request', async () => {
        const fetchMock = mockOsrm();
        vi.stubGlobal('fetch', fetchMock);

        const single = await fetchWalkingDistanceMatrix(candidates, pois, { maxTableSize: 1000 });
        expect(fetchMock).toHaveBeenCalledTimes(1);

        fetchMock.mockClear();
        await clearWalkingDistanceCache(); // same inputs — force a real chunked fetch
        const chunked = await fetchWalkingDistanceMatrix(candidates, pois, { maxTableSize: 10 });
        // Best block size is 6 sources: 2 blocks × ceil(15 / 4) destination slices
        expect(fetchMock).toHaveBeenCalledTimes(8);
        for (const [url] of fetchMock.mock.calls) {
            const u = new URL(String(url));
            const n = u.searchParams.get('sources')!.split(';').length
                + u.searchParams.get('destinations')!.split(';').length;
            expect(n).toBeLessThanOrEqual(10);
        }

        expect(chunked.matrix).toEqual(single.matrix);
        expect(chunked.fallbackCellCount).toBe(0);
    });

    it('adds snap distances unless disabled', async () => {
        vi.stubGlobal('fetch', mockOsrm({ srcSnap: 3, dstSnap: 4 }));
        const withSnap = await fetchWalkingDistanceMatrix(candidates.slice(0, 2), pois.slice(0, 2));
        const without = await fetchWalkingDistanceMatrix(candidates.slice(0, 2), pois.slice(0, 2), { includeSnapDistance: false });
        expect(withSnap.matrix[1][1] - without.matrix[1][1]).toBeCloseTo(7, 10);
    });

    it('a null cell increments fallbackCellCount by exactly 1', async () => {
        const target = pois[4].coordinates;
        vi.stubGlobal('fetch', mockOsrm({
            nullCell: (src, dst) => src.lng === candidates[2].lng && dst.lng === target[0],
        }));
        const result = await fetchWalkingDistanceMatrix(candidates, pois, { maxTableSize: 10 });
        expect(result.fallbackCellCount).toBe(1);
        expect(result.matrix[2][4]).toBeCloseTo(
            haversine(candidates[2], { lng: target[0], lat: target[1] }) * 1.3, 6,
        );
    });

    it('a rejected fetch counts every cell as fallback', async () => {
        vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
        const result = await fetchWalkingDistanceMatrix(candidates, pois, { maxTableSize: 10 });
        expect(result.fallbackCellCount).toBe(12 * 15);
        expect(result.matrix.flat().every(d => d > 0)).toBe(true);
    });

    it('an HTTP error only falls back for that chunk', async () => {
        const ok = mockOsrm();
        let call = 0;
        let failedCells = 0;
        vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request) => {
            if (++call !== 2) return ok(input);
            const u = new URL(String(input));
            failedCells = u.searchParams.get('sources')!.split(';').length
                * u.searchParams.get('destinations')!.split(';').length;
            return new Response('too big', { status: 400 });
        }));
        const result = await fetchWalkingDistanceMatrix(candidates, pois, { maxTableSize: 10 });
        expect(failedCells).toBeGreaterThan(0);
        expect(result.fallbackCellCount).toBe(failedCells);
    });

    it('strictNetwork throws above 5% fallback', async () => {
        vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
        const opts = { pointA: A, pointB: B, pois: routePOIs(10), stationCount: 3 };
        await expect(planStationsGridSa({ ...opts, strictNetwork: true })).rejects.toThrow(/strictNetwork/);

        const lenient = await planStationsGridSa(opts);
        const { fallbackCellCount, skippedCellCount, totalCells } = lenient.diagnostics;
        expect(fallbackCellCount).toBeGreaterThan(0);
        expect(fallbackCellCount + skippedCellCount).toBe(totalCells);
    });
});

// ---------------------------------------------------------------------------
// OSRM range cutoff, retries and cache
// ---------------------------------------------------------------------------

describe('fetchWalkingDistanceMatrix — cutoff, retry, cache', () => {
    // Candidates every 100 m along an east-west line (~1.1 km)
    const candidates: Point[] = Array.from({ length: 12 }, (_, i) => ({ lat: 13.75, lng: 100.50 + i * 0.000926 }));
    // POIs near the line, plus one ~2 km north of it
    const near = Array.from({ length: 20 }, (_, i) => poi(i, 100.50 + i * 0.0006, 13.75 + (i % 2 ? 0.002 : -0.001)));
    const far = poi(99, 100.505, 13.768);
    const pois = [...near, far];
    const FAR = pois.length - 1;
    const requestedDestinations = (fetchMock: ReturnType<typeof mockOsrm>) =>
        fetchMock.mock.calls.flatMap(([url]) => {
            const u = new URL(String(url));
            const coords = decodeURIComponent(u.pathname.split('/table/v1/foot/')[1]).split(';');
            return u.searchParams.get('destinations')!.split(';').map(i => coords[Number(i)]);
        });

    it('a POI 2 km away is never requested, is Infinity and not fallback', async () => {
        const fetchMock = mockOsrm();
        vi.stubGlobal('fetch', fetchMock);
        const result = await fetchWalkingDistanceMatrix(candidates, pois, { cutoffMeters: 600, maxTableSize: 10 });

        expect(candidates.every(c => haversine(c, { lng: far.coordinates[0], lat: far.coordinates[1] }) > 1900)).toBe(true);
        expect(requestedDestinations(fetchMock)).not.toContain(`${far.coordinates[0]},${far.coordinates[1]}`);
        expect(result.matrix.every(row => row[FAR] === Infinity)).toBe(true);
        expect(result.fallbackCellCount).toBe(0);
        expect(result.skippedCellCount).toBeGreaterThanOrEqual(candidates.length);
        // Every skipped cell is beyond the cutoff
        result.matrix.forEach((row, ci) => row.forEach((d, pi) => {
            if (d === Infinity) {
                expect(haversine(candidates[ci], { lng: pois[pi].coordinates[0], lat: pois[pi].coordinates[1] })).toBeGreaterThan(600);
            }
        }));
    });

    it('cells within the cutoff equal the full (no-cutoff) matrix', async () => {
        vi.stubGlobal('fetch', mockOsrm({ srcSnap: 2, dstSnap: 5 }));
        const full = await fetchWalkingDistanceMatrix(candidates, pois);
        const cut = await fetchWalkingDistanceMatrix(candidates, pois, { cutoffMeters: 600, maxTableSize: 10 });

        expect(full.skippedCellCount).toBe(0);
        expect(full.matrix.flat().every(Number.isFinite)).toBe(true);
        let compared = 0;
        cut.matrix.forEach((row, ci) => row.forEach((d, pi) => {
            const straight = haversine(candidates[ci], { lng: pois[pi].coordinates[0], lat: pois[pi].coordinates[1] });
            if (straight <= 600) {
                expect(d).toBe(full.matrix[ci][pi]);
                compared++;
            } else {
                expect(d).toBe(Infinity);
            }
        }));
        expect(compared).toBe(candidates.length * pois.length - cut.skippedCellCount);
        expect(compared).toBeGreaterThan(0);
    });

    it('a cache hit makes zero fetch calls', async () => {
        const fetchMock = mockOsrm();
        vi.stubGlobal('fetch', fetchMock);
        const first = await fetchWalkingDistanceMatrix(candidates, pois, { cutoffMeters: 600 });
        expect(fetchMock).toHaveBeenCalled();

        fetchMock.mockClear();
        const second = await fetchWalkingDistanceMatrix(candidates, pois, { cutoffMeters: 600 });
        expect(fetchMock).not.toHaveBeenCalled();
        expect(second).toEqual(first);
    });

    it('a timeout is retried and the retry succeeds → no fallback', async () => {
        const ok = mockOsrm();
        let call = 0;
        const fetchMock = vi.fn(async (input: string | URL | Request) => {
            if (++call === 1) throw new DOMException('The operation timed out.', 'TimeoutError');
            return ok(input);
        });
        vi.stubGlobal('fetch', fetchMock);
        const result = await fetchWalkingDistanceMatrix(candidates, pois, { cutoffMeters: 600 });
        expect(result.fallbackCellCount).toBe(0);
        expect(fetchMock.mock.calls.length).toBe(ok.mock.calls.length + 1);
        expect(fetchMock.mock.calls[0][0]).toBe(fetchMock.mock.calls[1][0]); // same chunk re-sent
    });

    describe('with the real pacing and backoff (fake timers)', () => {
        beforeEach(() => {
            vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date', 'performance'] });
            setOsrmRequestPolicyForTests(); // 1 request in flight, 1 s gap + 300 ms chunk pause, 1/2/4/8/16 s backoff + jitter < 250 ms
        });
        afterEach(() => {
            vi.useRealTimers();
        });

        /**
         * Run fake time until the promise settles. Also yields to the real event
         * loop, since the cache key's SHA-256 (WebCrypto) resolves in real time.
         */
        async function settle<T>(promise: Promise<T>): Promise<T> {
            let done = false;
            promise.then(() => { done = true; }, () => { done = true; });
            while (!done) {
                await vi.advanceTimersByTimeAsync(100);
                await new Promise(resolve => setImmediate(resolve));
            }
            return promise;
        }

        /** fetch mock that records the (fake) time of every call */
        function timedFetch(respond: (call: number, input: string | URL | Request) => Promise<Response>) {
            const at: number[] = [];
            const fetchMock = vi.fn(async (input: string | URL | Request) => {
                at.push(Date.now());
                return respond(at.length, input);
            });
            vi.stubGlobal('fetch', fetchMock);
            return { fetchMock, at };
        }
        const tooMany = (retryAfter?: string) => new Response('slow down', {
            status: 429, statusText: 'Too Many Requests', headers: retryAfter ? { 'Retry-After': retryAfter } : {},
        });

        it('429 twice then 200 → zero fallback cells, backoff 1 s then 2 s (+ jitter < 250 ms)', async () => {
            const ok = mockOsrm();
            const { at } = timedFetch((call, input) => (call <= 2 ? Promise.resolve(tooMany()) : ok(input)));
            const pending = fetchWalkingDistanceMatrix(candidates.slice(0, 2), pois.slice(0, 3));
            const result = await settle(pending);

            expect(result.fallbackCellCount).toBe(0);
            expect(at).toHaveLength(3);
            expect(at[1] - at[0]).toBeGreaterThanOrEqual(1000);
            expect(at[1] - at[0]).toBeLessThan(1250);
            expect(at[2] - at[1]).toBeGreaterThanOrEqual(2000);
            expect(at[2] - at[1]).toBeLessThan(2250);
        });

        it('a network error (fetch TypeError) is retried like a timeout', async () => {
            const ok = mockOsrm();
            const { at } = timedFetch((call, input) => (call === 1 ? Promise.reject(new TypeError('fetch failed')) : ok(input)));
            const result = await settle(fetchWalkingDistanceMatrix(candidates.slice(0, 2), pois.slice(0, 3)));

            expect(result.fallbackCellCount).toBe(0);
            expect(at).toHaveLength(2);
            expect(at[1] - at[0]).toBeGreaterThanOrEqual(1000);
        });

        it('a chunk that fails every retry falls back alone; the remaining chunks are still requested', async () => {
            const ok = mockOsrm();
            let doomed: string | null = null;
            const { fetchMock } = timedFetch((_call, input) => {
                doomed ??= String(input);
                return String(input) === doomed ? Promise.reject(new TypeError('fetch failed')) : ok(input);
            });
            const result = await settle(fetchWalkingDistanceMatrix(candidates, pois, { cutoffMeters: 600, maxTableSize: 10 }));

            const urls = fetchMock.mock.calls.map(([u]) => String(u));
            expect(urls.filter(u => u === doomed)).toHaveLength(6); // first try + 5 retries
            expect(new Set(urls).size).toBeGreaterThan(1); // the other chunks were requested, not written off
            expect(result.fallbackCellCount).toBeGreaterThan(0);
            expect(result.fallbackCellCount).toBeLessThan(candidates.length * pois.length - result.skippedCellCount);
        });

        it('a 429 with Retry-After waits as long as the server asks', async () => {
            const ok = mockOsrm();
            const { at } = timedFetch((call, input) => (call === 1 ? Promise.resolve(tooMany('7')) : ok(input)));
            const pending = fetchWalkingDistanceMatrix(candidates.slice(0, 2), pois.slice(0, 3));
            const result = await settle(pending);

            expect(result.fallbackCellCount).toBe(0);
            expect(at[1] - at[0]).toBe(7000); // not the 1 s default, and no jitter
        });

        it('a Retry-After longer than the cap waits only OSRM_MAX_RETRY_AFTER_MS', async () => {
            const ok = mockOsrm();
            const { at } = timedFetch((call, input) => (call === 1 ? Promise.resolve(tooMany('600')) : ok(input)));
            const result = await settle(fetchWalkingDistanceMatrix(candidates.slice(0, 2), pois.slice(0, 3)));

            expect(result.fallbackCellCount).toBe(0);
            expect(OSRM_MAX_RETRY_AFTER_MS).toBe(60_000);
            expect(at[1] - at[0]).toBe(OSRM_MAX_RETRY_AFTER_MS);
        });

        it('falls back only after 5 retries (1, 2, 4, 8, 16 s + jitter)', async () => {
            const { at } = timedFetch(() => Promise.reject(new DOMException('timed out', 'TimeoutError')));
            const pending = fetchWalkingDistanceMatrix(candidates.slice(0, 1), pois.slice(0, 1));
            const result = await settle(pending);

            const waits = at.slice(1).map((t, i) => t - at[i]);
            expect(waits).toHaveLength(5);
            [1000, 2000, 4000, 8000, 16000].forEach((backoff, i) => {
                expect(waits[i]).toBeGreaterThanOrEqual(backoff);
                expect(waits[i]).toBeLessThan(backoff + 250);
            });
            expect(result.fallbackCellCount).toBe(1);
        });

        it('one request in flight, at least 1 s between the end of one and the start of the next', async () => {
            const ok = mockOsrm();
            let inFlight = 0;
            let maxInFlight = 0;
            const ended: number[] = [];
            const { at } = timedFetch(async (_call, input) => {
                maxInFlight = Math.max(maxInFlight, ++inFlight);
                await new Promise(resolve => setTimeout(resolve, 300)); // server takes 300 ms
                inFlight--;
                ended.push(Date.now());
                return ok(input);
            });
            const pending = fetchWalkingDistanceMatrix(candidates, pois, { cutoffMeters: 600, maxTableSize: 10 });
            const result = await settle(pending);

            expect(at.length).toBeGreaterThan(2);
            expect(maxInFlight).toBe(1);
            for (let k = 1; k < at.length; k++) expect(at[k] - ended[k - 1]).toBeGreaterThanOrEqual(1000);
            expect(result.fallbackCellCount).toBe(0);
        });
    });
});

// ---------------------------------------------------------------------------
// Gravity-SA fallback + elbow search
// ---------------------------------------------------------------------------

// The A→B route is ~2.2 km → N = max(75, ceil(2156 / 100)) = 75 candidates for both methods
describe('planStationsGravitySa', () => {
    it('fewer than 2 peaks → full Grid-SA fallback, with the reason recorded', async () => {
        vi.stubGlobal('fetch', mockOsrm());
        const pois = [poi(0, 100.505, 13.7502, 5)];
        const result = await planStationsGravitySa({ pointA: A, pointB: B, pois, stationCount: 5 });
        expect(result.diagnostics).toMatchObject({
            methodRequested: 'gravity-sa', methodUsed: 'grid-sa', gravityPeakCount: 1, gravityPeakFallback: true,
        });
        expect(result.diagnostics.fallbackReason).toMatch(/1 gravity-potential peak/);
        expect(result.stations).toHaveLength(5);
    });

    it('2..N−1 peaks → the peaks filled with evenly spaced positions up to N (gravity-sa+fill)', async () => {
        vi.stubGlobal('fetch', mockOsrm());
        // Two isolated POIs → two potential peaks, fewer than N = 75
        const pois = [poi(0, 100.505, 13.7502, 5), poi(1, 100.515, 13.7502, 5)];
        const result = await planStationsGravitySa({ pointA: A, pointB: B, pois, stationCount: 3 });
        expect(result.diagnostics).toMatchObject({
            methodUsed: 'gravity-sa+fill', gravityPeakCount: 2, fillCount: 73, gravityPeakFallback: false, candidateCount: 75,
        });
        expect(result.diagnostics.fallbackReason).toBeUndefined();
        expect(result.stations).toHaveLength(3);
    });

    it('N or more peaks → pure Gravity-SA, no fill', async () => {
        vi.stubGlobal('fetch', mockOsrm());
        // 10 POIs ~205 m apart along the route → 10 peaks; N capped at 10 by maxCandidates
        const pois = Array.from({ length: 10 }, (_, k) => poi(k, 100.502 + 0.0019 * k, 13.7502, 5));
        const result = await planStationsGravitySa({ pointA: A, pointB: B, pois, stationCount: 2, maxCandidates: 10 });
        expect(result.diagnostics).toMatchObject({
            methodUsed: 'gravity-sa', gravityPeakCount: 10, fillCount: 0, gravityPeakFallback: false, candidateCount: 10,
        });
        expect(result.diagnostics.fallbackReason).toBeUndefined();
    });
});

describe('findOptimalStationCountGridSa', () => {
    it('returns a non-decreasing scores array', async () => {
        vi.stubGlobal('fetch', mockOsrm());
        const result = await findOptimalStationCountGridSa({
            pointA: A, pointB: B, pois: routePOIs(20),
            maxStations: 6, coverageTarget: 2, nSeeds: 2, // unreachable target → all 6 p
        });
        expect(result.scores.length).toBeGreaterThan(1);
        for (let i = 1; i < result.scores.length; i++) {
            expect(result.scores[i]).toBeGreaterThanOrEqual(result.scores[i - 1]);
        }
        expect(result.diagnostics.noCoverage).toBe(false);
    });

    it('flags noCoverage when nothing is reachable', async () => {
        vi.stubGlobal('fetch', mockOsrm());
        const farPOI = poi(0, 101.5, 14.5); // ~150 km away
        const result = await findOptimalStationCountGridSa({ pointA: A, pointB: B, pois: [farPOI], maxStations: 4 });
        expect(result.optimalP).toBe(1);
        expect(result.scores).toEqual([0]);
        expect(result.coverages).toEqual([0]);
        expect(result.diagnostics.noCoverage).toBe(true);
        expect(result.diagnostics.coverableDemand).toBe(0);
    });
});
