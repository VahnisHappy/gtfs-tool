/**
 * "fill in times": each stop's times from the arrival at the first stop, an average speed
 * and a dwell time. The distance between stops is measured along the route's
 * shape (the road), never as a straight line; without a usable shape it fails
 * with a message for the dialog.
 */

import type { Point, Route } from '../types';
import { projectStopsOnShape } from './stopProjection';
import { secondsToTime, timeToSeconds } from './gtfsTime';

export type AutoTimesInput = { startTime: string, speedKph: number, dwellSeconds: number };
export type CalculatedStopTime = {
    arrivalTime: string,
    departureTime: string,
    /** GTFS shape_dist_traveled in km, like the exported shapes.txt; '' when measured on another shape than the exported one */
    shapeDistTraveled: string,
};
type StopAt = { stopId: string, point: Point | null };
type ShapedRoute = Pick<Route, 'id' | 'stopIds' | 'path' | 'variants'>;

const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((id, i) => id === b[i]);

/** How far along the route's shape each stop is (m), never decreasing */
export function stopDistancesAlongRoute(stops: readonly StopAt[], route: ShapedRoute): { meters: number[], exported: boolean } {
    const missing = stops.find(s => !s.point);
    if (missing) throw new Error(`stop ${missing.stopId} not found`);
    const points = stops.map(s => s.point!);
    const ids = stops.map(s => s.stopId);

    // The route's own path (what shapes.txt gets), unless the trip runs another imported
    // direction; then the path backwards, for a trip in the opposite direction
    const own = { path: route.path, exported: true };
    const variants = (route.variants ?? []).filter(v => same(v.stopIds, ids)).map(v => ({ path: v.path, exported: false }));
    const shapes = [
        ...(same(route.stopIds, ids) ? [own, ...variants] : [...variants, own]),
        { path: [...route.path].reverse(), exported: false },
    ].filter(s => s.path.length >= 2);
    if (shapes.length === 0) {
        throw new Error(`${route.id.value} has no shape to measure along. open the route and save it, then try again`);
    }
    for (const { path, exported } of shapes) {
        const { stops: projected, orderViolations } = projectStopsOnShape(path, points, { log: false });
        if (orderViolations === 0) return { meters: projected.map(p => p.chainage), exported };
    }
    throw new Error(`the stops don't follow the shape of ${route.id.value} in order. check the route's stops and shape`);
}

/** Arrive, wait the dwell time, drive on; the last stop has no dwell time */
export function calculateStopTimes(stops: readonly StopAt[], route: ShapedRoute, input: AutoTimesInput): CalculatedStopTime[] {
    const start = timeToSeconds(input.startTime);
    if (start === null) throw new Error('arrival at first stop must be a time like 08:00:00');
    if (!(input.speedKph > 0)) throw new Error('average speed must be more than 0');
    const { meters, exported } = stopDistancesAlongRoute(stops, route);
    const dwell = Math.max(0, Math.round(input.dwellSeconds));
    let now = start;
    return meters.map((distance, i) => {
        if (i > 0) now += Math.round((distance - meters[i - 1]) / (input.speedKph * 1000 / 3600));
        const arrivalTime = secondsToTime(now);
        if (i < meters.length - 1) now += dwell;
        return { arrivalTime, departureTime: secondsToTime(now), shapeDistTraveled: exported ? (distance / 1000).toFixed(3) : '' };
    });
}
