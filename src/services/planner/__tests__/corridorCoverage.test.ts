/**
 * Planning POIs come from the area scanned in step 1, never a second fetch:
 * a corridor inside the area gives the same POIs as a direct corridor fetch;
 * a corridor partly outside still plans, with the area's POIs within 700 m.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Point, POI } from '../../../types';
import { scanPOIs } from '../scanArea';
import { filterPOIsNearPath } from '../../routeArea';
import { poiKey } from '../../../factory';
import { SCAN_CORRIDOR_METERS } from '../scanArea';
import { corridorLeavesArea, corridorPOIs, effectiveCorridorGeoJSON } from '../corridorCoverage';
import type { ScannedArea } from '../corridorCoverage';

/** A known route: an L through Bangkok, ~2.5 km */
const route: Point[] = [
    { lat: 13.7400, lng: 100.5300 }, { lat: 13.7450, lng: 100.5310 }, { lat: 13.7500, lng: 100.5320 },
    { lat: 13.7505, lng: 100.5400 }, { lat: 13.7510, lng: 100.5480 },
];
const rect = (s: number, w: number, n: number, e: number): Point[] =>
    [{ lat: s, lng: w }, { lat: s, lng: e }, { lat: n, lng: e }, { lat: n, lng: w }];
/** An area well around the corridor */
const wide = rect(13.725, 100.515, 13.770, 100.565);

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

/** An area holding the first leg of the route but not the eastern end */
const westOnly = rect(13.725, 100.515, 13.770, 100.545);
const keys = (pois: POI[]) => pois.map(poiKey).sort();
const scanArea = async (ring: Point[]): Promise<ScannedArea> => ({ ring, pois: await scanPOIs({ kind: 'polygon', ring }) });
const inRect = (p: POI, [sw, , ne]: Point[]) =>
    p.coordinates[1] > sw.lat && p.coordinates[1] < ne.lat && p.coordinates[0] > sw.lng && p.coordinates[0] < ne.lng;

describe('planning POIs from the scanned area', () => {
    it('a corridor fully inside the area: no extra fetch, the same POIs as a direct corridor fetch', async () => {
        const area = await scanArea(wide);
        const direct = await scanPOIs({ kind: 'corridor', path: route });
        fetchMock.mockClear();

        expect(corridorLeavesArea(area.ring, route)).toBe(false);
        const pois = corridorPOIs(area, route);
        expect(fetchMock).not.toHaveBeenCalled();
        expect(direct.length).toBeGreaterThan(20);
        expect(keys(pois)).toEqual(keys(direct));
    });

    it('a corridor partly outside: planning is allowed, no extra fetch, POIs = area POIs ∩ 700 m corridor', async () => {
        const area = await scanArea(westOnly);
        const direct = await scanPOIs({ kind: 'corridor', path: route });
        fetchMock.mockClear();

        expect(corridorLeavesArea(area.ring, route)).toBe(true);
        const pois = corridorPOIs(area, route);
        expect(fetchMock).not.toHaveBeenCalled();
        // The area's POIs within 700 m of the route, by the corridor's own filter
        expect(keys(pois)).toEqual(keys(filterPOIsNearPath(area.pois, route, SCAN_CORRIDOR_METERS)));
        // = the direct corridor fetch, limited to the drawn area: places outside it don't count
        expect(keys(pois)).toEqual(keys(direct.filter(p => inRect(p, westOnly))));
        expect(pois.length).toBeGreaterThan(0);
        expect(pois.length).toBeLessThan(direct.length);
    });

    it('a changed route takes its POIs from the same scan, without fetching again', async () => {
        const area = await scanArea(wide);
        const route2 = route.map(p => ({ lat: p.lat + 0.005, lng: p.lng }));
        const direct2 = await scanPOIs({ kind: 'corridor', path: route2 });
        fetchMock.mockClear();
        expect(keys(corridorPOIs(area, route))).not.toEqual(keys(corridorPOIs(area, route2)));
        expect(keys(corridorPOIs(area, route2))).toEqual(keys(direct2));
        expect(fetchMock).not.toHaveBeenCalled();
    });
});

describe('effective zone on the map', () => {
    it('is the corridor clipped to the area: whole inside it, cut where it leaves it', async () => {
        const lngs = (ring: Point[] | null) => {
            const feature = effectiveCorridorGeoJSON(ring, route)!;
            const rings = feature.geometry.type === 'Polygon' ? [feature.geometry.coordinates[0]] : feature.geometry.coordinates.map(p => p[0]);
            return rings.flat().map(([lng]) => lng);
        };
        // Inside a wide area: nothing is cut (it reaches east of the route's end)
        expect(Math.max(...lngs(wide))).toBeGreaterThan(100.548);
        // Partly outside: nothing east of the area's edge
        expect(Math.max(...lngs(westOnly))).toBeLessThanOrEqual(100.545 + 1e-9);
        // Without an area: the whole corridor
        expect(Math.max(...lngs(null))).toBeGreaterThan(100.548);
    });
});
