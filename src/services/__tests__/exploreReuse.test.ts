/**
 * Explored-area reuse: when the corridor lies inside the explored area, its
 * POIs taken from the explored data equal a fresh corridor fetch.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Point } from '../../types';
import { explorePOIsFor, ringWithin, scanPOIs, scanWithExplored } from '../planner/scanArea';

/** A known route: an L through Bangkok, ~2.5 km */
const route: Point[] = [
    { lat: 13.7400, lng: 100.5300 }, { lat: 13.7450, lng: 100.5310 }, { lat: 13.7500, lng: 100.5320 },
    { lat: 13.7505, lng: 100.5400 }, { lat: 13.7510, lng: 100.5480 },
];
const rect = (s: number, w: number, n: number, e: number): Point[] =>
    [{ lat: s, lng: w }, { lat: s, lng: e }, { lat: n, lng: e }, { lat: n, lng: w }];
/** Explored areas: one well around the corridor, one covering only part of it */
const wide = rect(13.725, 100.515, 13.770, 100.565);
const partial = rect(13.735, 100.525, 13.748, 100.540);

type Item = { id: number, type: 'node' | 'way', lat: number, lon: number, name: string, tags: Record<string, string> };
/** The "OSM world": a grid of places around the route, every 5th a way that shares its id with a node */
const world: Item[] = [];
for (let lat = 13.722; lat <= 13.772; lat += 0.0013) {
    for (let lon = 100.512; lon <= 100.568; lon += 0.0017) {
        const id = world.length + 1;
        const tag = id % 3 === 0 ? { amenity: 'hospital' } : { amenity: 'school' };
        world.push({ id, type: 'node', lat, lon, name: `p${id}`, tags: tag });
        if (id % 5 === 0) world.push({ id, type: 'way', lat: lat + 0.0002, lon, name: `w${id}`, tags: { amenity: 'school' } });
    }
}

function inRing(p: { lat: number, lng: number }, ring: [number, number][]): boolean {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [ax, ay] = ring[i], [bx, by] = ring[j];
        if ((ay > p.lat) !== (by > p.lat) && p.lng < ((bx - ax) * (p.lat - ay)) / (by - ay) + ax) inside = !inside;
    }
    return inside;
}

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
    // The backend: the places inside the requested polygon, as Overpass would return them
    fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
        const body = JSON.parse(String(init.body)) as { polygon: [number, number][], limit: number };
        const items = world.filter(it => inRing({ lat: it.lat, lng: it.lon }, body.polygon));
        return new Response(JSON.stringify({
            areaKm2: 1, count: items.length, truncated: false, items, limit: body.limit, rawCount: items.length,
            rawTypeCounts: { node: items.filter(i => i.type === 'node').length, way: items.filter(i => i.type === 'way').length, relation: 0 },
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    });
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('localStorage', { getItem: () => null });
});
afterEach(() => vi.unstubAllGlobals());

describe('explored-area reuse', () => {
    it('a corridor inside the explored area: reused POIs = a fresh corridor fetch, without fetching', async () => {
        const explored = { ring: wide, pois: await scanPOIs({ kind: 'polygon', ring: wide }) };
        const corridor = { kind: 'corridor' as const, path: route };
        const fetched = await scanPOIs(corridor);
        fetchMock.mockClear();

        const result = await scanWithExplored(corridor, explored);
        expect(result.reused).toBe(true);
        expect(fetchMock).not.toHaveBeenCalled();
        expect(fetched.length).toBeGreaterThan(20);
        expect(result.pois).toEqual(fetched);
        // Same set by (OSM type, id), the de-duplication key
        const keys = (pois: typeof fetched) => pois.map(p => `${p.osmType}/${p.id}`).sort();
        expect(keys(result.pois)).toEqual(keys(fetched));
    });

    it('a corridor reaching outside the explored area is fetched normally', async () => {
        const explored = { ring: partial, pois: await scanPOIs({ kind: 'polygon', ring: partial }) };
        const corridor = { kind: 'corridor' as const, path: route };
        expect(explorePOIsFor(corridor, explored)).toBeNull();
        fetchMock.mockClear();
        const result = await scanWithExplored(corridor, explored);
        expect(result.reused).toBe(false);
        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(result.pois).toEqual(await scanPOIs(corridor));
    });

    it('no explored area (skipped): fetched normally', async () => {
        const result = await scanWithExplored({ kind: 'corridor', path: route }, null);
        expect(result.reused).toBe(false);
    });

    it('the explored area used as custom area gives its own POIs', async () => {
        const explored = { ring: wide, pois: await scanPOIs({ kind: 'polygon', ring: wide }) };
        expect(explorePOIsFor({ kind: 'polygon', ring: wide.slice() }, explored)).toBe(explored.pois);
        expect(explorePOIsFor({ kind: 'polygon', ring: partial }, explored)).toBeNull();
    });
});

describe('ringWithin', () => {
    it('inside, outside, overlapping', () => {
        expect(ringWithin(partial, wide)).toBe(true);
        expect(ringWithin(wide, partial)).toBe(false);
        expect(ringWithin(rect(13.74, 100.53, 13.80, 100.54), wide)).toBe(false);
    });
    it('every vertex inside a concave area is not enough when an edge leaves it', () => {
        // A U: the notch cuts into the area from the top
        const u: Point[] = [
            { lat: 0, lng: 0 }, { lat: 0, lng: 3 }, { lat: 3, lng: 3 }, { lat: 3, lng: 2 },
            { lat: 1, lng: 2 }, { lat: 1, lng: 1 }, { lat: 3, lng: 1 }, { lat: 3, lng: 0 },
        ];
        const bar = rect(2, 0.5, 2.5, 2.5); // its corners sit in the U's arms, its edges cross the notch
        expect(ringWithin(bar, u)).toBe(false);
        expect(ringWithin(rect(0.2, 0.2, 0.8, 2.8), u)).toBe(true);
    });
});
