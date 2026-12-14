/**
 * The shape (path) of the route being edited.
 *
 * A route keeps the shape it was opened with (an imported GTFS shape, or one
 * routed earlier) as long as its stop sequence is the same: renaming it or
 * changing its colour saves that shape unchanged. Only a changed sequence
 * (reorder, add, remove) is routed again with OSRM, stop to stop; going back
 * to the opened sequence restores the opened shape.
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

/**
 * The shape through `stops`, segment by segment. A segment that fails (no
 * route, or the request fails) becomes a straight line and is reported.
 */
export async function routeStopSegments(stops: ShapeStop[], route: SegmentRouter = osrmSegment): Promise<{ path: Point[], failed: FailedSegment[] }> {
    const path: Point[] = [];
    const failed: FailedSegment[] = [];
    for (let i = 0; i < stops.length - 1; i++) {
        const from = stops[i], to = stops[i + 1];
        let segment: Point[] | null = null;
        try {
            segment = await route(from.point, to.point);
        } catch (err) {
            console.warn(`Routing ${from.id} → ${to.id} failed:`, err);
        }
        if (!segment) {
            failed.push({ index: i, fromId: from.id, toId: to.id });
            segment = [from.point, to.point];
        }
        // Each segment starts where the previous one ended: drop the repeated junction
        path.push(...(path.length > 0 ? segment.slice(1) : segment));
    }
    return { path, failed };
}
