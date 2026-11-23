/**
 * Seed streams (hash-derived), per-call minimum spacing and fixed stops —
 * synthetic data, OSRM offline (haversine × 1.3 fallback).
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Point, POI } from '../../types';
import { haversine } from '../../factory';
import { planStationsGridSa, planStationsGravitySa } from '../stationPlanner';
import { MIN_STOP_SPACING_M, deriveSeed } from '../stationPlannerCore';

afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

function quietOffline() {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
}

const START: Point = { lat: 60.17, lng: 24.94 };
const M_PER_DEG_LAT = 111_195;
const at = (m: number): Point => ({ lat: START.lat + m / M_PER_DEG_LAT, lng: START.lng });
const route = [at(0), at(3000)];
const chainageOf = (p: Point) => haversine(START, { lat: p.lat, lng: START.lng });
const pois: POI[] = Array.from({ length: 40 }, (_, j) => ({
    id: String(j), name: '', categoryLabel: j % 2 ? 'food' : 'education',
    coordinates: [START.lng + ((j % 5) - 2) * 0.002, START.lat + (j * 75) / M_PER_DEG_LAT], weight: 1,
}));
const gaps = (pts: Point[]) => {
    const c = pts.map(chainageOf).sort((a, b) => a - b);
    return c.slice(1).map((x, i) => x - c[i]);
};

describe('seed streams', () => {
    it('seeds 1–10 × p 1–100 × restart 0–2 give 3,000 distinct streams', () => {
        const seen = new Set<number>();
        for (let seed = 1; seed <= 10; seed++) {
            for (let p = 1; p <= 100; p++) for (let k = 0; k < 3; k++) seen.add(deriveSeed(seed, p, k));
        }
        expect(seen.size).toBe(3000);
    });

    it('the old collision (seed 1, k = 1) vs (seed 2, k = 0) is gone, and derivation is deterministic', () => {
        expect(deriveSeed(1, 5, 1)).not.toBe(deriveSeed(2, 5, 0));
        expect(deriveSeed(7, 3, 2)).toBe(deriveSeed(7, 3, 2));
        expect(Number.isInteger(deriveSeed(1, 1, 0))).toBe(true);
        expect(deriveSeed(1, 1, 0)).toBeGreaterThanOrEqual(0);
    });
});

describe('minStopSpacing option', () => {
    it('default stays 300 m', async () => {
        quietOffline();
        const { stations, diagnostics } = await planStationsGridSa({ pointA: route[0], pointB: route[1], routePath: route, pois, stationCount: 6, seed: 1 });
        expect(MIN_STOP_SPACING_M).toBe(300);
        expect(diagnostics.minStopSpacing).toBe(300);
        gaps(stations.map(s => s.position)).forEach(g => expect(g).toBeGreaterThanOrEqual(300 - 1e-6));
    });

    it('a smaller s_min allows more, closer stops and is respected', async () => {
        quietOffline();
        const { stations, diagnostics } = await planStationsGridSa({
            pointA: route[0], pointB: route[1], routePath: route, pois, stationCount: 18, seed: 1, minStopSpacing: 120,
        });
        expect(diagnostics).toMatchObject({ minStopSpacing: 120, stationCountClamped: false });
        expect(stations).toHaveLength(18); // 18 stops can't be 300 m apart on 3 km
        gaps(stations.map(s => s.position)).forEach(g => expect(g).toBeGreaterThanOrEqual(120 - 1e-6));
        expect(diagnostics.achievedMinSpacing!).toBeLessThan(300);
    });
});

describe('fixedStops option', () => {
    it('pinned stops are always placed at their chainage, the spacing applies to them, stationCount counts the rest', async () => {
        quietOffline();
        const fixedStops = [{ point: at(150), chainage: 150 }, { point: at(2850), chainage: 2850 }];
        const { stations } = await planStationsGridSa({
            pointA: route[0], pointB: route[1], routePath: route, pois, stationCount: 5, seed: 3, minStopSpacing: 200, fixedStops,
        });
        expect(stations).toHaveLength(7);
        const ch = stations.map(s => s.chainage!).sort((a, b) => a - b);
        expect(ch[0]).toBe(150);
        expect(ch[ch.length - 1]).toBe(2850);
        ch.slice(1).forEach((c, i) => expect(c - ch[i]).toBeGreaterThanOrEqual(200 - 1e-6));
        expect(stations[0].position).toEqual(at(150));
    });
});

describe('determinism (experiment mode: fixed count, pinned terminals, s_min)', () => {
    const experimentInput = (seed: number) => ({
        pointA: route[0], pointB: route[1], routePath: route, pois, seed,
        stationCount: 7, minStopSpacing: 200,
        fixedStops: [{ point: at(100), chainage: 100 }, { point: at(2900), chainage: 2900 }],
    });
    const fingerprint = (r: Awaited<ReturnType<typeof planStationsGridSa>>) => ({
        stops: r.stations.map(s => [s.position.lat, s.position.lng, s.chainage]),
        sa: r.diagnostics.sa,
    });

    for (const [name, plan] of [['grid-sa', planStationsGridSa], ['gravity-sa', planStationsGravitySa]] as const) {
        it(`${name}: same seed + same input → identical stops, score, T0 and SA trajectory; Math.random never used`, async () => {
            quietOffline();
            const random = vi.spyOn(Math, 'random');
            const a = await plan(experimentInput(11));
            const b = await plan(experimentInput(11));
            expect(fingerprint(b)).toEqual(fingerprint(a));
            expect(random).not.toHaveBeenCalled();
            // Count = 7 free + 2 pinned; spacing holds in the result
            expect(a.stations).toHaveLength(9);
            gaps(a.stations.map(s => s.position)).forEach(g => expect(g).toBeGreaterThanOrEqual(200 - 1e-6));
        });
    }

    it('a different seed drives a different SA stream (the seed is not ignored)', async () => {
        quietOffline();
        const runs = await Promise.all([11, 12, 13].map(seed => planStationsGridSa(experimentInput(seed))));
        const trajectories = new Set(runs.map(r => JSON.stringify([r.diagnostics.sa.acceptedWorse, r.diagnostics.sa.T0])));
        expect(trajectories.size).toBeGreaterThan(1);
    });
});
