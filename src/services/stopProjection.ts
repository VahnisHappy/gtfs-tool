/**
 * Real stops ↔ route shape, for comparing a route's real stops with model stops.
 *
 *   - projectStopsOnShape: sequence-aware projection. Projecting each stop to
 *     its nearest shape point fails on out-and-back or looped shapes, where the
 *     outbound and return passes run a few meters apart: a stop can snap to
 *     the wrong pass and chainages go backwards. Instead every stop gets
 *     several candidate projections (each local minimum of distance along the
 *     shape within 50 m), and dynamic programming picks one per stop so that
 *     chainages never decrease along stop_sequence and the total
 *     stop-to-shape distance is smallest.
 *   - uniqueStopIds: the real stop set used for scoring (each stop_id once).
 *   - countStopLocations: model stops within 50 m of each other count as one
 *     location when comparing station counts.
 *
 * Chainage is measured with the same haversine cumulative distance as the
 * planner's candidates (factory.cumulativeDistances), so the two compare directly.
 */

import type { Point } from '../types';
import { cumulativeDistances, haversine } from '../factory';

/** Candidate projections: local minima of distance within this radius (m) */
export const PROJECTION_SEARCH_RADIUS_M = 50;
/** Fallback when no local minimum is within the radius */
const PROJECTION_FALLBACK_CANDIDATES = 3;
/** Stops farther than this from the shape are logged (m) */
export const PROJECTION_WARN_OFFSET_M = 30;
/** Model stops closer than this are one location when counting stations (m) */
export const SAME_LOCATION_RADIUS_M = 50;

const METERS_PER_DEG_LAT = 111_320;

export type ProjectedStop = {
    /** Distance along the shape (m) */
    chainage: number,
    /** Distance from the stop to the shape (m) */
    offset: number,
    /** Shape segment the stop was projected onto */
    segment: number,
}

export type ProjectionResult = {
    stops: ProjectedStop[],
    /** Stops that could not be placed without going backwards (0 when a monotone choice exists) */
    orderViolations: number,
}

type Projection = ProjectedStop;

/**
 * Candidate projections of one stop: for each shape segment, the closest
 * point and its distance; keep the segments that are local minima of that
 * distance along the shape (one per vertex when two segments meet there).
 */
function candidateProjections(
    stop: Point,
    xy: Array<{ x: number, y: number }>,
    toXY: (p: Point) => { x: number, y: number },
    cum: number[],
): Projection[] {
    const s = toXY(stop);
    const perSegment: Projection[] = [];
    for (let i = 0; i < xy.length - 1; i++) {
        const a = xy[i];
        const b = xy[i + 1];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len2 = dx * dx + dy * dy;
        const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((s.x - a.x) * dx + (s.y - a.y) * dy) / len2));
        const offset = Math.hypot(s.x - (a.x + t * dx), s.y - (a.y + t * dy));
        perSegment.push({ chainage: cum[i] + t * (cum[i + 1] - cum[i]), offset, segment: i });
    }

    const minima: Projection[] = [];
    for (let i = 0; i < perSegment.length; i++) {
        const d = perSegment[i].offset;
        const prev = i > 0 ? perSegment[i - 1].offset : Infinity;
        const next = i < perSegment.length - 1 ? perSegment[i + 1].offset : Infinity;
        if (d > prev || d > next) continue;
        // Two segments meeting at the vertex closest to the stop give the same point
        const last = minima[minima.length - 1];
        if (last && Math.abs(last.chainage - perSegment[i].chainage) < 1e-6) continue;
        minima.push(perSegment[i]);
    }

    const near = minima.filter(m => m.offset <= PROJECTION_SEARCH_RADIUS_M);
    if (near.length > 0) return near;
    return [...minima].sort((a, b) => a.offset - b.offset).slice(0, PROJECTION_FALLBACK_CANDIDATES);
}

/**
 * Project stops (in stop_sequence order) onto a shape so that chainages are
 * non-decreasing and the summed stop-to-shape distance is minimal.
 *
 * DP over stops × candidate projections: best[k][j] = offset(k, j) +
 * min over candidates j' of stop k−1 with chainage ≤ chainage(k, j). If some
 * stop has no candidate that keeps the order, it takes its nearest candidate
 * after the best previous one and the break is counted in orderViolations.
 */
export function projectStopsOnShape(
    shape: Point[],
    stops: Point[],
    options: { stopIds?: string[], log?: boolean } = {},
): ProjectionResult {
    if (shape.length < 2 || stops.length === 0) return { stops: [], orderViolations: 0 };

    const refLat = shape.reduce((sum, p) => sum + p.lat, 0) / shape.length;
    const kx = METERS_PER_DEG_LAT * Math.cos((refLat * Math.PI) / 180);
    const toXY = (p: Point) => ({ x: p.lng * kx, y: p.lat * METERS_PER_DEG_LAT });
    const xy = shape.map(toXY);
    const cum = cumulativeDistances(shape);

    const candidates = stops.map(stop => candidateProjections(stop, xy, toXY, cum));
    const cost: number[][] = [];
    const parent: number[][] = [];
    let orderViolations = 0;

    for (let k = 0; k < stops.length; k++) {
        const cands = candidates[k];
        cost.push(new Array(cands.length).fill(Infinity));
        parent.push(new Array(cands.length).fill(-1));
        if (k === 0) {
            cands.forEach((c, j) => { cost[0][j] = c.offset; });
            continue;
        }
        const prev = candidates[k - 1];
        for (let j = 0; j < cands.length; j++) {
            for (let i = 0; i < prev.length; i++) {
                if (prev[i].chainage > cands[j].chainage) continue;
                const total = cost[k - 1][i] + cands[j].offset;
                if (total < cost[k][j]) {
                    cost[k][j] = total;
                    parent[k][j] = i;
                }
            }
        }
        if (cost[k].every(c => c === Infinity)) {
            // No monotone choice: continue from the best previous candidate
            orderViolations++;
            const bestPrev = cost[k - 1].indexOf(Math.min(...cost[k - 1]));
            cands.forEach((c, j) => {
                cost[k][j] = cost[k - 1][bestPrev] + c.offset;
                parent[k][j] = bestPrev;
            });
        }
    }

    // Backtrack from the cheapest final candidate
    const chosen = new Array<number>(stops.length);
    const last = cost[stops.length - 1];
    chosen[stops.length - 1] = last.indexOf(Math.min(...last));
    for (let k = stops.length - 1; k > 0; k--) chosen[k - 1] = parent[k][chosen[k]];
    const result = chosen.map((j, k) => candidates[k][j]);

    if (options.log ?? true) {
        result.forEach((p, k) => {
            if (p.offset > PROJECTION_WARN_OFFSET_M) {
                const id = options.stopIds?.[k] ?? `#${k + 1}`;
                console.warn(`[StopProjection] stop ${id} is ${p.offset.toFixed(1)} m from the shape (chainage ${p.chainage.toFixed(0)} m)`);
            }
        });
        if (orderViolations > 0) {
            console.warn(`[StopProjection] ${orderViolations} stop(s) could not be placed in stop_sequence order along the shape`);
        }
    }
    return { stops: result, orderViolations };
}

/** Each stop_id once, first occurrence first (a looped trip can visit a stop twice) */
export function uniqueStopIds(stopIds: readonly string[]): string[] {
    return [...new Set(stopIds)];
}

/**
 * Number of distinct locations among `points`: points within `radius` of
 * each other (directly or through a chain of such points) are one location.
 */
export function countStopLocations(points: readonly Point[], radius: number = SAME_LOCATION_RADIUS_M): number {
    const parent = points.map((_, i) => i);
    const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
    for (let i = 0; i < points.length; i++) {
        for (let j = i + 1; j < points.length; j++) {
            if (haversine(points[i], points[j]) <= radius) parent[find(i)] = find(j);
        }
    }
    return new Set(points.map((_, i) => find(i))).size;
}
