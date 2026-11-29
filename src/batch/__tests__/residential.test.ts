import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    aggregateResidential, buildResidentialSnapshot, fetchBuildingsComplete, isResidentialBuilding, RESIDENTIAL_LIMIT, splitShape,
} from '../residential';
import type { Building } from '../residential';

// ~5.9 km straight east–west route at 60° N
const shape = Array.from({ length: 60 }, (_, i) => ({ lat: 60, lng: 24.9 + i * 0.0018 }));

type Body = { polygon: [number, number][], filters: { key: string, values: string[] }[], limit: number, endpoint?: string };
function response(n: number, offset = 0, extra: Record<string, unknown> = {}) {
    const items = Array.from({ length: n }, (_, i) => ({
        id: offset + i, type: 'way', lat: 60, lon: 24.95, name: '', tags: { building: i % 2 ? 'yes' : 'garage' },
    }));
    return {
        areaKm2: 1, count: n, truncated: false, items, limit: RESIDENTIAL_LIMIT, rawCount: n,
        rawTypeCounts: { node: 0, way: n, relation: 0 },
        source: { endpoint: 'https://ep', fetchedAt: 't', timestampOsmBase: '2026-11-29T00:00:00Z', fromCache: false }, ...extra,
    };
}
let bodies: Body[] = [];
function serve(...replies: (object | number)[]) {
    let k = 0;
    vi.stubGlobal('fetch', vi.fn(async (_url: unknown, init?: RequestInit) => {
        bodies.push(JSON.parse(String(init?.body)));
        const r = replies[Math.min(k++, replies.length - 1)];
        // the backend answers an unavailable Overpass with a JSON 503 (PoiController)
        return typeof r === 'number' ? new Response(JSON.stringify({ statusCode: r, message: 'Overpass unavailable' }), { status: r }) : new Response(JSON.stringify(r), { status: 200 });
    }));
}
const fast = { attempt: { sleep: async () => {}, retries: 1 } };

beforeEach(() => {
    bodies = [];
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} });
    vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => vi.unstubAllGlobals());

describe('residential definition B', () => {
    it('keeps yes, tagged residential and unlisted values; drops the exclude list exactly', () => {
        for (const v of ['yes', 'house', 'apartments', 'cabin', 'block']) expect(isResidentialBuilding(v)).toBe(true);
        for (const v of ['garage', 'no', 'retail', 'toilets', 'police', 'allotment_house', 'yes;church']) expect(isResidentialBuilding(v)).toBe(false);
        expect(isResidentialBuilding('Garage')).toBe(true); // exact, case-sensitive match
    });
});

describe('fetchBuildingsComplete', () => {
    it('one whole-route query for building=* with limit 100000 and the pinned endpoint', async () => {
        serve(response(10));
        const res = await fetchBuildingsComplete(shape, 700, { endpoint: 'https://ep', ...fast });
        expect(res.mode).toBe('whole route');
        expect(bodies).toHaveLength(1);
        expect(bodies[0]).toMatchObject({ filters: [{ key: 'building', values: ['*'] }], limit: RESIDENTIAL_LIMIT, endpoint: 'https://ep', fresh: true });
        expect(res.buildings).toHaveLength(10);
    });

    it('a truncated whole-route answer is split into segments, merged by (type, id)', async () => {
        // whole route reaches the limit → 3 segments (6 km / 2 km); segments 1 and 2 overlap on ids 5..9
        serve(response(0, 0, { rawCount: RESIDENTIAL_LIMIT, truncated: true }), response(10, 0), response(10, 5), response(3, 100));
        const res = await fetchBuildingsComplete(shape, 700, { endpoint: 'https://ep', ...fast });
        expect(res.mode).toBe('segments');
        expect(res.queries.map(q => q.part)).toEqual(['segment 1/3', 'segment 2/3', 'segment 3/3']);
        expect(res.duplicates).toBe(5);
        expect(res.buildings).toHaveLength(18);
        expect(res.wholeRouteFailure).toMatch(/100000 elements/);
    });

    it('fails the route when a segment is truncated or keeps failing', async () => {
        serve(503, 503, response(0, 0, { rawCount: RESIDENTIAL_LIMIT, truncated: true }));
        await expect(fetchBuildingsComplete(shape, 700, fast)).rejects.toThrow(/segment 1\/3.*100000 elements/);
        bodies = [];
        serve(503);
        await expect(fetchBuildingsComplete(shape, 700, fast)).rejects.toThrow(/residential fetch failed at segment 1\/3/);
    });

    it('fails at once (no split, no retry) when the backend does not confirm the limit, another endpoint answered, or the code throws', async () => {
        serve(response(3, 0, { limit: 1000 }));
        await expect(fetchBuildingsComplete(shape, 700, fast)).rejects.toThrow(/^backend did not confirm limit/);
        serve(response(3, 0, { source: { endpoint: 'https://other' } }));
        await expect(fetchBuildingsComplete(shape, 700, { endpoint: 'https://ep', ...fast })).rejects.toThrow(/^whole route: answered by https:\/\/other/);
        expect(bodies).toHaveLength(2);
        vi.stubGlobal('localStorage', undefined);
        await expect(fetchBuildingsComplete(shape, 700, fast)).rejects.toThrow(/getItem/);
        expect(bodies).toHaveLength(2);
    });

    it('splitShape covers the whole chainage', () => {
        const segs = splitShape(shape, 2000);
        expect(segs).toHaveLength(3);
        expect(segs[0][0]).toEqual(shape[0]);
        expect(segs[2][segs[2].length - 1].lng).toBeCloseTo(shape[shape.length - 1].lng, 9);
    });
});

describe('aggregation and snapshot', () => {
    const poiSnap = {
        snapshotDate: 's', demandMode: 'poi', poiAreaBufferM: 700, count: 2,
        overpass: { endpoint: 'https://ep', fetchedAt: 'f', timestampOsmBase: 'b', fromCache: false },
        fetch: { limit: 100000, rawCount: 2, rawTypeCounts: { node: 2, way: 0, relation: 0 }, truncated: false },
        pois: [
            { id: '1', osmType: 'node', name: 'Café "Ö"', categoryLabel: 'sustenance', coordinates: [24.95, 60.0001], weight: 1 },
            { id: '2', name: '', categoryLabel: 'education', coordinates: [24.951, 60.0002], weight: 1 },
        ],
    };
    const poiText = JSON.stringify(poiSnap, null, 1);
    const b = (id: number, lat: number, lon: number, building = 'yes'): Building => ({ type: 'way', id, lat, lon, building });

    it('50 m cells at the centroid of their buildings with the building count', () => {
        const cells = aggregateResidential([{ lat: 60, lon: 24.95 }, { lat: 60.0001, lon: 24.9501 }, { lat: 60.01, lon: 24.95 }], 50, 60);
        expect(cells.map(c => c.buildings).sort()).toEqual([1, 2]);
        const two = cells.find(c => c.buildings === 2)!;
        expect(two.lat).toBeCloseTo(60.00005, 9);
        expect(two.lon).toBeCloseTo(24.95005, 9);
    });

    it('POIs byte-identical, residential weight = POI weight, excluded values counted', () => {
        const near = [b(1, 60, 24.95), b(2, 60.0001, 24.9501), b(3, 60.01, 24.95, 'house'), b(4, 60, 24.96, 'garage')];
        const fetched = { mode: 'whole route' as const, segmentM: null, queries: [{ part: 'whole route', rawCount: 4, rawTypeCounts: { node: 0, way: 4, relation: 0 }, timestampOsmBase: 'B', endpoint: 'https://ep', fetchedAt: 'f', fromCache: false }], duplicates: 0, wholeRouteFailure: null, rawCount: 4 };
        const snap = buildResidentialSnapshot({ poiText, poiFrom: 'frozen_v5/x/pois_poi.json', fetched, near, shape, bufferM: 700 });
        const out = JSON.parse(snap.text);
        const body = poiText.slice(poiText.indexOf('"pois": ['), poiText.lastIndexOf('\n ]'));
        expect(snap.text.includes(body)).toBe(true);
        expect(out.pois.slice(0, 2)).toEqual(poiSnap.pois);
        const res = out.pois.slice(2);
        expect(res.every((p: { categoryLabel: string }) => p.categoryLabel === 'residential')).toBe(true);
        expect(res.reduce((s: number, p: { weight: number }) => s + p.weight, 0)).toBeCloseTo(2, 12);
        expect(out.fetch.poi).toEqual(poiSnap.fetch);
        expect(out.fetch.residential).toMatchObject({
            truncated: false, residentialBuildings: 3, residentialPoints: 2, weightFactor: 2 / 3, excludedByValue: { garage: 1 },
            aggregation: { cellM: 100 }, timestampOsmBase: 'B',
        });
        expect(out.fetch.residential.residentialWeightShare).toBeCloseTo(0.5, 12);
        expect(out.demandMode).toBe('poi+res');
        // building → representative point: the pair 1–2 share a cell (each ~6 m from its centroid), 3 is alone (0 m)
        const dist = out.fetch.residential.aggregation.buildingToPointDistance;
        expect(dist.n).toBe(3);
        expect(dist.max_m).toBeGreaterThan(5);
        expect(dist.max_m).toBeLessThan(7);
        expect(dist.mean_m).toBeCloseTo((2 * dist.max_m) / 3, 3);
    });

    it('refuses a truncated POI snapshot', () => {
        const bad = JSON.stringify({ ...poiSnap, fetch: { ...poiSnap.fetch, truncated: true } }, null, 1);
        const fetched = { mode: 'whole route' as const, segmentM: null, queries: [], duplicates: 0, wholeRouteFailure: null, rawCount: 1 };
        expect(() => buildResidentialSnapshot({ poiText: bad, poiFrom: 'p', fetched, near: [b(1, 60, 24.95)], shape, bufferM: 700 })).toThrow(/truncated/);
    });
});
