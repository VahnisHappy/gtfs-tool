/**
 * Rounded corners for drawing a route line (display only: the stored shape, its export
 * and every distance keep the original points).
 *
 * Each turn of more than MIN_TURN is replaced by a short circular arc that starts and
 * ends on the original line: radius RADIUS_M at most, its ends no further from the
 * corner than MAX_SHARE of the shorter segment beside it, and its middle no further than
 * MAX_OFFSET_M from the corner. U-turns (more than MAX_TURN) stay as they are, and so
 * does a corner with a stop on the curve (the line would pass beside the stop).
 */
import type { Point } from '../types';

/** Turns below this stay as they are (degrees) */
export const MIN_TURN = 25;
/** Turns above this (U-turns) stay as they are (degrees) */
export const MAX_TURN = 150;
/** The curve's radius, at most (metres) */
export const RADIUS_M = 12;
/** The curve's ends at most this share of the shorter segment beside the corner from it */
export const MAX_SHARE = 0.4;
/** The curve's middle at most this far from the corner (metres) */
export const MAX_OFFSET_M = 5;
/** One arc point per this many degrees of turn */
const STEP_DEG = 10;

const RAD = Math.PI / 180;
const M_PER_DEG_LAT = 110_540;
const M_PER_DEG_LNG = 111_320;

/** The corner's surroundings in metres, the corner at (0, 0) (a local flat projection) */
function projector(origin: Point) {
    const kx = Math.cos(origin.lat * RAD) * M_PER_DEG_LNG;
    return {
        to: (p: Point) => [(p.lng - origin.lng) * kx, (p.lat - origin.lat) * M_PER_DEG_LAT] as const,
        from: (x: number, y: number): Point => ({ lat: origin.lat + y / M_PER_DEG_LAT, lng: origin.lng + x / kx }),
    };
}

/**
 * The arc replacing the corner `b` between `a` and `c`, or null to keep it sharp.
 * `stops`: positions of the route's stops (a stop on the curve keeps the corner).
 */
function cornerArc(a: Point, b: Point, c: Point, stops: readonly Point[]): Point[] | null {
    const { to, from } = projector(b);
    const [ax, ay] = to(a), [cx, cy] = to(c);
    const lenA = Math.hypot(ax, ay), lenC = Math.hypot(cx, cy);
    if (lenA === 0 || lenC === 0) return null;
    // Unit directions: along the line into the corner (u1) and out of it (u2)
    const u1 = [-ax / lenA, -ay / lenA], u2 = [cx / lenC, cy / lenC];
    const turn = Math.acos(Math.max(-1, Math.min(1, u1[0] * u2[0] + u1[1] * u2[1])));
    if (turn <= MIN_TURN * RAD || turn > MAX_TURN * RAD) return null;

    const half = Math.tan(turn / 2);
    // The radius within all three limits: RADIUS_M, the segments' share, the offset
    const radius = Math.min(
        RADIUS_M,
        (MAX_SHARE * Math.min(lenA, lenC)) / half,
        MAX_OFFSET_M / (1 / Math.cos(turn / 2) - 1),
    );
    const t = radius * half; // corner to the arc's ends, along each segment
    if (t <= 0.01) return null;
    // A stop on the curve: as close to the corner as the arc reaches
    const reach = Math.max(t, 1);
    if (stops.some(stop => { const [x, y] = to(stop); return Math.hypot(x, y) <= reach; })) return null;

    // The arc: from T1 (on b–a) to T2 (on b–c), around its centre on the inner side
    const left = u1[0] * u2[1] - u1[1] * u2[0] > 0;
    const n1 = left ? [-u1[1], u1[0]] : [u1[1], -u1[0]];
    const t1 = [-t * u1[0], -t * u1[1]];
    const centre = [t1[0] + radius * n1[0], t1[1] + radius * n1[1]];
    const start = Math.atan2(t1[1] - centre[1], t1[0] - centre[0]);
    // An even number of steps, so one point is the arc's middle (the point nearest the corner)
    const steps = 2 * Math.max(1, Math.ceil(turn / (2 * STEP_DEG * RAD)));
    const arc: Point[] = [];
    for (let i = 0; i <= steps; i++) {
        const angle = start + (left ? 1 : -1) * turn * (i / steps);
        arc.push(from(centre[0] + radius * Math.cos(angle), centre[1] + radius * Math.sin(angle)));
    }
    return arc;
}

/** The line with its corners rounded (a new array; `path` is not changed) */
export function roundCorners(path: readonly Point[], stops: readonly Point[] = []): Point[] {
    if (path.length < 3) return [...path];
    const out: Point[] = [path[0]];
    for (let i = 1; i < path.length - 1; i++) {
        const arc = cornerArc(path[i - 1], path[i], path[i + 1], stops);
        if (arc) out.push(...arc);
        else out.push(path[i]);
    }
    out.push(path[path.length - 1]);
    return out;
}

/** Computed once per route: by its path array (replaced when it changes), then its stops' positions */
const cache = new WeakMap<readonly Point[], { stopsKey: string, rounded: Point[] }>();

/** roundCorners, cached: the same `path` array with stops at the same places gives the same result */
export function roundedPath(path: readonly Point[], stops: readonly Point[] = []): Point[] {
    const stopsKey = stops.map(p => `${p.lat},${p.lng}`).join(';');
    const hit = cache.get(path);
    if (hit && hit.stopsKey === stopsKey) return hit.rounded;
    const rounded = roundCorners(path, stops);
    cache.set(path, { stopsKey, rounded });
    return rounded;
}
