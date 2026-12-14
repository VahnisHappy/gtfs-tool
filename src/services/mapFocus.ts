/**
 * Map extents of list items, for flying to a route or trip when it is opened.
 */

import type { Bounds, Point, Route, Stop, Trip } from '../types';

/** [minLng, minLat, maxLng, maxLat] of the points; undefined without any */
export function boundsOf(points: readonly Point[]): Bounds | undefined {
    if (points.length === 0) return undefined;
    let minLat = Infinity, maxLat = -Infinity, minLng = Infinity, maxLng = -Infinity;
    for (const p of points) {
        minLat = Math.min(minLat, p.lat);
        maxLat = Math.max(maxLat, p.lat);
        minLng = Math.min(minLng, p.lng);
        maxLng = Math.max(maxLng, p.lng);
    }
    return [minLng, minLat, maxLng, maxLat];
}

function stopsByIds(ids: readonly string[], stops: readonly Stop[]): Point[] {
    const byId = new Map(stops.map(s => [s.id.value, s]));
    return ids.flatMap(id => {
        const stop = byId.get(id);
        return stop ? [stop] : [];
    });
}

/** A route's extent: its path, or its stops while it has no path */
export function routeBounds(route: Route, stops: readonly Stop[]): Bounds | undefined {
    return boundsOf(route.path.length >= 2 ? route.path : stopsByIds(route.stopIds, stops));
}

/** A trip's extent: the stops it serves */
export function tripBounds(trip: Trip, stops: readonly Stop[]): Bounds | undefined {
    return boundsOf(stopsByIds(trip.stopTimes.map(st => st.stopId), stops));
}
