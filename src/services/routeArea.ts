/**
 * POI area around an imported route: everything within
 * (pullRadius + ROUTE_BUFFER_MARGIN) meters of the route shape.
 *
 * Three pieces, because the backend POI search only accepts a single ring of
 * at most MAX_POLYGON_VERTICES vertices while a real GTFS shape can have
 * thousands of points:
 *
 *   1. routeQueryRing — a ≤200-vertex polygon guaranteed to CONTAIN the
 *      buffer. The shape is simplified (Douglas-Peucker, tolerance t meters)
 *      and buffered by (r + t), inflated so turf's chord approximation of the
 *      arcs never cuts inside radius r + t. Every point within r of the real
 *      shape is within r + t of the simplified one, so nothing is lost. t
 *      doubles until the ring fits the vertex limit.
 *   2. filterPOIsNearPath — the exact rule: keep a POI only if its distance
 *      to the shape is ≤ r. The query ring is only a superset; this decides.
 *   3. routeBufferGeoJSON — the buffer of the full, unsimplified shape at r,
 *      for display (it may contain holes for looped routes).
 */

import { buffer } from '@turf/buffer';
import { lineString } from '@turf/helpers';
import type { Feature, MultiPolygon, Polygon } from 'geojson';
import type { Point, POI } from '../types';
import { poiToPoint } from '../factory';

/** Extra margin beyond the walking radius so POIs just outside it still shape attractiveness */
export const ROUTE_BUFFER_MARGIN = 200;

/** Backend /poi/search limit (MAX_POLYGON_VERTICES), counting the closing vertex */
export const POI_QUERY_MAX_VERTICES = 200;

/** Arc segments per quarter circle in the query buffer (fewer vertices per bend) */
const QUERY_BUFFER_STEPS = 4;

const METERS_PER_DEG_LAT = 111_320;

export function routeBufferMeters(pullRadius: number): number {
    return pullRadius + ROUTE_BUFFER_MARGIN;
}

// ---------------------------------------------------------------------------
// Local planar projection (equirectangular around a reference latitude) —
// accurate to well under 1% over a single city.
// ---------------------------------------------------------------------------

type XY = { x: number, y: number };

function projector(refLat: number): (p: Point) => XY {
    const kx = METERS_PER_DEG_LAT * Math.cos((refLat * Math.PI) / 180);
    return p => ({ x: p.lng * kx, y: p.lat * METERS_PER_DEG_LAT });
}

function meanLat(path: Point[]): number {
    return path.reduce((sum, p) => sum + p.lat, 0) / path.length;
}

function pointSegmentDistance(p: XY, a: XY, b: XY): number {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
    return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** Shortest distance in meters from a point to a polyline */
export function distanceToPath(point: Point, path: Point[]): number {
    if (path.length === 0) return Infinity;
    const project = projector(meanLat(path));
    const p = project(point);
    const xy = path.map(project);
    if (xy.length === 1) return Math.hypot(p.x - xy[0].x, p.y - xy[0].y);
    let best = Infinity;
    for (let i = 1; i < xy.length; i++) {
        best = Math.min(best, pointSegmentDistance(p, xy[i - 1], xy[i]));
    }
    return best;
}

/** POIs whose distance to the route shape is at most `meters` */
export function filterPOIsNearPath(pois: POI[], path: Point[], meters: number): POI[] {
    if (path.length === 0) return [];
    const project = projector(meanLat(path));
    const xy = path.map(project);
    return pois.filter(poi => {
        const p = project(poiToPoint(poi));
        if (xy.length === 1) return Math.hypot(p.x - xy[0].x, p.y - xy[0].y) <= meters;
        for (let i = 1; i < xy.length; i++) {
            if (pointSegmentDistance(p, xy[i - 1], xy[i]) <= meters) return true;
        }
        return false;
    });
}

/**
 * Douglas-Peucker simplification with a tolerance in meters: every dropped
 * point lies within `toleranceMeters` of the simplified polyline.
 */
export function simplifyPath(path: Point[], toleranceMeters: number): Point[] {
    if (path.length <= 2) return path.slice();
    const project = projector(meanLat(path));
    const xy = path.map(project);
    const keep = new Array<boolean>(path.length).fill(false);
    keep[0] = true;
    keep[path.length - 1] = true;

    // Explicit stack: real shapes can have thousands of points
    const stack: Array<[number, number]> = [[0, path.length - 1]];
    while (stack.length > 0) {
        const [first, last] = stack.pop()!;
        let maxDist = -1;
        let maxIdx = -1;
        for (let i = first + 1; i < last; i++) {
            const d = pointSegmentDistance(xy[i], xy[first], xy[last]);
            if (d > maxDist) {
                maxDist = d;
                maxIdx = i;
            }
        }
        if (maxIdx !== -1 && maxDist > toleranceMeters) {
            keep[maxIdx] = true;
            stack.push([first, maxIdx], [maxIdx, last]);
        }
    }
    return path.filter((_, i) => keep[i]);
}

function toLineString(path: Point[]) {
    return lineString(path.map(p => [p.lng, p.lat]));
}

function outerRing(feature: Feature<Polygon | MultiPolygon> | undefined): number[][] {
    if (!feature) throw new Error('Route buffer failed');
    const geom = feature.geometry;
    // A single line buffers to one Polygon; take the largest part just in case
    const polygons = geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates;
    return polygons.reduce((a, b) => (b[0].length > a[0].length ? b : a))[0];
}

/**
 * Closed ring (first point repeated last) with at most POI_QUERY_MAX_VERTICES
 * vertices that contains every point within `meters` of `shape`. Send this to
 * the POI search, then apply filterPOIsNearPath for the exact rule.
 */
export function routeQueryRing(shape: Point[], meters: number): Point[] {
    if (shape.length < 2) throw new Error('Route shape needs at least 2 points');
    // turf/JSTS approximates arcs with chords. The angle quantum is
    // q = (π/2) / steps, but JSTS rounds the segment count per bend
    // (nSegs = trunc(angle/q + 0.5)), so one chord can span up to 1.5·q and
    // its midpoint then sits at r·cos(0.75·q). Inflate the radius by that
    // factor so the polygon still contains the full circle.
    const quantum = Math.PI / 2 / QUERY_BUFFER_STEPS;
    const chordFactor = Math.cos(0.75 * quantum);

    for (let tolerance = 10; ; tolerance *= 2) {
        const simplified = simplifyPath(shape, tolerance);
        const radius = (meters + tolerance) / chordFactor;
        const ring = outerRing(buffer(toLineString(simplified), radius, { units: 'meters', steps: QUERY_BUFFER_STEPS }));
        if (ring.length <= POI_QUERY_MAX_VERTICES) {
            return ring.map(([lng, lat]) => ({ lat, lng }));
        }
    }
}

/** Buffer of the full shape at `meters`, for display */
export function routeBufferGeoJSON(shape: Point[], meters: number): Feature<Polygon | MultiPolygon> | null {
    if (shape.length < 2) return null;
    return buffer(toLineString(shape), meters, { units: 'meters' }) ?? null;
}
