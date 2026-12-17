/**
 * Walking distance matrix — candidates × POIs via the OSRM table service.
 *
 * Wraps osrmApi.table (api.ts) with:
 *   - Range cutoff: a pair whose straight-line distance exceeds cutoffMeters
 *     is never requested and its cell is Infinity. Walking distance is never
 *     shorter than the straight line, so such a pair is out of range for any
 *     pullRadius ≤ cutoffMeters. These cells are reported as skippedCellCount,
 *     not as fallback.
 *   - Chunking: consecutive candidates (they are in route order) are grouped
 *     into blocks, and each block requests only the POIs within cutoffMeters
 *     of at least one of its candidates. Each request carries at most
 *     VITE_OSRM_MAX_TABLE_SIZE coordinates (sources + destinations, default
 *     100 — match the server's --max-table-size), and blocks shrink further
 *     if a URL would exceed ~7000 characters (nginx's default limit is 8KB).
 *   - Rate limiting (the public OSRM server answers 429 when pushed): one
 *     request in flight, at least 1 s between the end of one request and
 *     the start of the next, plus a short pause after every chunk
 *     (VITE_OSRM_INTER_CHUNK_PAUSE_MS, default 300 ms), 15 s timeout.
 *     A network error, timeout, HTTP 429 or 5xx is retried up to 5 times,
 *     waiting 1, 2, 4, 8, 16 s plus up to 250 ms of random jitter — or, for
 *     a 429 with a Retry-After header, as long as the server asks (at most
 *     OSRM_MAX_RETRY_AFTER_MS = 60 s, no jitter). Only
 *     after every retry failed does that chunk fall back; the remaining
 *     chunks are still requested (and retried) on their own.
 *   - Snap distance: OSRM measures between snapped network points, so the
 *     snap offsets of both ends are added back (includeSnapDistance).
 *   - Fallback: null cells and failed chunks degrade to haversine × 1.3
 *     circuity factor. fallbackCellCount reports how many in-range cells did,
 *     for data-quality reporting.
 *   - Cache: finished matrices are kept in memory and in IndexedDB, keyed by
 *     OSRM server + cutoff + rounded candidate and POI coordinates, so
 *     re-planning the same route and POIs — also after a page reload — never
 *     re-fetches. Matrices with failed chunks are not cached, so an outage is
 *     retried next time.
 */

import type { Point, POI } from '../types';
import { ApiError, osrmApi } from './api';
import type { OsrmTableResponse } from './api';
import { haversine, poiToPoint } from '../factory';

const CIRCUITY_FACTOR = 1.3; // haversine → walking distance approximation
const OSRM_MAX_TABLE_SIZE: number = parseTableSize(import.meta.env.VITE_OSRM_MAX_TABLE_SIZE, 100);
const OSRM_MAX_URL_LENGTH = 7000;
const OSRM_TIMEOUT_MS = 15000;
const OSRM_CONCURRENCY = 1;
/** Minimum gap between the end of one request and the start of the next */
const OSRM_MIN_DELAY_MS = 1000;
/** Wait before each retry (network error / timeout / 429 without Retry-After / 5xx); its length is the retry count */
const OSRM_BACKOFF_MS = [1000, 2000, 4000, 8000, 16000];
/** Up to this much random jitter is added to each backoff wait */
const OSRM_BACKOFF_JITTER_MS = 250;
/** Pause after every chunk request, on top of OSRM_MIN_DELAY_MS */
const OSRM_INTER_CHUNK_PAUSE_MS: number = parseNonNegative(import.meta.env.VITE_OSRM_INTER_CHUNK_PAUSE_MS, 300);
/**
 * Upper bound on a server's Retry-After, so a bad header can't stall planning.
 * 60 s covers per-minute rate limits; with 5 retries a chunk falls back after
 * at most ~5 min instead of ~25 min, which matters in the interactive planner.
 */
export const OSRM_MAX_RETRY_AFTER_MS = 60 * 1000;
/** Matrices kept in memory (least recently used evicted first) */
const MATRIX_CACHE_SIZE = 16;
/** Matrices kept in IndexedDB (oldest evicted first) */
const IDB_CACHE_SIZE = 32;
const IDB_NAME = 'gtfs-tool-osrm-cache';
const IDB_STORE = 'matrices';
/** Coordinate rounding for the cache key (1e-6° ≈ 0.1 m) */
const CACHE_COORD_DECIMALS = 6;

function parseTableSize(raw: unknown, fallback: number): number {
    const n = Number(raw);
    // OSRM needs at least one source and one destination per request
    return Number.isFinite(n) && n >= 2 ? Math.floor(n) : fallback;
}

function parseNonNegative(raw: unknown, fallback: number): number {
    const n = Number(raw);
    return raw !== undefined && raw !== '' && Number.isFinite(n) && n >= 0 ? n : fallback;
}

/**
 * Row-major distance matrix: distMatrix[candidateIdx][poiIdx] = walking
 * distance in meters, Infinity when the pair is beyond the cutoff.
 */
export type DistanceMatrix = number[][];

export interface DistanceMatrixOptions {
    /**
     * Pairs farther apart than this in a straight line are not requested and
     * get Infinity. Pass at least the largest pullRadius the matrix will be
     * used with (default Infinity: request every pair).
     */
    cutoffMeters?: number;
    /** Max coordinates (sources + destinations) per request (default VITE_OSRM_MAX_TABLE_SIZE or 100) */
    maxTableSize?: number;
    /** Add OSRM snap offsets to each cell (default true) */
    includeSnapDistance?: boolean;
    timeoutMs?: number;
    /**
     * Fetch destinations [0, k) and [k, P) as two matrices (each cached on its
     * own) and merge their columns. The first block's cache key is that of a
     * matrix for those destinations alone, so a POI-only matrix already in the
     * cache is reused and only the remaining destinations are requested. OSRM
     * answers each pair independently, so the merge equals a single fetch.
     * Ignored unless 0 < k < P.
     */
    splitColumnsAt?: number;
    /** Requests finished (answered or given up on) of the total; not called for a cached matrix */
    onProgress?: (done: number, total: number) => void;
}

/**
 * Where a trailing block of 'residential' demand points starts (the POI +
 * residential snapshots list the POIs first), for splitColumnsAt; undefined
 * when there is no such block.
 */
export function residentialColumnSplit(pois: POI[]): number | undefined {
    const k = pois.findIndex(p => p.categoryLabel === 'residential');
    if (k <= 0 || pois.slice(k).some(p => p.categoryLabel !== 'residential')) return undefined;
    return k;
}

export type MatrixResult = {
    matrix: DistanceMatrix;
    /** In-range cells that used haversine × 1.3 instead of a network distance */
    fallbackCellCount: number;
    /** Cells beyond cutoffMeters, never requested (Infinity) */
    skippedCellCount: number;
};

/** One request: these candidates (sources) × these POIs (destinations) */
interface TableChunk {
    src: number[];
    dst: number[];
}

function fallbackDistance(candidate: Point, poi: POI): number {
    return haversine(candidate, poiToPoint(poi)) * CIRCUITY_FACTOR;
}

// ---------------------------------------------------------------------------
// Cache (memory + IndexedDB)
// ---------------------------------------------------------------------------

const matrixCache = new Map<string, MatrixResult>();

/** Where each matrix (or split block) came from, for run metadata: drained by takeMatrixLog */
export type MatrixBlockEvent = {
    rows: number,
    cols: number,
    source: 'memory' | 'store' | 'fetched' | 'merged',
    /** store: the persistent store's name; fetched: OSRM requests (chunks) and failed chunks */
    store?: string,
    chunks?: number,
    failedChunks?: number,
    fallbackCells: number,
};
const matrixLog: MatrixBlockEvent[] = [];
/** The matrix events since the last call (and clears them) */
export function takeMatrixLog(): MatrixBlockEvent[] {
    return matrixLog.splice(0);
}

/** SHA-256 of the full key (it can be tens of KB); the raw key if WebCrypto is unavailable */
async function matrixCacheKey(
    candidates: Point[],
    poiPoints: Point[],
    cutoffMeters: number,
    includeSnapDistance: boolean,
): Promise<string> {
    const coords = (points: Point[]) =>
        points.map(p => `${p.lng.toFixed(CACHE_COORD_DECIMALS)},${p.lat.toFixed(CACHE_COORD_DECIMALS)}`).join(';');
    const raw = `${osrmApi.baseUrl}|cutoff=${cutoffMeters}|snap=${includeSnapDistance}|${coords(candidates)}|${coords(poiPoints)}`;
    try {
        const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
        return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
    } catch {
        return raw;
    }
}

function rememberInMemory(key: string, result: MatrixResult): void {
    matrixCache.delete(key);
    matrixCache.set(key, result);
    if (matrixCache.size > MATRIX_CACHE_SIZE) {
        matrixCache.delete(matrixCache.keys().next().value!);
    }
}

let idbPromise: Promise<IDBDatabase | null> | null = null;

/** The cache database, or null where IndexedDB is unavailable or fails to open */
function openCacheDb(): Promise<IDBDatabase | null> {
    idbPromise ??= new Promise<IDBDatabase | null>(resolve => {
        try {
            if (typeof indexedDB === 'undefined') return resolve(null);
            const request = indexedDB.open(IDB_NAME, 1);
            request.onupgradeneeded = () => {
                const store = request.result.createObjectStore(IDB_STORE, { keyPath: 'key' });
                store.createIndex('savedAt', 'savedAt');
            };
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => resolve(null);
            request.onblocked = () => resolve(null);
        } catch {
            resolve(null);
        }
    });
    return idbPromise;
}

type StoredMatrix = { key: string; savedAt: number; result: MatrixResult };

async function idbGet(key: string): Promise<MatrixResult | null> {
    try {
        const db = await openCacheDb();
        if (!db) return null;
        return await new Promise<MatrixResult | null>(resolve => {
            const request = db.transaction(IDB_STORE, 'readonly').objectStore(IDB_STORE).get(key);
            request.onsuccess = () => resolve((request.result as StoredMatrix | undefined)?.result ?? null);
            request.onerror = () => resolve(null);
        });
    } catch {
        return null;
    }
}

/** Store a matrix and drop the oldest entries beyond IDB_CACHE_SIZE; failures are ignored */
async function idbPut(key: string, result: MatrixResult): Promise<void> {
    try {
        const db = await openCacheDb();
        if (!db) return;
        await new Promise<void>(resolve => {
            const tx = db.transaction(IDB_STORE, 'readwrite');
            const store = tx.objectStore(IDB_STORE);
            store.put({ key, savedAt: Date.now(), result } satisfies StoredMatrix);
            const countRequest = store.count();
            countRequest.onsuccess = () => {
                let excess = countRequest.result - IDB_CACHE_SIZE;
                if (excess <= 0) return;
                const cursorRequest = store.index('savedAt').openCursor();
                cursorRequest.onsuccess = () => {
                    const cursor = cursorRequest.result;
                    if (!cursor || excess-- <= 0) return;
                    cursor.delete();
                    cursor.continue();
                };
            };
            tx.oncomplete = () => resolve();
            tx.onerror = () => resolve();
            tx.onabort = () => resolve();
        });
    } catch {
        // Caching is best effort
    }
}

/** Persistent matrix cache behind the in-memory one: IndexedDB in the browser, files in Node (batch runs) */
export interface MatrixStore {
    /** Short label for logs */
    name: string;
    get(key: string): Promise<MatrixResult | null>;
    put(key: string, result: MatrixResult): Promise<void>;
    clear(): Promise<void>;
}

const indexedDbStore: MatrixStore = {
    name: 'IndexedDB',
    get: idbGet,
    put: idbPut,
    clear: idbClear,
};

let persistentStore: MatrixStore = indexedDbStore;

/** Replace the persistent cache (null → back to IndexedDB). Failures inside a store must not throw. */
export function setMatrixStore(store: MatrixStore | null): void {
    persistentStore = store ?? indexedDbStore;
}

/** Drop every cached matrix (tests, or after switching OSRM servers at runtime) */
export async function clearWalkingDistanceCache(): Promise<void> {
    matrixCache.clear();
    await persistentStore.clear();
}

async function idbClear(): Promise<void> {
    try {
        const db = await openCacheDb();
        if (!db) return;
        await new Promise<void>(resolve => {
            const tx = db.transaction(IDB_STORE, 'readwrite');
            tx.objectStore(IDB_STORE).clear();
            tx.oncomplete = () => resolve();
            tx.onerror = () => resolve();
            tx.onabort = () => resolve();
        });
    } catch {
        // Nothing cached
    }
}

// ---------------------------------------------------------------------------
// Chunk planning
// ---------------------------------------------------------------------------

/**
 * Split the in-range pairs into requests. Candidates that have POIs in range
 * are cut into consecutive blocks of `s`; each block requests the union of
 * its candidates' in-range POIs, split into slices of at most limit − s.
 * The block size with the fewest requests wins (ties: fewer cells fetched,
 * then smaller blocks).
 */
function blockChunks(inRange: number[][], P: number, limit: number): TableChunk[] {
    const active = inRange.map((pois, ci) => (pois.length > 0 ? ci : -1)).filter(ci => ci >= 0);
    if (active.length === 0) return [];
    const stamp = new Int32Array(P).fill(-1);

    /** Union of the in-range POIs of each block (ascending POI index) */
    const unionsFor = (s: number): { src: number[]; dst: number[] }[] => {
        const blocks: { src: number[]; dst: number[] }[] = [];
        for (let start = 0; start < active.length; start += s) {
            const src = active.slice(start, start + s);
            const dst: number[] = [];
            for (const ci of src) {
                for (const pi of inRange[ci]) {
                    if (stamp[pi] !== start) {
                        stamp[pi] = start;
                        dst.push(pi);
                    }
                }
            }
            dst.sort((a, b) => a - b);
            blocks.push({ src, dst });
        }
        stamp.fill(-1);
        return blocks;
    };

    let best: { s: number; requests: number; cells: number } | null = null;
    for (let s = 1; s <= Math.min(limit - 1, active.length); s++) {
        const d = limit - s;
        let requests = 0;
        let cells = 0;
        for (const block of unionsFor(s)) {
            requests += Math.ceil(block.dst.length / d);
            cells += block.src.length * block.dst.length;
        }
        if (!best || requests < best.requests || (requests === best.requests && cells < best.cells)) {
            best = { s, requests, cells };
        }
    }

    const chunks: TableChunk[] = [];
    const d = limit - best!.s;
    for (const block of unionsFor(best!.s)) {
        // Equal-sized destination slices rather than full ones plus a remainder
        const slices = Math.ceil(block.dst.length / d);
        const size = Math.ceil(block.dst.length / slices);
        for (let k = 0; k < block.dst.length; k += size) {
            chunks.push({ src: block.src, dst: block.dst.slice(k, k + size) });
        }
    }
    return chunks;
}

/**
 * Chunks of at most `maxTableSize` coordinates, shrinking the limit until
 * every URL fits within OSRM_MAX_URL_LENGTH.
 */
function planTableChunks(
    candidates: Point[],
    poiPoints: Point[],
    inRange: number[][],
    maxTableSize: number,
): TableChunk[] {
    let limit = Math.max(2, Math.floor(maxTableSize));
    for (;;) {
        const chunks = blockChunks(inRange, poiPoints.length, limit);
        const longestUrl = chunks.reduce((max, chunk) => Math.max(max, osrmApi.tableUrl(
            chunk.src.map(ci => candidates[ci]),
            chunk.dst.map(pi => poiPoints[pi]),
        ).length), 0);
        if (longestUrl <= OSRM_MAX_URL_LENGTH || limit <= 2) return chunks;
        limit = Math.max(2, Math.floor(limit * 0.75));
    }
}

// ---------------------------------------------------------------------------
// Requests
// ---------------------------------------------------------------------------

/** fetch() rejects with a TypeError on network failure and a DOMException on timeout */
function isNetworkFailure(err: unknown): boolean {
    return err instanceof TypeError || isTimeout(err);
}

function isTimeout(err: unknown): boolean {
    return err instanceof DOMException && (err.name === 'TimeoutError' || err.name === 'AbortError');
}

/** Worth retrying: a network error, a timeout, rate limiting, or a server error */
function isRetryable(err: unknown): boolean {
    return isNetworkFailure(err) || (err instanceof ApiError && (err.status === 429 || err.status >= 500));
}

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

/** Uniform random integer in [0, maxMs) — not Math.random, which planning keeps for its seeded PRNG */
function jitter(maxMs: number): number {
    if (maxMs <= 0) return 0;
    const word = new Uint32Array(1);
    crypto.getRandomValues(word);
    return Math.floor((word[0] / 2 ** 32) * maxMs);
}

type RequestPolicy = {
    concurrency: number;
    minDelayMs: number;
    backoffMs: number[];
    jitterMs: number;
    interChunkPauseMs: number;
};

const DEFAULT_POLICY: RequestPolicy = {
    concurrency: OSRM_CONCURRENCY,
    minDelayMs: OSRM_MIN_DELAY_MS,
    backoffMs: OSRM_BACKOFF_MS,
    jitterMs: OSRM_BACKOFF_JITTER_MS,
    interChunkPauseMs: OSRM_INTER_CHUNK_PAUSE_MS,
};
let policy: RequestPolicy = DEFAULT_POLICY;

/** Requests sent, retries made and chunks that fell back since load (batch runs report them) */
export type OsrmRequestStats = { requests: number; retries: number; failedChunks: number };
const requestStats: OsrmRequestStats = { requests: 0, retries: 0, failedChunks: 0 };
export function getOsrmRequestStats(): OsrmRequestStats {
    return { ...requestStats };
}

/** When the last OSRM request finished — shared by every matrix fetch in this page */
let lastRequestEndedAt = -Infinity;

/**
 * Tests only: override the request pacing (no arguments → the constants
 * above). The app never calls this.
 */
export function setOsrmRequestPolicyForTests(overrides: Partial<RequestPolicy> = {}): void {
    policy = { ...DEFAULT_POLICY, ...overrides };
    lastRequestEndedAt = -Infinity;
}

/** One paced request: waits until minDelayMs after the previous request ended */
async function pacedTable(
    sources: Point[],
    destinations: Point[],
    timeoutMs: number,
    minDelayMs: number,
): Promise<OsrmTableResponse> {
    const wait = lastRequestEndedAt + minDelayMs - performance.now();
    if (wait > 0) await sleep(wait);
    requestStats.requests++;
    try {
        return await osrmApi.table(sources, destinations, timeoutMs);
    } finally {
        lastRequestEndedAt = performance.now();
    }
}

/** Wait before retry `attempt`: the server's Retry-After for a 429, else the backoff list plus jitter */
function retryDelay(err: unknown, attempt: number, retryDelaysMs: number[], jitterMs: number): number {
    if (err instanceof ApiError && err.status === 429 && err.retryAfterMs !== undefined) {
        return Math.min(err.retryAfterMs, OSRM_MAX_RETRY_AFTER_MS);
    }
    return retryDelaysMs[attempt] + jitter(jitterMs);
}

async function tableWithRetry(
    sources: Point[],
    destinations: Point[],
    timeoutMs: number,
    minDelayMs: number,
    retryDelaysMs: number[],
    jitterMs: number,
    label: string,
): Promise<OsrmTableResponse> {
    for (let attempt = 0; ; attempt++) {
        try {
            return await pacedTable(sources, destinations, timeoutMs, minDelayMs);
        } catch (err) {
            if (attempt >= retryDelaysMs.length || !isRetryable(err)) throw err;
            const delay = retryDelay(err, attempt, retryDelaysMs, jitterMs);
            requestStats.retries++;
            console.warn(
                `[StationPlanner] OSRM ${label} failed (${err instanceof Error ? err.message : String(err)}), ` +
                `retry ${attempt + 1}/${retryDelaysMs.length} in ${delay} ms`,
            );
            await sleep(delay);
        }
    }
}

/**
 * Validate one OSRM table response and extract the S×D distances plus the
 * snap offsets of each source and destination (0 when missing).
 */
function parseTableResponse(
    body: OsrmTableResponse,
    S: number,
    D: number,
): { distances: (number | null)[][]; srcSnap: number[]; dstSnap: number[] } {
    if (body.code !== 'Ok') {
        throw new Error(`OSRM table returned code: ${body.code}`);
    }

    const distances = body.distances;
    if (!Array.isArray(distances) || distances.length !== S || distances.some(row => row?.length !== D)) {
        throw new Error(`OSRM distances shape mismatch: expected ${S}×${D}`);
    }

    const snapOf = (waypoints: Array<{ distance?: unknown }> | undefined, n: number): number[] =>
        Array.from({ length: n }, (_, i) => {
            const d = waypoints?.[i]?.distance;
            return typeof d === 'number' && Number.isFinite(d) ? d : 0;
        });

    return { distances, srcSnap: snapOf(body.sources, S), dstSnap: snapOf(body.destinations, D) };
}

/**
 * Fetch the walking-network distance matrix from the OSRM table service.
 * Candidates are sources, POIs are destinations; only pairs within
 * cutoffMeters are requested (see planTableChunks) and the rest are Infinity.
 *
 * Error handling (in-range cells only):
 *   - Individual null cells → per-cell haversine×1.3 fallback
 *   - Network error / timeout / HTTP 429 / 5xx → retried up to 5 times
 *     (1, 2, 4, 8, 16 s + jitter; a 429's Retry-After header takes precedence)
 *   - A chunk whose every retry failed, or with a non-retryable HTTP error /
 *     bad response → haversine×1.3 for that chunk only; the remaining chunks
 *     are still requested (strictNetwork callers reject the matrix when the
 *     fallback cells exceed their limit)
 *   - fallbackCellCount counts every fallback cell for data-quality reporting
 *
 * The returned matrix may be shared with the cache — treat it as read-only.
 */
export async function fetchWalkingDistanceMatrix(
    candidates: Point[],
    pois: POI[],
    options: DistanceMatrixOptions = {},
): Promise<MatrixResult> {
    const {
        cutoffMeters = Infinity,
        maxTableSize = OSRM_MAX_TABLE_SIZE,
        includeSnapDistance = true,
        timeoutMs = OSRM_TIMEOUT_MS,
    } = options;
    const { concurrency, minDelayMs, backoffMs: retryDelaysMs, jitterMs, interChunkPauseMs } = policy;
    const C = candidates.length;
    const P = pois.length;

    if (C === 0 || P === 0) {
        return { matrix: Array.from({ length: C }, () => new Array<number>(P).fill(0)), fallbackCellCount: 0, skippedCellCount: 0 };
    }

    const poiPoints = pois.map(poiToPoint);
    const cacheKey = await matrixCacheKey(candidates, poiPoints, cutoffMeters, includeSnapDistance);
    const cached = matrixCache.get(cacheKey);
    if (cached) {
        rememberInMemory(cacheKey, cached);
        matrixLog.push({ rows: C, cols: P, source: 'memory', fallbackCells: cached.fallbackCellCount });
        console.log(`[StationPlanner] OSRM matrix cache hit (memory): ${C}×${P}, fallback ${cached.fallbackCellCount} cells`);
        return cached;
    }
    const stored = await persistentStore.get(cacheKey);
    if (stored) {
        rememberInMemory(cacheKey, stored);
        matrixLog.push({ rows: C, cols: P, source: 'store', store: persistentStore.name, fallbackCells: stored.fallbackCellCount });
        console.log(`[StationPlanner] OSRM matrix cache hit (${persistentStore.name}): ${C}×${P}, fallback ${stored.fallbackCellCount} cells`);
        return stored;
    }

    const split = options.splitColumnsAt;
    if (split !== undefined && split > 0 && split < P) {
        const blockOptions = { ...options, splitColumnsAt: undefined };
        const head = await fetchWalkingDistanceMatrix(candidates, pois.slice(0, split), blockOptions);
        const tail = await fetchWalkingDistanceMatrix(candidates, pois.slice(split), blockOptions);
        const merged: MatrixResult = {
            matrix: head.matrix.map((row, c) => row.concat(tail.matrix[c])),
            fallbackCellCount: head.fallbackCellCount + tail.fallbackCellCount,
            skippedCellCount: head.skippedCellCount + tail.skippedCellCount,
        };
        matrixLog.push({ rows: C, cols: P, source: 'merged', fallbackCells: merged.fallbackCellCount });
        console.log(`[StationPlanner] OSRM matrix merged: ${C}×${split} + ${C}×${P - split} → ${C}×${P}, fallback ${merged.fallbackCellCount} cells`);
        // Memory only: the two blocks are persisted on their own (a failed block was not cached and is retried next time)
        rememberInMemory(cacheKey, merged);
        return merged;
    }

    const startedAt = performance.now();

    // Pairs beyond the cutoff stay Infinity and are never requested
    const matrix: DistanceMatrix = Array.from({ length: C }, () => new Array<number>(P).fill(Infinity));
    const inRange: number[][] = candidates.map(c => {
        const near: number[] = [];
        for (let pi = 0; pi < P; pi++) {
            if (haversine(c, poiPoints[pi]) <= cutoffMeters) near.push(pi);
        }
        return near;
    });
    const requestedPairs = inRange.reduce((n, near) => n + near.length, 0);
    const skippedCellCount = C * P - requestedPairs;

    const chunks = planTableChunks(candidates, poiPoints, inRange, maxTableSize);
    const fetchedCells = chunks.reduce((n, chunk) => n + chunk.src.length * chunk.dst.length, 0);
    console.log(
        `[StationPlanner] OSRM table: ${C * P} pairs, ${requestedPairs} requested, ${skippedCellCount} skipped ` +
        `(> ${cutoffMeters} m straight-line) in ${chunks.length} request(s) ` +
        `(${fetchedCells} cells, max ${maxTableSize} coordinates each, ${concurrency} in flight)`,
    );

    // Membership test for in-range cells (a block's request also covers some out-of-range pairs)
    const inRangeSets = inRange.map(near => new Set(near));
    let fallbackCellCount = 0;
    let failedChunks = 0;

    const fallBack = (chunk: TableChunk) => {
        for (const ci of chunk.src) {
            for (const pi of chunk.dst) {
                if (!inRangeSets[ci].has(pi)) continue;
                matrix[ci][pi] = fallbackDistance(candidates[ci], pois[pi]);
                fallbackCellCount++;
            }
        }
    };

    const runChunk = async (chunkIdx: number) => {
        const chunk = chunks[chunkIdx];
        const label = `chunk ${chunkIdx + 1}/${chunks.length}`;
        const chunkStartedAt = performance.now();
        try {
            const body = await tableWithRetry(
                chunk.src.map(ci => candidates[ci]),
                chunk.dst.map(pi => poiPoints[pi]),
                timeoutMs,
                minDelayMs,
                retryDelaysMs,
                jitterMs,
                label,
            );
            const { distances, srcSnap, dstSnap } = parseTableResponse(body, chunk.src.length, chunk.dst.length);
            chunk.src.forEach((ci, s) => {
                chunk.dst.forEach((pi, d) => {
                    if (!inRangeSets[ci].has(pi)) return;
                    const dist = distances[s][d];
                    if (dist === null || dist === undefined || !Number.isFinite(dist) || dist < 0) {
                        // Unreachable pair — haversine fallback
                        matrix[ci][pi] = fallbackDistance(candidates[ci], pois[pi]);
                        fallbackCellCount++;
                    } else {
                        matrix[ci][pi] = includeSnapDistance ? dist + srcSnap[s] + dstSnap[d] : dist;
                    }
                });
            });
            console.log(`[StationPlanner] OSRM ${label} ok (${Math.round(performance.now() - chunkStartedAt)} ms)`);
        } catch (err) {
            // Every retry failed (or the error is not retryable): only this chunk
            // falls back; the remaining chunks are still requested on their own
            failedChunks++;
            requestStats.failedChunks++;
            console.warn(
                `[StationPlanner] OSRM ${label} failed ` +
                `(${chunk.src.length} sources × ${chunk.dst.length} destinations). ` +
                `Using haversine × ${CIRCUITY_FACTOR} for this chunk.`,
                err,
            );
            fallBack(chunk);
        }
        if (interChunkPauseMs > 0) await sleep(interChunkPauseMs);
    };

    // At most `concurrency` requests in flight; each worker takes the next chunk
    let next = 0;
    let finished = 0;
    options.onProgress?.(0, chunks.length);
    const worker = async () => {
        while (next < chunks.length) {
            await runChunk(next++);
            options.onProgress?.(++finished, chunks.length);
        }
    };
    await Promise.all(Array.from({ length: Math.max(1, Math.min(concurrency, chunks.length)) }, worker));

    if (fallbackCellCount > 0) {
        const pct = ((fallbackCellCount / requestedPairs) * 100).toFixed(1);
        console.warn(
            `[StationPlanner] ${fallbackCellCount}/${requestedPairs} requested cells (${pct}%) ` +
            `used haversine×${CIRCUITY_FACTOR} fallback ` +
            `(${failedChunks}/${chunks.length} chunk(s) failed; the rest were null/unreachable pairs)`,
        );
    }

    console.log(
        `[StationPlanner] OSRM matrix done: ${C}×${P} in ${((performance.now() - startedAt) / 1000).toFixed(2)} s — ` +
        `${C * P} pairs, ${requestedPairs} requested, ${skippedCellCount} skipped, ${chunks.length} chunk(s), ` +
        `fallback ${fallbackCellCount} cells`,
    );

    const result: MatrixResult = { matrix, fallbackCellCount, skippedCellCount };
    matrixLog.push({ rows: C, cols: P, source: 'fetched', chunks: chunks.length, failedChunks, fallbackCells: fallbackCellCount });
    if (failedChunks === 0) {
        rememberInMemory(cacheKey, result);
        await persistentStore.put(cacheKey, result);
    }
    return result;
}
