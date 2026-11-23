import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Point } from '../../types';
import { haversine } from '../../factory';
import {
    PROJECTION_WARN_OFFSET_M,
    countStopLocations,
    projectStopsOnShape,
    uniqueStopIds,
} from '../stopProjection';

afterEach(() => {
    vi.restoreAllMocks();
});

// Local meters ↔ lat/lng around Helsinki
const ORIGIN = { lat: 60.17, lng: 24.94 };
const KY = 111_320;
const KX = 111_320 * Math.cos((ORIGIN.lat * Math.PI) / 180);
const at = (x: number, y: number): Point => ({ lat: ORIGIN.lat + y / KY, lng: ORIGIN.lng + x / KX });

/**
 * Out-and-back shape: outbound along y = 0 from x = 0 to 2000 m, a short
 * turn, then back along y = 15 m. Vertices every 100 m.
 */
const LEG = 2000;
const GAP = 15;
const outbound = Array.from({ length: LEG / 100 + 1 }, (_, i) => at(i * 100, 0));
const back = Array.from({ length: LEG / 100 + 1 }, (_, i) => at(LEG - i * 100, GAP));
const shape = [...outbound, ...back];

const increasing = (xs: number[]) => xs.every((x, i) => i === 0 || x > xs[i - 1]);

/** Nearest-point projection, ignoring stop order (what DP replaces) */
function naiveChainages(stops: Point[]): number[] {
    return stops.map(s => projectStopsOnShape(shape, [s], { log: false }).stops[0].chainage);
}

describe('projectStopsOnShape — out-and-back shape, passes 15 m apart', () => {
    it('stops beside each pass → strictly increasing chainages on the right pass', () => {
        const out = [200, 600, 1000, 1400, 1800].map(x => at(x, -3));
        const ret = [1700, 1300, 900, 500, 100].map(x => at(x, GAP + 3));
        const { stops, orderViolations } = projectStopsOnShape(shape, [...out, ...ret]);

        expect(orderViolations).toBe(0);
        expect(increasing(stops.map(s => s.chainage))).toBe(true);
        stops.slice(0, 5).forEach(s => expect(s.chainage).toBeLessThan(LEG + 1));
        stops.slice(5).forEach(s => expect(s.chainage).toBeGreaterThan(LEG + GAP - 1));
        stops.forEach(s => expect(s.offset).toBeCloseTo(3, 0));
    });

    it('stops on the middle line (equally close to both passes) still come out in order', () => {
        const out = [300, 700, 1100, 1500].map(x => at(x, GAP / 2));
        const ret = [1600, 1200, 800, 400].map(x => at(x, GAP / 2));
        const stops = [...out, ...ret];
        const { stops: projected, orderViolations } = projectStopsOnShape(shape, stops);

        expect(orderViolations).toBe(0);
        expect(increasing(projected.map(s => s.chainage))).toBe(true);
        // Nearest-point projection can't tell the passes apart and goes backwards
        expect(increasing(naiveChainages(stops))).toBe(false);
    });

    it('stops in the wrong pass first: DP still prefers a consistent order', () => {
        // Outbound stops slightly closer to the return pass (8 m vs 7 m)
        const out = [200, 700, 1200].map(x => at(x, 8));
        const ret = [1500, 1000, 500].map(x => at(x, 8));
        const { stops } = projectStopsOnShape(shape, [...out, ...ret]);
        expect(increasing(stops.map(s => s.chainage))).toBe(true);
    });

    it('no local minimum within 50 m → 3 nearest candidates, and the far stop is logged', () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const { stops } = projectStopsOnShape(shape, [at(500, -3), at(1000, -80), at(1500, -3)], { stopIds: ['a', 'far', 'c'] });
        expect(increasing(stops.map(s => s.chainage))).toBe(true);
        expect(stops[1].offset).toBeCloseTo(80, 0);
        expect(stops[1].offset).toBeGreaterThan(PROJECTION_WARN_OFFSET_M);
        expect(warn).toHaveBeenCalledWith(expect.stringMatching(/stop far is 80\.\d m from the shape/));
        expect(warn).toHaveBeenCalledTimes(1);
    });

    it('chainage matches the planner\'s haversine distance along the shape', () => {
        const { stops: [p] } = projectStopsOnShape(shape, [at(1234, 0)], { log: false });
        expect(p.chainage).toBeCloseTo(haversine(shape[0], at(1234, 0)), 0);
    });
});

describe('real and model stop counting', () => {
    it('real stop set = unique stop_ids, first visit first', () => {
        expect(uniqueStopIds(['a', 'b', 'c', 'b', 'a', 'd'])).toEqual(['a', 'b', 'c', 'd']);
    });

    it('model stops within 50 m of each other count as one location', () => {
        expect(countStopLocations([at(0, 0), at(30, 0)])).toBe(1);
        expect(countStopLocations([at(0, 0), at(60, 0)])).toBe(2);
        expect(countStopLocations([at(0, 0), at(45, 0), at(90, 0)])).toBe(1); // chained
        expect(countStopLocations([at(0, 0), at(30, 0), at(500, 0), at(520, 0), at(1000, 0)])).toBe(3);
        expect(countStopLocations([])).toBe(0);
    });
});

// ---------------------------------------------------------------------------
// HSL 1831K fixture (experiments/routes) — runs when the file is present
// ---------------------------------------------------------------------------

type FixturePoint = { lat: number, lon?: number, lng?: number } | [number, number];
type FixtureStop = { stop_id: string, stop_sequence: number, lat?: number, lon?: number, lng?: number, stop_lat?: number, stop_lon?: number };

/** experiments/routes/*1831K*.json, searched from the frontend and the repo root */
function findFixture(): string | null {
    const roots = [resolve(__dirname, '../../../experiments/routes'), resolve(__dirname, '../../../../experiments/routes')];
    for (const dir of roots) {
        if (!existsSync(dir)) continue;
        const file = readdirSync(dir).find(f => /1831K/i.test(f) && f.endsWith('.json'));
        if (file) return join(dir, file);
    }
    return null;
}

const fixture = findFixture();

describe('HSL 1831K fixture', () => {
    it.skipIf(!fixture)('gives 0 negative gaps between consecutive real stops', () => {
        const data = JSON.parse(readFileSync(fixture!, 'utf8')) as { shape: FixturePoint[], stops: FixtureStop[] };
        const toPoint = (p: FixturePoint): Point => (Array.isArray(p) ? { lat: p[0], lng: p[1] } : { lat: p.lat, lng: (p.lng ?? p.lon)! });
        const shapePts = data.shape.map(toPoint);
        const ordered = [...data.stops].sort((a, b) => a.stop_sequence - b.stop_sequence);
        const ids = uniqueStopIds(ordered.map(s => s.stop_id));
        const byId = new Map(ordered.map(s => [s.stop_id, s]));
        const stops = ids.map(id => {
            const s = byId.get(id)!;
            return { lat: (s.lat ?? s.stop_lat)!, lng: (s.lng ?? s.lon ?? s.stop_lon)! };
        });

        const { stops: projected, orderViolations } = projectStopsOnShape(shapePts, stops, { stopIds: ids });
        const gaps = projected.slice(1).map((p, i) => p.chainage - projected[i].chainage);
        console.info(`[HSL 1831K] ${stops.length} stops, ${shapePts.length} shape points, min gap ${Math.min(...gaps).toFixed(1)} m, max offset ${Math.max(...projected.map(p => p.offset)).toFixed(1)} m`);
        expect(orderViolations).toBe(0);
        expect(gaps.filter(g => g < 0)).toEqual([]);
    });
});
