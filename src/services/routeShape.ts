/**
 * The shape (path) of the route being edited.
 *
 * A route keeps the shape it was opened with (an imported GTFS shape, or one
 * routed earlier) as long as its stop sequence is the same: renaming it or
 * changing its colour saves that shape unchanged. Only a changed sequence
 * (reorder, add, remove) is routed again with OSRM, stop to stop; going back
 * to the opened sequence restores the opened shape.
 *
 * A moved stop re-routes only the segments touching it (previous stop → it,
 * it → next stop); every other part of the shape, an imported GTFS shape
 * included, is kept point for point.
 *
 * A stop-to-stop segment OSRM can't route is kept as a straight line between
 * the two stops (so the shape stays continuous, and that is what shapes.txt
 * gets) and reported, so the panel can say so and offer a retry.
 */
import { geoApi } from './api';
import type { Point, Stop } from '../types';

/** A stop of the sequence, resolved to its position */
export type ShapeStop = { id: string, point: Point };

export type ShapePlan =
    /** Same sequence as opened: keep (or restore) the opened shape */
    | { kind: 'keep', path: Point[] }
    /** Fewer than two stops resolve: no shape */
    | { kind: 'clear' }
    /** A changed sequence, or no shape yet: route these stops */
    | { kind: 'route', stops: ShapeStop[] };

const sameSequence = (a: string[], b: string[]) => a.length === b.length && a.every((id, i) => id === b[i]);

export function planRouteShape(s: {
    stopIds: string[],
    /** The route as it was opened for editing (null for a new route) */
    opened: { stopIds: string[], path: Point[] } | null,
    stopsById: Map<string, Pick<Stop, 'lat' | 'lng'>>,
}): ShapePlan {
    if (s.opened && s.opened.path.length >= 2 && sameSequence(s.stopIds, s.opened.stopIds)) {
        return { kind: 'keep', path: s.opened.path };
    }
    const stops = s.stopIds.flatMap(id => {
        const stop = s.stopsById.get(id);
        return stop ? [{ id, point: { lat: stop.lat, lng: stop.lng } }] : [];
    });
    return stops.length < 2 ? { kind: 'clear' } : { kind: 'route', stops };
}

/** A segment OSRM couldn't route (index i: stops[i] → stops[i + 1]) */
export type FailedSegment = { index: number, fromId: string, toId: string };

/** One stop-to-stop driving route; null when there is none */
export type SegmentRouter = (from: Point, to: Point) => Promise<Point[] | null>;

/** The backend's OSRM proxy (full geometry, driving) */
export const osrmSegment: SegmentRouter = async (from, to) => {
    const data = await geoApi.route([from.lng, from.lat], [to.lng, to.lat]);
    const coords = data.routes?.[0]?.geometry.coordinates;
    return coords && coords.length >= 2 ? coords.map(([lng, lat]) => ({ lat, lng })) : null;
};

/** One segment, or a straight line (reported in `failed`) when it can't be routed */
async function routeSegment(stops: ShapeStop[], i: number, route: SegmentRouter, failed: FailedSegment[]): Promise<Point[]> {
    const from = stops[i], to = stops[i + 1];
    try {
        const segment = await route(from.point, to.point);
        if (segment) return segment;
    } catch (err) {
        console.warn(`Routing ${from.id} → ${to.id} failed:`, err);
    }
    failed.push({ index: i, fromId: from.id, toId: to.id });
    return [from.point, to.point];
}

const samePoint = (a: Point | undefined, b: Point | undefined) => !!a && !!b && a.lat === b.lat && a.lng === b.lng;

/** The pieces one after another; a piece starting where the last one ended drops that point */
function joinPieces(pieces: Point[][]): Point[] {
    const path: Point[] = [];
    for (const piece of pieces) {
        path.push(...(samePoint(path[path.length - 1], piece[0]) ? piece.slice(1) : piece));
    }
    return path;
}

/**
 * The shape through `stops`, segment by segment. A segment that fails (no
 * route, or the request fails) becomes a straight line and is reported.
 */
export async function routeStopSegments(stops: ShapeStop[], route: SegmentRouter = osrmSegment): Promise<{ path: Point[], failed: FailedSegment[] }> {
    const failed: FailedSegment[] = [];
    const pieces: Point[][] = [];
    for (let i = 0; i < stops.length - 1; i++) pieces.push(await routeSegment(stops, i, route, failed));
    return { path: joinPieces(pieces), failed };
}

/**
 * For each stop, in order, the index of the shape point where it sits: the
 * nearest point, with the indices never going backwards (so a loop that
 * passes a place twice matches each visit). Minimises the total distance.
 */
export function stopVertexIndices(path: Point[], points: Point[]): number[] {
    const n = points.length, m = path.length;
    if (n === 0 || m === 0) return [];
    const kx = Math.cos((path[0].lat * Math.PI) / 180);
    const dist = (p: Point, q: Point) => Math.hypot((p.lng - q.lng) * kx, p.lat - q.lat);
    // cost[k]: best total for the stops so far with the last one at point k; from[i][k]: where stop i-1 sat
    let cost = path.map(q => dist(points[0], q));
    const from: Int32Array[] = [];
    for (let i = 1; i < n; i++) {
        const row = new Int32Array(m);
        const next = new Array<number>(m);
        let best = Infinity, bestAt = 0;
        for (let k = 0; k < m; k++) {
            if (cost[k] < best) { best = cost[k]; bestAt = k; }
            row[k] = bestAt;
            next[k] = best + dist(points[i], path[k]);
        }
        from.push(row);
        cost = next;
    }
    let k = 0;
    for (let j = 1; j < m; j++) if (cost[j] < cost[k]) k = j;
    const indices = [k];
    for (let i = n - 1; i > 0; i--) {
        k = from[i - 1][k];
        indices.unshift(k);
    }
    return indices;
}

/**
 * The shape after stop `movedId` moved to `to`: only the segments touching it
 * (previous stop → it, it → next stop; each visit, for a loop) are routed
 * again; every other part of `path` is kept as it was, point for point. A
 * first or last stop that moved replaces the shape before or after it.
 * `stops` are where the shape passes: the moved stop at its old position.
 * Without a shape, the whole route is routed.
 */
export async function rerouteMovedStop(s: {
    path: Point[],
    stops: ShapeStop[],
    movedId: string,
    to: Point,
    route?: SegmentRouter,
}): Promise<{ path: Point[], failed: FailedSegment[] }> {
    const route = s.route ?? osrmSegment;
    const moved = s.stops.flatMap((stop, i) => (stop.id === s.movedId ? [i] : []));
    const newStops = s.stops.map(stop => (stop.id === s.movedId ? { ...stop, point: s.to } : stop));
    if (moved.length === 0 || s.stops.length < 2) return { path: s.path, failed: [] };
    if (s.path.length < 2) return routeStopSegments(newStops, route);

    const at = stopVertexIndices(s.path, s.stops.map(stop => stop.point));
    const last = s.stops.length - 1;
    const touched = new Set(moved.flatMap(i => [i - 1, i]).filter(j => j >= 0 && j < last));
    const failed: FailedSegment[] = [];
    const pieces: Point[][] = [];
    if (!moved.includes(0)) pieces.push(s.path.slice(0, at[0]));
    for (let j = 0; j < last; j++) {
        pieces.push(touched.has(j) ? await routeSegment(newStops, j, route, failed) : s.path.slice(at[j], at[j + 1] + 1));
    }
    if (!moved.includes(last)) pieces.push(s.path.slice(at[last] + 1));
    return { path: joinPieces(pieces), failed };
}

/** A route reshaped after one of its stops moved */
export type ReshapedRoute = { routeId: string, path: Point[], failed: FailedSegment[] };

/**
 * Every route using stop `stopId` (moved from `from` to `to`), with only the
 * segments touching that stop routed again (rerouteMovedStop). Routes
 * without it are left out.
 */
export async function reshapeRoutesForMovedStop(s: {
    routes: { id: { value: string }, stopIds: string[], path: Point[] }[],
    stopsById: Map<string, Pick<Stop, 'lat' | 'lng'>>,
    stopId: string,
    from: Point,
    to: Point,
    route?: SegmentRouter,
}): Promise<ReshapedRoute[]> {
    const reshaped: ReshapedRoute[] = [];
    for (const r of s.routes) {
        if (!r.stopIds.includes(s.stopId)) continue;
        // Where the shape passes: the moved stop at its old position, the others where they are
        const stops = r.stopIds.flatMap(id => {
            if (id === s.stopId) return [{ id, point: s.from }];
            const stop = s.stopsById.get(id);
            return stop ? [{ id, point: { lat: stop.lat, lng: stop.lng } }] : [];
        });
        const { path, failed } = await rerouteMovedStop({ path: r.path, stops, movedId: s.stopId, to: s.to, route: s.route });
        reshaped.push({ routeId: r.id.value, path, failed });
    }
    return reshaped;
}
