/**
 * Minimum stop spacing (300 m along the route) and equal candidate sets for
 * Grid-SA and Gravity-SA methods — synthetic data, OSRM offline (haversine
 * × 1.3 fallback).
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Point, POI } from '../../types';
import { haversine } from '../../factory';
import {
    FILL_MIN_PEAK_DIST_M,
    MIN_STOP_SPACING_M,
    candidateCountForRoute,
    evaluateStopSet,
    fillPositions,
    findOptimalStationCountGridSa,
    maxFeasibleStops,
    planStationsGridSa,
    planStationsGravitySa,
    simulatedAnnealingSIC,
} from '../stationPlanner';
import type { PrecomputedData } from '../stationPlanner';
import { findGravityPeaks } from '../gravitySaPlanner';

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

/** Straight north-south route of about `meters`: chainage = distance from START */
function straightRoute(meters: number): Point[] {
    return [START, { lat: START.lat + meters / M_PER_DEG_LAT, lng: START.lng }];
}
const chainageOf = (p: Point) => haversine(START, { lat: p.lat, lng: START.lng });

/** Gaps between consecutive stops along the route */
function gaps(stops: Point[]): number[] {
    const ch = stops.map(chainageOf).sort((a, b) => a - b);
    return ch.slice(1).map((c, i) => c - ch[i]);
}

/** POIs scattered along and beside the route (deterministic) */
function poisAlong(meters: number, n: number): POI[] {
    let s = 11;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    return Array.from({ length: n }, (_, j) => ({
        id: String(j), name: '', categoryLabel: j % 2 ? 'food' : 'education',
        coordinates: [START.lng + (rnd() - 0.5) * 0.008, START.lat + (rnd() * meters) / M_PER_DEG_LAT],
        weight: 1 + (j % 3),
    }));
}

describe('constants', () => {
    it('300 m spacing, 75 m fill distance', () => {
        expect(MIN_STOP_SPACING_M).toBe(300);
        expect(FILL_MIN_PEAK_DIST_M).toBe(75);
    });
});

// ---------------------------------------------------------------------------
// 1. Every SA result respects the spacing
// ---------------------------------------------------------------------------

describe('SA only returns feasible selections', () => {
    it('synthetic SA: all gaps ≥ minSpacing, fixed endpoints included, for several seeds and p', () => {
        const C = 120;
        let s = 5;
        const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
        // Unevenly spaced candidates over 6 km, endpoints fixed at 0 and 6000
        const chainage = [0, ...Array.from({ length: C - 2 }, () => rnd() * 6000).sort((a, b) => a - b), 6000];
        const pois: POI[] = Array.from({ length: 200 }, (_, j) => ({ id: String(j), name: '', categoryLabel: 'food', coordinates: [0, 0], weight: 1 }));
        const poiCh = pois.map(() => rnd() * 6000);
        const fixture: PrecomputedData = {
            distMatrix: chainage.map(c => poiCh.map(p => Math.abs(c - p) + 30)),
            attractivenessCache: new Map(chainage.map((_, i) => [i, 1 + (i % 3)])),
            fallbackCellCount: 0,
        };
        const fixed = [0, C - 1];
        const maxP = maxFeasibleStops(chainage, fixed, 400);
        expect(maxP).toBeGreaterThan(5);

        for (const seed of [1, 2, 3, 4, 5]) {
            for (const p of [3, 8, maxP, maxP + 4]) {
                const result = simulatedAnnealingSIC(C, p, pois, 500, fixture, {
                    seed, movesPerTemp: 30, coolingRate: 0.93, fixed, spacing: { chainage, minSpacing: 400 },
                });
                const selected = [...result.best].map(i => chainage[i]).sort((a, b) => a - b);
                expect(result.best.has(0) && result.best.has(C - 1)).toBe(true);
                expect(result.best.size).toBe(fixed.length + Math.min(p, maxP));
                for (let i = 1; i < selected.length; i++) expect(selected[i] - selected[i - 1]).toBeGreaterThanOrEqual(400);
            }
        }
    });

    for (const method of ['grid-sa', 'gravity-sa'] as const) {
        it(`${method}: every placed stop is ≥ 300 m along the route from the next (5 seeds)`, async () => {
            quietOffline();
            const route = straightRoute(5_000);
            const plan = method === 'gravity-sa' ? planStationsGravitySa : planStationsGridSa;
            for (const seed of [1, 2, 3, 4, 5]) {
                const { stations, diagnostics } = await plan({
                    pointA: route[0], pointB: route[1], routePath: route, pois: poisAlong(5_000, 60), stationCount: 8, seed,
                });
                expect(stations).toHaveLength(8);
                for (const g of gaps(stations.map(st => st.position))) expect(g).toBeGreaterThanOrEqual(MIN_STOP_SPACING_M - 1e-6);
                expect(diagnostics.achievedMinSpacing!).toBeGreaterThanOrEqual(MIN_STOP_SPACING_M);
                expect(diagnostics.minStopSpacing).toBe(MIN_STOP_SPACING_M);
            }
        });
    }
});

// ---------------------------------------------------------------------------
// 2. Determinism with the constraint
// ---------------------------------------------------------------------------

describe('determinism with spacing', () => {
    for (const method of ['grid-sa', 'gravity-sa'] as const) {
        it(`${method}: same seed + inputs → identical stops`, async () => {
            quietOffline();
            const route = straightRoute(4_000);
            const plan = method === 'gravity-sa' ? planStationsGravitySa : planStationsGridSa;
            const opts = { pointA: route[0], pointB: route[1], routePath: route, pois: poisAlong(4_000, 50), stationCount: 6, seed: 77 };
            const a = await plan(opts);
            const b = await plan(opts);
            expect(b.stations.map(s => s.position)).toEqual(a.stations.map(s => s.position));
            expect(b.diagnostics.sa).toEqual(a.diagnostics.sa);
        });
    }
});

// ---------------------------------------------------------------------------
// 3. Feasibility cap and clamping
// ---------------------------------------------------------------------------

describe('feasibility on a 2 km route', () => {
    it('maxFeasibleP respects the spacing; the count search never goes past it', async () => {
        quietOffline();
        const route = straightRoute(2_000);
        const result = await findOptimalStationCountGridSa({
            pointA: route[0], pointB: route[1], routePath: route, pois: poisAlong(2_000, 40), seed: 3, coverageTarget: 2, // unreachable target → tries every feasible p
        });
        const { maxFeasibleP, maxStations } = result.diagnostics;
        // 75 candidates over 2 km: at most floor(2000 / 300) + 1 stops can be 300 m apart
        expect(maxFeasibleP).toBeGreaterThanOrEqual(6);
        expect(maxFeasibleP).toBeLessThanOrEqual(Math.floor(2000 / MIN_STOP_SPACING_M) + 1);
        expect(maxStations).toBe(Math.min(8, maxFeasibleP)); // route cap ceil(2000 / 250) = 8
        expect(result.scores.length).toBe(maxStations);
    });

    it('asking for more stops than fit is clamped and recorded', async () => {
        quietOffline();
        const route = straightRoute(2_000);
        const { stations, diagnostics } = await planStationsGridSa({
            pointA: route[0], pointB: route[1], routePath: route, pois: poisAlong(2_000, 40), stationCount: 12, seed: 3,
        });
        expect(diagnostics.stationCountClamped).toBe(true);
        expect(stations).toHaveLength(diagnostics.maxFeasibleP);
        for (const g of gaps(stations.map(st => st.position))) expect(g).toBeGreaterThanOrEqual(MIN_STOP_SPACING_M - 1e-6);
    });

    it('a feasible request is not clamped', async () => {
        quietOffline();
        const route = straightRoute(2_000);
        const { diagnostics } = await planStationsGridSa({
            pointA: route[0], pointB: route[1], routePath: route, pois: poisAlong(2_000, 40), stationCount: 2, seed: 3,
        });
        expect(diagnostics.stationCountClamped).toBe(false);
    });
});

// ---------------------------------------------------------------------------
// 4. Same candidate count N for both methods
// ---------------------------------------------------------------------------

describe('equal candidate sets', () => {
    for (const meters of [2_000, 12_000]) {
        it(`${meters / 1000} km route: Gravity-SA and Grid-SA both use N candidates`, async () => {
            quietOffline();
            const route = straightRoute(meters);
            const opts = { pointA: route[0], pointB: route[1], routePath: route, pois: poisAlong(meters, 80), stationCount: 2, seed: 1 };
            const gridSa = await planStationsGridSa(opts);
            const gravitySa = await planStationsGravitySa(opts);
            const n = candidateCountForRoute(route);
            expect(n).toBe(meters === 2_000 ? 75 : 120);
            expect(gridSa.diagnostics.candidateCount).toBe(n);
            expect(gravitySa.diagnostics.candidateCount).toBe(n);
            expect(gravitySa.diagnostics.methodUsed).toMatch(/^gravity-sa/);
        });
    }
});

// ---------------------------------------------------------------------------
// 5. 13 peaks, N = 50 → 37 fill positions
// ---------------------------------------------------------------------------

describe('Gravity-SA fill', () => {
    // 13 POIs 200 m apart, 30 m beside a 2.8 km route → 13 potential peaks
    const route = straightRoute(2_800);
    const pois: POI[] = Array.from({ length: 13 }, (_, k) => ({
        id: String(k), name: '', categoryLabel: 'food', weight: 1,
        coordinates: [START.lng + 30 / (111_320 * Math.cos((START.lat * Math.PI) / 180)), START.lat + (200 + 200 * k) / M_PER_DEG_LAT],
    }));

    it('13 peaks with N = 50 → fillCount 37, gravity-sa+fill, fills ≥ 75 m from every peak', async () => {
        quietOffline();
        const peaks = findGravityPeaks(route, pois, { maxCandidates: 50 });
        expect(peaks).toHaveLength(13);

        const fill = fillPositions(route, peaks.map(p => p.dist), 50 - 13);
        expect(fill).toHaveLength(37);
        for (const f of fill) {
            for (const p of peaks) expect(Math.abs(f.chainage - p.dist)).toBeGreaterThanOrEqual(75);
        }
        // Deterministic
        expect(fillPositions(route, peaks.map(p => p.dist), 37)).toEqual(fill);

        const { diagnostics } = await planStationsGravitySa({
            pointA: route[0], pointB: route[1], routePath: route, pois, stationCount: 3, seed: 1, maxCandidates: 50,
        });
        expect(diagnostics).toMatchObject({
            methodUsed: 'gravity-sa+fill', gravityPeakCount: 13, fillCount: 37, candidateCount: 50, gravityPeakFallback: false,
        });
    });
});

// ---------------------------------------------------------------------------
// 6. evaluateStopSet is not constrained
// ---------------------------------------------------------------------------

describe('evaluateStopSet', () => {
    it('scores stops 100 m apart without dropping or moving any', async () => {
        quietOffline();
        const stops = Array.from({ length: 5 }, (_, k) => ({ lat: START.lat + (100 * k) / M_PER_DEG_LAT, lng: START.lng }));
        const result = await evaluateStopSet({ stops, pois: poisAlong(600, 30) });
        expect(result.stopCount).toBe(5);
        expect(result.ridership).toHaveLength(5);
        expect(Number.isFinite(result.score)).toBe(true);
        expect(result.score).toBeGreaterThan(0);
        expect(Math.max(...gaps(stops))).toBeLessThan(MIN_STOP_SPACING_M);
    });
});
