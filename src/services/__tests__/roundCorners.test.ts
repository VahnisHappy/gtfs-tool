/**
 * Rounded corners, for drawing only: a turn becomes a short arc that starts and ends on
 * the original line, radius about 12 m, never more than 40 % of the shorter segment beside
 * it, never more than about 5 m from the corner. U-turns, gentle turns and corners with a
 * stop on the curve stay as they are; a two-point line is unchanged; the input is never changed.
 */
import { describe, expect, it } from 'vitest';
import { MAX_OFFSET_M, RADIUS_M, roundCorners, roundedPath } from '../roundCorners';
import type { Point } from '../../types';

const ORIGIN = { lat: 52.52, lng: 13.40 };
const KX = Math.cos(ORIGIN.lat * Math.PI / 180) * 111_320;
/** A point x m east and y m north of the origin */
const at = (x: number, y: number): Point => ({ lat: ORIGIN.lat + y / 110_540, lng: ORIGIN.lng + x / KX });
const xy = (p: Point) => [(p.lng - ORIGIN.lng) * KX, (p.lat - ORIGIN.lat) * 110_540];
const metres = (a: Point, b: Point) => { const [ax, ay] = xy(a), [bx, by] = xy(b); return Math.hypot(ax - bx, ay - by); };
/** Distance from p to the polyline */
const toLine = (p: Point, line: Point[]) => Math.min(...line.slice(1).map((b, i) => {
    const [px, py] = xy(p), [ax, ay] = xy(line[i]), [bx, by] = xy(b);
    const dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy;
    const t = len ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len)) : 0;
    return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}));

describe('roundCorners', () => {
    it('a 90 degree corner: an arc of radius 12 m at most, starting and ending on the line, within 5 m of the corner', () => {
        const line = [at(0, 0), at(100, 0), at(100, 100)];
        const out = roundCorners(line);
        expect(out[0]).toEqual(line[0]);
        expect(out[out.length - 1]).toEqual(line[2]);
        const arc = out.slice(1, -1);
        expect(arc.length).toBeGreaterThanOrEqual(3);
        // Every arc point lies near the original line; the arc's ends lie on it
        for (const p of arc) expect(toLine(p, line)).toBeLessThanOrEqual(MAX_OFFSET_M + 1e-6);
        expect(toLine(arc[0], line)).toBeLessThan(0.01);
        expect(toLine(arc[arc.length - 1], line)).toBeLessThan(0.01);
        // The corner itself is gone, the curve passes within 5 m of it
        expect(out).not.toContainEqual(line[1]);
        expect(Math.min(...arc.map(p => metres(p, line[1])))).toBeLessThanOrEqual(MAX_OFFSET_M + 1e-6);
        // At 90 degrees the 5 m limit gives a radius of about 12 m: the ends are at most 12 m from the corner
        expect(metres(arc[0], line[1])).toBeLessThanOrEqual(RADIUS_M + 1e-6);
        // The input is not changed
        expect(line).toEqual([at(0, 0), at(100, 0), at(100, 100)]);
    });

    it('short segments: the curve takes at most 40 % of the shorter segment beside it', () => {
        const line = [at(0, 0), at(10, 0), at(10, 100)];
        const arc = roundCorners(line).slice(1, -1);
        expect(metres(arc[0], line[1])).toBeLessThanOrEqual(4 + 1e-6);
        // Two corners close together: their curves don't meet
        const zigzag = [at(0, 0), at(20, 0), at(20, 6), at(40, 6)];
        const out = roundCorners(zigzag);
        for (let i = 1; i < out.length; i++) {
            const [x0] = xy(out[i - 1]), [x1] = xy(out[i]);
            expect(x1).toBeGreaterThanOrEqual(x0 - 1e-6);
        }
    });

    it('a U-turn (more than about 150 degrees) and a gentle turn (less than about 25 degrees) stay sharp', () => {
        const uTurn = [at(0, 0), at(100, 0), at(0, 5)];
        expect(roundCorners(uTurn)).toEqual(uTurn);
        const gentle = [at(0, 0), at(100, 0), at(200, 30)];
        expect(roundCorners(gentle)).toEqual(gentle);
    });

    it('a stop on the curve keeps that corner sharp; the other corners are still rounded', () => {
        const line = [at(0, 0), at(100, 0), at(100, 100), at(200, 100)];
        const out = roundCorners(line, [at(98, 1)]);
        expect(out).toContainEqual(line[1]);
        expect(out).not.toContainEqual(line[2]);
        // A stop away from the corner changes nothing there
        expect(roundCorners(line, [at(50, 0)])).not.toContainEqual(line[1]);
    });

    it('a two-point line, one point or none: unchanged', () => {
        expect(roundCorners([at(0, 0), at(100, 100)])).toEqual([at(0, 0), at(100, 100)]);
        expect(roundCorners([at(0, 0)])).toEqual([at(0, 0)]);
        expect(roundCorners([])).toEqual([]);
        // Repeated points are kept as they are
        const repeated = [at(0, 0), at(0, 0), at(100, 0)];
        expect(roundCorners(repeated)).toEqual(repeated);
    });

    it('is computed once per route: the same path and stops give the same array', () => {
        const line = [at(0, 0), at(100, 0), at(100, 100)];
        const first = roundedPath(line, [at(0, 0)]);
        expect(roundedPath(line, [at(0, 0)])).toBe(first);
        // The stops moved: computed again
        expect(roundedPath(line, [at(98, 1)])).not.toBe(first);
    });
});
