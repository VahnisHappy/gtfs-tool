/**
 * Saving a station plan: the planned stations become stops and, optionally,
 * one route along the accepted road path that links them in route order.
 *
 * The route is saved with route_stop_ids, the same field a route built by
 * hand saves (RouteContentDetail), so after a reload routeMapper turns it back
 * into stop indexes and the route can be used to build trips (stop_times).
 */

import type { CreateRoutePayload, CreateStopPayload, UpdateRoutePayload } from '../api';
import { roundCoord } from '../../factory';
import type { PlannedStation, Point, Stop } from '../../types';
import { freeNumbers, numberedId } from '../uniqueIds';

/** GTFS route_type of a planned route (bus) */
export const PLAN_ROUTE_TYPE = 3;

/**
 * The index of the accepted path's point nearest to each station, in order:
 * each at or after the previous station's
 */
function stationSnapIndices(stations: readonly PlannedStation[], routePath: readonly Point[]): number[] {
    const distSq = (a: Point, b: Point) => (a.lat - b.lat) ** 2 + (a.lng - b.lng) ** 2;

    // Find the closest road path index for each station (in order)
    let searchStart = 0;
    const snapIndices: number[] = [];
    for (const station of stations) {
        let bestIdx = searchStart;
        let bestDist = Infinity;
        for (let j = searchStart; j < routePath.length; j++) {
            const d = distSq(station.position, routePath[j]);
            if (d < bestDist) {
                bestDist = d;
                bestIdx = j;
            }
        }
        snapIndices.push(bestIdx);
        searchStart = bestIdx; // next station must be further along the path
    }
    return snapIndices;
}

/**
 * The road-following path from the first to the last station: each station
 * is snapped to the nearest point of the accepted path at or after the
 * previous station's, and the path segments between them are stitched
 * together. No overflow beyond the first and last station.
 */
export function stationRoutePath(stations: readonly PlannedStation[], routePath: readonly Point[]): Point[] {
    const snapIndices = stationSnapIndices(stations, routePath);

    // Build the road-following path by stitching road segments
    const path: Point[] = [];
    for (let i = 0; i < snapIndices.length; i++) {
        if (i === 0) {
            path.push(routePath[snapIndices[0]]);
        } else {
            for (let j = snapIndices[i - 1] + 1; j <= snapIndices[i]; j++) {
                path.push(routePath[j]);
            }
        }
    }
    return path;
}

/**
 * The accepted path in three parts, for the map: before the first station
 * (from A), the saved part (stationRoutePath: what a saved route contains),
 * and after the last station (to B). The parts share their end points. With
 * no stations, all of the path is `saved`.
 */
export function splitRouteAtStations(
    stations: readonly PlannedStation[],
    routePath: readonly Point[],
): { before: Point[]; saved: Point[]; after: Point[] } {
    if (stations.length === 0 || routePath.length === 0) return { before: [], saved: [...routePath], after: [] };
    const snapIndices = stationSnapIndices(stations, routePath);
    const first = snapIndices[0];
    const last = snapIndices[snapIndices.length - 1];
    return {
        before: first > 0 ? routePath.slice(0, first + 1) : [],
        saved: stationRoutePath(stations, routePath),
        after: last < routePath.length - 1 ? routePath.slice(last) : [],
    };
}

/** One stop per planned station: its id and name (same order as the stations) */
export type PlanStopLabel = { id: string; name: string };

/**
 * Ids `${idPrefix}_NNN` and names `${namePrefix} NNN` for `count` new stops,
 * numbered from existingIds.length + 1 upward and skipping numbers whose id is
 * already taken (a stop with an existing id would fail to save).
 */
export function planStopLabels(
    idPrefix: string,
    namePrefix: string,
    count: number,
    existingIds: readonly string[],
): PlanStopLabel[] {
    return freeNumbers(idPrefix, count, existingIds, existingIds.length + 1)
        .map(n => ({ id: numberedId(idPrefix, n), name: `${namePrefix} ${n}` }));
}

/** Default id and name of a planned route: the first free route_NNN, and "Route N" */
export function planRouteDefaults(existingRouteIds: readonly string[]): { id: string; name: string } {
    const [n] = freeNumbers('route', 1, existingRouteIds);
    return { id: numberedId('route', n), name: `Route ${n}` };
}

export type PlanSaveInput = {
    /** Planned stations, in route order */
    stations: readonly PlannedStation[];
    /** The accepted A→B path (or the imported route's shape) */
    routePath: readonly Point[];
    stopLabels: readonly PlanStopLabel[];
    /** null: save the stops only. color: #rrggbb (newRouteColor, or the replaced route's) */
    route: { id: string; name: string; color: string } | null;
    /** The project already has a route with route.id and the user chose to replace it */
    replaceRoute?: boolean;
    /**
     * Resuming a save that failed part-way: the first `alreadySaved` stops
     * (with these same labels) were saved before, and are not sent again.
     */
    alreadySaved?: number;
};

export type PlanSaveApi = {
    createStop: (payload: CreateStopPayload) => Promise<unknown>;
    createRoute: (payload: CreateRoutePayload) => Promise<unknown>;
    /** Replaces the route with this id (the API refuses to create one that exists) */
    updateRoute: (id: string, payload: UpdateRoutePayload) => Promise<unknown>;
};

export type PlanSaveResult = {
    /** The saved stops, in station order */
    stops: Stop[];
    /** The saved route's payload; null when no route was saved */
    route: CreateRoutePayload | null;
};

export function planStopPayload(station: PlannedStation, label: PlanStopLabel): CreateStopPayload {
    return {
        stop_id: label.id,
        stop_name: label.name,
        stop_lat: roundCoord(station.position.lat),
        stop_lon: roundCoord(station.position.lng),
    };
}

/** The route row: path between the first and last station, and the stops it serves in route order */
export function planRoutePayload(
    route: { id: string; name: string; color: string },
    stopIds: readonly string[],
    path: Point[],
): CreateRoutePayload {
    return {
        route_id: route.id,
        route_short_name: route.name,
        route_type: PLAN_ROUTE_TYPE,
        // Stored without '#', as RouteContentDetail does (GTFS route_color is bare hex)
        route_color: route.color.replace('#', ''),
        route_path: path,
        route_stop_ids: [...stopIds],
    };
}

/** Whether a route is saved with the stops (it needs 2 stations and a path) */
export function planHasRoute(input: Pick<PlanSaveInput, 'stations' | 'routePath' | 'route'>): boolean {
    return input.route !== null && input.stations.length >= 2 && input.routePath.length >= 2;
}

/**
 * Save the stops one by one (onStopSaved after each newly saved one), then
 * the route. Rejects with the API error of the first request that fails; the
 * stops saved up to then are the ones onStopSaved reported, and a retry with
 * alreadySaved set to their count (and the same labels) continues from there.
 */
export async function savePlan(
    input: PlanSaveInput,
    api: PlanSaveApi,
    onStopSaved?: (stop: Stop, stationIndex: number) => void,
): Promise<PlanSaveResult> {
    if (input.stopLabels.length !== input.stations.length) {
        throw new Error(`savePlan: ${input.stopLabels.length} stop labels for ${input.stations.length} stations`);
    }
    const alreadySaved = input.alreadySaved ?? 0;
    const stops: Stop[] = [];
    for (let i = 0; i < input.stations.length; i++) {
        const payload = planStopPayload(input.stations[i], input.stopLabels[i]);
        const stop: Stop = {
            id: { value: payload.stop_id, error: undefined },
            name: { value: payload.stop_name, error: undefined },
            lat: payload.stop_lat,
            lng: payload.stop_lon,
        };
        if (i >= alreadySaved) {
            await api.createStop(payload);
            onStopSaved?.(stop, i);
        }
        stops.push(stop);
    }

    let route: CreateRoutePayload | null = null;
    if (input.route && planHasRoute(input)) {
        route = planRoutePayload(input.route, stops.map(s => s.id.value), stationRoutePath(input.stations, input.routePath));
        // A replaced route's stops hold for every direction: an imported route's per-direction lists go
        if (input.replaceRoute) await api.updateRoute(route.route_id, { ...route, drop_direction_stops: true });
        else await api.createRoute(route);
    }
    return { stops, route };
}
