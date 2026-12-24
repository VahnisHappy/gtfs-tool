/**
 * Route suggestion for the A→B planning flow:
 *
 *   1. suggestRoutes(A, B) — the OSRM route plus up to 2 alternatives
 *      (alternatives=3 asks for "up to 3 routes in total")
 *   2. the user accepts one, or adjusts it with via points:
 *      routeThrough(A, via…, B) re-routes through them in order
 *   3. insertViaPoint() puts a new via point where it adds the least detour,
 *      so clicking near the route between two via points lands between them
 *
 * OSRM computes alternatives only for two-point requests, so an adjusted
 * route is a single route.
 */

import { geoApi } from '../api';
import type { OsrmRoute } from '../api';
import { haversine } from '../../factory';
import type { Point, RouteOption } from '../../types';

/** Routes shown to the user (OSRM's main route + alternatives) */
export const MAX_ROUTE_SUGGESTIONS = 3;

const toLonLat = (p: Point): [number, number] => [p.lng, p.lat];

function toOption(route: OsrmRoute): RouteOption {
    return {
        path: route.geometry.coordinates.map(([lng, lat]) => ({ lat, lng })),
        distanceM: route.distance,
        durationS: route.duration,
    };
}

/** Up to MAX_ROUTE_SUGGESTIONS routes A→B, OSRM's best first. Throws if OSRM returns none. */
export async function suggestRoutes(a: Point, b: Point): Promise<RouteOption[]> {
    const data = await geoApi.route(toLonLat(a), toLonLat(b), { alternatives: MAX_ROUTE_SUGGESTIONS });
    const options = (data.routes ?? []).slice(0, MAX_ROUTE_SUGGESTIONS).map(toOption).filter(o => o.path.length >= 2);
    if (options.length === 0) throw new Error('No route found between A and B');
    return options;
}

/** The route A → via… → B. Throws if OSRM returns none. */
export async function routeThrough(a: Point, via: Point[], b: Point): Promise<RouteOption> {
    const data = await geoApi.route(toLonLat(a), toLonLat(b), { via: via.map(toLonLat) });
    const route = data.routes?.[0];
    if (!route || route.geometry.coordinates.length < 2) throw new Error('No route found through the via points');
    return toOption(route);
}

/**
 * Insert `point` into the via list at the position that adds the least
 * straight-line detour to A → via… → B.
 */
export function insertViaPoint(a: Point, via: Point[], b: Point, point: Point): Point[] {
    const stops = [a, ...via, b];
    let bestIdx = 0;
    let bestCost = Infinity;
    for (let i = 0; i < stops.length - 1; i++) {
        const cost = haversine(stops[i], point) + haversine(point, stops[i + 1]) - haversine(stops[i], stops[i + 1]);
        if (cost < bestCost) {
            bestCost = cost;
            bestIdx = i;
        }
    }
    return [...via.slice(0, bestIdx), point, ...via.slice(bestIdx)];
}
