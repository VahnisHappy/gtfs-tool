import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Point, RouteOption } from '../../../types';

vi.mock('../../api', () => ({ geoApi: { route: vi.fn() } }));

import { geoApi } from '../../api';
import type { OsrmRouteResponse } from '../../api';
import { insertViaPoint, routeThrough, suggestRoutes } from '../routeSuggestion';
import appSlice, {
    acceptRoute,
    editRoute,
    resetAdjustRoute,
    selectRouteOption,
    setAdjustedRoutePath,
    setRouteOptions,
    setStationPlanPointA,
    setStationPlanPointB,
    setViaPoints,
    startAdjustRoute,
} from '../../../store/slices/appSlice';

const A: Point = { lat: 13.75, lng: 100.50 };
const B: Point = { lat: 13.75, lng: 100.52 };

/** OSRM route whose geometry is [lng, lat] pairs */
const osrmRoute = (coords: [number, number][], distance: number) => ({
    geometry: { type: 'LineString' as const, coordinates: coords }, legs: [], distance, duration: distance / 10,
});
const response = (...routes: ReturnType<typeof osrmRoute>[]): OsrmRouteResponse => ({ code: 'Ok', routes });

beforeEach(() => {
    vi.mocked(geoApi.route).mockReset();
});

describe('suggestRoutes', () => {
    it('asks for alternatives and returns up to 3 routes as {lat, lng} paths', async () => {
        vi.mocked(geoApi.route).mockResolvedValue(response(
            osrmRoute([[100.50, 13.75], [100.52, 13.75]], 2200),
            osrmRoute([[100.50, 13.75], [100.51, 13.76], [100.52, 13.75]], 2600),
            osrmRoute([[100.50, 13.75], [100.51, 13.74], [100.52, 13.75]], 2700),
            osrmRoute([[100.50, 13.75], [100.53, 13.77], [100.52, 13.75]], 4000),
        ));
        const options = await suggestRoutes(A, B);

        expect(geoApi.route).toHaveBeenCalledWith([100.50, 13.75], [100.52, 13.75], { alternatives: 3 });
        expect(options).toHaveLength(3);
        expect(options[1].path[1]).toEqual({ lat: 13.76, lng: 100.51 }); // not swapped
        expect(options.map(o => o.distanceM)).toEqual([2200, 2600, 2700]);
    });

    it('no route → a clear error', async () => {
        vi.mocked(geoApi.route).mockResolvedValue(response());
        await expect(suggestRoutes(A, B)).rejects.toThrow(/No route found between A and B/);
    });
});

describe('routeThrough', () => {
    it('routes A → via… → B in order, without alternatives', async () => {
        vi.mocked(geoApi.route).mockResolvedValue(response(osrmRoute([[100.50, 13.75], [100.51, 13.76], [100.52, 13.75]], 2600)));
        const via = [{ lat: 13.76, lng: 100.51 }];
        const option = await routeThrough(A, via, B);
        expect(geoApi.route).toHaveBeenCalledWith([100.50, 13.75], [100.52, 13.75], { via: [[100.51, 13.76]] });
        expect(option.path).toHaveLength(3);
    });
});

describe('insertViaPoint', () => {
    it('puts a new via point in the leg where it adds the least detour', () => {
        const v1 = { lat: 13.75, lng: 100.505 };
        const v2 = { lat: 13.75, lng: 100.515 };
        // Between v1 and v2 → middle
        expect(insertViaPoint(A, [v1, v2], B, { lat: 13.751, lng: 100.51 })).toEqual([v1, { lat: 13.751, lng: 100.51 }, v2]);
        // Near A → first
        expect(insertViaPoint(A, [v1, v2], B, { lat: 13.751, lng: 100.501 })[0]).toEqual({ lat: 13.751, lng: 100.501 });
        // Near B → last
        expect(insertViaPoint(A, [v1, v2], B, { lat: 13.751, lng: 100.519 })[2]).toEqual({ lat: 13.751, lng: 100.519 });
    });
});

describe('route review state', () => {
    const options: RouteOption[] = [
        { path: [A, B], distanceM: 2200, durationS: 220 },
        { path: [A, { lat: 13.76, lng: 100.51 }, B], distanceM: 2600, durationS: 260 },
    ];
    const reduce = (...actions: Parameters<typeof appSlice.reducer>[1][]) =>
        actions.reduce(appSlice.reducer, appSlice.reducer(undefined, { type: '@@init' }));

    it('suggest → pick alternative → accept: the map path is the picked route', () => {
        const state = reduce(setStationPlanPointA(A), setStationPlanPointB(B), setRouteOptions(options), selectRouteOption(1), acceptRoute());
        expect(state.routeReview).toBe('accepted');
        expect(state.stationPlanRoutePath).toBe(options[1].path);
    });

    it('a route is not accepted until the user accepts it', () => {
        expect(reduce(setRouteOptions(options)).routeReview).toBe('review');
    });

    it('adjust → via points → accept; back to suggestions drops the via points', () => {
        const via = [{ lat: 13.76, lng: 100.51 }];
        const rerouted = [A, via[0], B];
        let state = reduce(setRouteOptions(options), startAdjustRoute(), setViaPoints(via), setAdjustedRoutePath(rerouted));
        expect(state.mode).toBe('addVia');
        state = appSlice.reducer(state, acceptRoute());
        expect(state.routeReview).toBe('accepted');
        expect(state.viaPoints).toEqual(via);
        expect(state.stationPlanRoutePath).toBe(rerouted);

        state = appSlice.reducer(state, editRoute());
        expect(state.routeReview).toBe('adjusting');
        state = appSlice.reducer(state, resetAdjustRoute());
        expect(state.viaPoints).toEqual([]);
        expect(state.stationPlanRoutePath).toBe(options[0].path);
    });

    it('moving A or B discards the route and its acceptance', () => {
        const state = reduce(setRouteOptions(options), acceptRoute(), setStationPlanPointB({ lat: 13.8, lng: 100.6 }));
        expect(state.routeReview).toBe('none');
        expect(state.routeOptions).toEqual([]);
        expect(state.stationPlanRoutePath).toEqual([]);
    });
});
