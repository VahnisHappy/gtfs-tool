import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Point, POI } from '../../types';
import { filterPOIsNearPath, routeBufferGeoJSON, routeQueryRing } from '../routeArea';
import { SCAN_CORRIDOR_METERS, corridorGeoJSON, poisInCategories, scanPOIs, scanSourceFor } from '../scanArea';

/** A known route: an L through Bangkok, ~2.5 km */
const route: Point[] = [
    { lat: 13.7400, lng: 100.5300 }, { lat: 13.7450, lng: 100.5310 }, { lat: 13.7500, lng: 100.5320 },
    { lat: 13.7505, lng: 100.5400 }, { lat: 13.7510, lng: 100.5480 },
];
const poi = (id: string, lat: number, lng: number, categoryLabel = 'food'): POI =>
    ({ id, name: id, categoryLabel, coordinates: [lng, lat], weight: 1 });

describe('scan area: route corridor', () => {
    it('is the experiments\' 700 m POI buffer (experiments/config.json poiAreaBufferM)', () => {
        const config = JSON.parse(readFileSync(new URL('../../../experiments/config.json', import.meta.url), 'utf8'));
        expect(SCAN_CORRIDOR_METERS).toBe(700);
        expect(SCAN_CORRIDOR_METERS).toBe(config.poiAreaBufferM);
    });

    it('fetches exactly as the batch runner does: its query ring, then its 700 m filter', async () => {
        const found = [poi('near', 13.7460, 100.5330), poi('edge', 13.7505, 100.5400 + 0.0060), poi('far', 13.7700, 100.5600)];
        const rings: Point[][] = [];
        const pois = await scanPOIs({ kind: 'corridor', path: route }, async ring => { rings.push(ring); return found; });

        // batch/batchRunner.ts frozenPois: routeQueryRing(shape, bufferM) → filterPOIsNearPath(found, shape, bufferM)
        expect(rings).toEqual([routeQueryRing(route, 700)]);
        expect(pois).toEqual(filterPOIsNearPath(found, route, 700));
        expect(pois.map(p => p.id)).toEqual(['near', 'edge']);
    });

    it('is drawn as the same buffer as an imported route\'s POI area', () => {
        expect(corridorGeoJSON(route)).toEqual(routeBufferGeoJSON(route, 700));
    });
});

describe('scan area: which one is active', () => {
    const base = { scanArea: 'corridor' as const, scanRoute: null, polygonClosed: false, polygonVertices: [] };
    const square = [{ lat: 0, lng: 0 }, { lat: 0, lng: 1 }, { lat: 1, lng: 1 }];

    it('the corridor needs an accepted route', () => {
        expect(scanSourceFor(base)).toBeNull();
        expect(scanSourceFor({ ...base, scanRoute: route })).toEqual({ kind: 'corridor', path: route });
    });
    it('a custom area needs a finished polygon, and then replaces the corridor', () => {
        expect(scanSourceFor({ ...base, scanArea: 'custom', scanRoute: route, polygonVertices: square })).toBeNull();
        expect(scanSourceFor({ ...base, scanArea: 'custom', scanRoute: route, polygonVertices: square, polygonClosed: true }))
            .toEqual({ kind: 'polygon', ring: square });
    });
    it('a polygon is searched as drawn', async () => {
        const rings: Point[][] = [];
        await scanPOIs({ kind: 'polygon', ring: square }, async ring => { rings.push(ring); return []; });
        expect(rings).toEqual([square]);
    });
});

describe('scan area: categories', () => {
    it('keeps only the POIs of the chosen categories', () => {
        const pois = [poi('a', 0, 0, 'food'), poi('b', 0, 0, 'school'), poi('c', 0, 0, 'health')];
        expect(poisInCategories(pois, new Set(['school', 'health'])).map(p => p.id)).toEqual(['b', 'c']);
    });
});

describe('scan area: a changed route is scanned again', () => {
    it('refetches POIs for the new corridor and keeps the chosen categories', async () => {
        const { default: appSlice, acceptRoute, editRoute, openPlanner, selectRouteOption, setRouteOptions, setStationPlanRoutePath } = await import('../../store/slices/appSlice');
        type Action = Parameters<typeof appSlice.reducer>[1];
        const reduce = (state: ReturnType<typeof appSlice.reducer> | undefined, ...actions: Action[]) =>
            actions.reduce((s, a) => appSlice.reducer(s, a), state ?? appSlice.reducer(undefined, { type: 'init' }));
        const sourceOf = (s: ReturnType<typeof appSlice.reducer>) => scanSourceFor(s);

        const route2 = route.map(p => ({ lat: p.lat + 0.01, lng: p.lng }));
        const options = [{ path: route, distanceM: 2500, durationS: 300 }, { path: route2, distanceM: 2600, durationS: 320 }];
        // The fake POI search: what each corridor contains
        const searched: Point[][] = [];
        const search = async (ring: Point[]) => {
            searched.push(ring);
            return searched.length === 1
                ? [poi('cafe', 13.7460, 100.5330, 'food'), poi('school', 13.7470, 100.5320, 'school')]
                : [poi('school-2', 13.7560, 100.5320, 'school'), poi('clinic', 13.7600, 100.5410, 'health'), poi('noodles', 13.7550, 100.5310, 'food')];
        };
        const chosen = new Set(['school', 'health']); // the user's categories

        // Route 1 accepted → scanned
        let state = reduce(undefined, openPlanner(), setRouteOptions(options), acceptRoute());
        const first = sourceOf(state)!;
        expect(poisInCategories(await scanPOIs(first, search), chosen).map(p => p.id)).toEqual(['school']);

        // Planning re-sets the drawn path: same scan source, no refetch
        expect(sourceOf(reduce(state, setStationPlanRoutePath([...route])))).toEqual(first);
        expect(reduce(state, setStationPlanRoutePath([...route])).scanRoute).toBe(state.scanRoute);

        // The route changes (another suggestion, accepted): a new source → refetched around route 2
        state = reduce(state, editRoute());
        expect(sourceOf(state)).toBeNull(); // nothing scanned while the route is being changed
        state = reduce(state, selectRouteOption(1), acceptRoute());
        const second = sourceOf(state)!;
        expect(second).toEqual({ kind: 'corridor', path: route2 });
        const pois = await scanPOIs(second, search);
        expect(searched).toEqual([routeQueryRing(route, 700), routeQueryRing(route2, 700)]);
        // Same categories, applied to the new POIs
        expect(poisInCategories(pois, chosen).map(p => p.id)).toEqual(['school-2', 'clinic']);
    });
});
