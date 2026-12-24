/**
 * The planner's POI scan and the batch runner fetch the same way: the
 * corridor of a route gives the batch runner's POI set for that route and
 * the 700 m buffer, de-duplicated by (OSM type, id), and a response that hits
 * the limit is an error, never a cut list.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Point } from '../../types';
import { frozenPois } from '../../batch/batchRunner';
import type { BatchRoute } from '../../batch/gtfsZip';
import { BATCH_POI_LIMIT, PoiTruncatedError } from '../poiSearch';
import { SCAN_CORRIDOR_METERS, scanFailure, scanPOIs } from '../planner/scanArea';

/** A known route: an L through Bangkok, ~2.5 km */
const shape: Point[] = [
    { lat: 13.7400, lng: 100.5300 }, { lat: 13.7450, lng: 100.5310 }, { lat: 13.7500, lng: 100.5320 },
    { lat: 13.7505, lng: 100.5400 }, { lat: 13.7510, lng: 100.5480 },
];
const route: BatchRoute = {
    name: 'test-route', routeId: 'r1', shortName: '1', directionId: '0', tripId: 't1', shapeId: 's1',
    agencyName: null, shape, visits: [],
};

type Item = { id: number, type: 'node' | 'way' | 'relation', lat: number, lon: number, name: string, tags: Record<string, string> };
const item = (type: Item['type'], id: number, lat: number, lon: number, tag = 'amenity=school'): Item => {
    const [k, v] = tag.split('=');
    return { id, type, lat, lon, name: `${type}${id}`, tags: { [k]: v } };
};
/** Overpass elements in the query ring: near and far, repeats, a node and a way sharing id 42, an unknown tag */
const items: Item[] = [
    item('node', 42, 13.7460, 100.5330),
    item('way', 42, 13.7470, 100.5325, 'amenity=hospital'),
    item('node', 42, 13.7460, 100.5330),            // the same node again
    item('node', 7, 13.7504, 100.5440, 'amenity=hospital'),
    item('node', 8, 13.7700, 100.5600),             // > 700 m from the route
    item('relation', 9, 13.7505, 100.5402),
    item('node', 10, 13.7480, 100.5318, 'amenity=bench'), // no category
];

let backend: { truncated: boolean, rawCount?: number };
let fetchMock: ReturnType<typeof vi.fn>;
let root: string;

beforeEach(() => {
    backend = { truncated: false };
    fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
        init.signal?.throwIfAborted();
        const body = JSON.parse(String(init.body));
        const rawCount = backend.rawCount ?? items.length;
        return new Response(JSON.stringify({
            areaKm2: 3, count: items.length, truncated: backend.truncated, items,
            limit: body.limit, rawCount, rawTypeCounts: { node: 5, way: 1, relation: 1 },
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    });
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('localStorage', { getItem: () => null }); // authFetch reads the token from it
    root = mkdtempSync(join(tmpdir(), 'poi-scan-'));
});

afterEach(() => {
    vi.unstubAllGlobals();
    rmSync(root, { recursive: true, force: true });
});

describe('planner POI scan = batch POI fetch', () => {
    it('the corridor gives the batch runner\'s POI set for the same route and 700 m buffer', async () => {
        const batch = await frozenPois(root, route, 'poi', 700, () => undefined);
        const corridor = await scanPOIs({ kind: 'corridor', path: shape });

        expect(SCAN_CORRIDOR_METERS).toBe(700);
        expect(corridor).toEqual(batch.pois);
        // The same request: the batch limit, the same query ring
        expect(fetchMock).toHaveBeenCalledTimes(2);
        const [batchBody, scanBody] = fetchMock.mock.calls.map(c => JSON.parse(String(c[1].body)));
        // The batch runner sends fresh: false explicitly; the scan leaves it out (the backend reads both as "use the cache")
        expect(batchBody.fresh).toBe(false);
        expect(scanBody).toEqual({ ...batchBody, fresh: undefined });
        expect(scanBody.limit).toBe(BATCH_POI_LIMIT);
        expect(scanBody).not.toHaveProperty('signal');
    });

    it('de-duplicates by (OSM type, id): a node and a way sharing an id both stay, a repeat goes', async () => {
        const pois = await scanPOIs({ kind: 'corridor', path: shape });
        expect(pois.map(p => `${p.osmType}/${p.id}`)).toEqual(['node/42', 'way/42', 'node/7', 'relation/9']);
    });

    it('a response that reaches the limit is an error with the user message, for corridors and custom areas', async () => {
        backend = { truncated: true, rawCount: BATCH_POI_LIMIT + 1 };
        for (const source of [{ kind: 'corridor' as const, path: shape }, { kind: 'polygon' as const, ring: shape.slice(0, 4) }]) {
            const err = await scanPOIs(source).catch(e => e);
            expect(err).toBeInstanceOf(PoiTruncatedError);
            expect(scanFailure(err)).toEqual({ kind: 'truncated', message: 'too many places in this area to load completely' });
        }
        // rawCount at the limit counts as cut even if the flag isn't set
        backend = { truncated: false, rawCount: BATCH_POI_LIMIT };
        await expect(scanPOIs({ kind: 'corridor', path: shape })).rejects.toBeInstanceOf(PoiTruncatedError);
    });

    it('passes the cancel signal to the request; cancel and timeout get their own messages', async () => {
        const controller = new AbortController();
        controller.abort('cancelled');
        const err = await scanPOIs({ kind: 'corridor', path: shape }, undefined, controller.signal).catch(e => e);
        expect(fetchMock.mock.calls[0][1].signal).toBe(controller.signal);
        expect(scanFailure(err, 'cancelled')).toEqual({ kind: 'cancelled', message: 'POI search cancelled' });
        expect(scanFailure(err, 'timeout')).toEqual({ kind: 'timeout', message: 'the POI search took longer than 3 minutes and was stopped' });
        expect(scanFailure(new Error('Overpass API failed after 6 attempts'))).toEqual({ kind: 'failed', message: 'Overpass API failed after 6 attempts' });
    });
});
