/**
 * Station count (route-length cap + 90% coverage target), Gravity-SA
 * candidates (β, 25 m clamp), incremental SA scoring and determinism —
 * synthetic data, no OSRM.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Point, POI } from '../../types';
import { haversine } from '../../factory';
import { COVERAGE_TARGET, coverageCountFor, findOptimalStationCountGridSa, planStationsGridSa, simulatedAnnealingSIC } from '../stationPlanner';
import type { PrecomputedData } from '../stationPlanner';
import { maxStationsForRoute, routeLength, stationCapForLength } from '../stationPlannerCore';
import { computeGravityPotential, findGravityPeaks } from '../gravitySaPlanner';
import { runStationPlan } from '../stationPlanRunner';

afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

function quietOffline() {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
}

/** Straight north-south route of about `meters` */
function straightRoute(meters: number, from: Point = { lat: 60.17, lng: 24.94 }): Point[] {
    return [from, { lat: from.lat + meters / 111_195, lng: from.lng }];
}

// ---------------------------------------------------------------------------
// 1. Station cap from route length
// ---------------------------------------------------------------------------

describe('maxStations from route length', () => {
    it('10 km → 40, 300 m → 2, 50 km → 80', () => {
        expect(stationCapForLength(10_000)).toBe(40);
        expect(stationCapForLength(300)).toBe(2);
        expect(stationCapForLength(50_000)).toBe(80);
        expect(stationCapForLength(0)).toBe(2);
    });

    it('uses the route path length (a ~10 km route)', () => {
        const route = straightRoute(9_990);
        expect(routeLength(route)).toBeGreaterThan(9_900);
        expect(maxStationsForRoute(routeLength(route), 200)).toBe(40);
    });

    it('never exceeds candidates − fixed endpoints', () => {
        expect(maxStationsForRoute(10_000, 30)).toBe(30);
        expect(maxStationsForRoute(10_000, 30, 2)).toBe(28);
        expect(maxStationsForRoute(50_000, 1, 0)).toBe(1);
    });
});

// ---------------------------------------------------------------------------
// 2. Count search: coverage target
// ---------------------------------------------------------------------------

/** The rule written out independently: first p covering ≥ target, else the first p with the best coverage */
function coverageRule(coverages: number[], target = 0.90): number {
    for (let p = 1; p <= coverages.length; p++) if (coverages[p - 1] >= target) return p;
    let best = 0;
    for (let p = 1; p < coverages.length; p++) if (coverages[p] > coverages[best]) best = p;
    return best + 1;
}

describe('coverage rule', () => {
    it('first p reaching 90% of coverable demand', () => {
        expect(coverageCountFor([0.42, 0.71, 0.86, 0.93, 0.97])).toEqual({ p: 4, reached: true });
        expect(coverageCountFor([0.42, 0.90])).toEqual({ p: 2, reached: true }); // exactly 90% counts
        expect(COVERAGE_TARGET).toBe(0.90);
    });

    it('target never reached → the first p with the highest coverage', () => {
        expect(coverageCountFor([0.4, 0.7, 0.8, 0.8])).toEqual({ p: 3, reached: false });
        expect(coverageCountFor([])).toEqual({ p: 1, reached: false });
    });

    it('a different target', () => {
        expect(coverageCountFor([0.42, 0.71, 0.86], 0.7)).toEqual({ p: 2, reached: true });
    });
});

describe('count search', () => {
    it('a route-level coverable mask is the coverage denominator', async () => {
        quietOffline();
        const route = straightRoute(2_000);
        const pois: POI[] = Array.from({ length: 10 }, (_, j) => ({
            id: String(j), name: '', categoryLabel: 'food', coordinates: [24.9405, 60.17 + (j * 180) / 111_195], weight: 1 + j,
        }));
        const mask = pois.map((_, j) => j % 2 === 0); // weights 1+3+5+7+9 = 25
        const result = await findOptimalStationCountGridSa({ pointA: route[0], pointB: route[1], routePath: route, pois, seed: 1, coverable: mask });
        expect(result.diagnostics.coverableDemand).toBe(25);
        result.coverages.forEach(c => expect(c).toBeLessThanOrEqual(1));
    });

    it('all-zero scores → noCoverage', async () => {
        quietOffline();
        const route = straightRoute(2_000);
        const farPOI: POI = { id: '1', name: 'far', categoryLabel: 'food', coordinates: [26.0, 61.5], weight: 1 };
        const result = await findOptimalStationCountGridSa({ pointA: route[0], pointB: route[1], routePath: route, pois: [farPOI], seed: 1 });
        expect(result.optimalP).toBe(1);
        expect(result.scores).toEqual([0]);
        expect(result.diagnostics.noCoverage).toBe(true);
        expect(result.coverages).toEqual([0]);
        expect(result.diagnostics.coverageTarget).toBe(0.90);
        expect(result.diagnostics.countMethod).toBe('coverage-target-90');
    });
});

// ---------------------------------------------------------------------------
// 4. Gravity-SA β and distance clamp
// ---------------------------------------------------------------------------

describe('Gravity-SA candidates', () => {
    // ~1.2 km route; every POI is within 1 km of the whole route (no cutoff effects)
    const path: Point[] = [{ lat: 60.17, lng: 24.90 }, { lat: 60.17, lng: 24.9216 }];
    const kLng = 1 / (111_320 * Math.cos((60.17 * Math.PI) / 180));
    const kLat = 1 / 111_320;
    const at = (x: number, y: number, weight: number, id: number): POI => ({
        id: String(id), name: '', categoryLabel: 'food', coordinates: [24.90 + x * kLng, 60.17 + y * kLat], weight,
    });
    // One heavy POI 250 m off the route, two light ones 50 m off it
    const pois = [at(600, 250, 40, 1), at(350, 50, 1, 2), at(850, 50, 1, 3)];

    it('β = 1 vs β = 3 give different peak sets', () => {
        const peaks = (beta: number) => findGravityPeaks(path, pois, { beta }).map(p => Math.round(p.dist));
        console.info(`[gravity peaks] β=1: ${peaks(1).join(', ')} | β=3: ${peaks(3).join(', ')}`);
        expect(peaks(1)).not.toEqual(peaks(3));
        expect(peaks(1)).toHaveLength(1); // weak decay: the heavy POI dominates
        expect(peaks(3)).toHaveLength(3); // strong decay: nearby POIs win
    });

    it('a POI exactly on the route gives a finite pull (25 m clamp)', () => {
        const onRoute: POI = { id: 'x', name: '', categoryLabel: 'food', coordinates: [path[0].lng, path[0].lat], weight: 1 };
        for (const beta of [1, 2, 3]) {
            const pull = computeGravityPotential(path[0], [onRoute], beta);
            expect(Number.isFinite(pull)).toBe(true);
            expect(pull).toBeCloseTo(1 / Math.pow(25, beta), 12);
        }
        expect(haversine(path[0], { lat: onRoute.coordinates[1], lng: onRoute.coordinates[0] })).toBe(0);
    });
});

// ---------------------------------------------------------------------------
// 5. Incremental SA scoring = full rescoring
// ---------------------------------------------------------------------------

describe('incremental SA scoring', () => {
    const C = 80;
    const P = 300;
    let s = 7;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const candXY = Array.from({ length: C }, (_, i) => ({ x: i * 60, y: 0 }));
    const poiXY = Array.from({ length: P }, () => ({ x: rnd() * 4800, y: (rnd() - 0.5) * 1000 }));
    const pois: POI[] = poiXY.map((_, j) => ({ id: String(j), name: '', categoryLabel: 'food', coordinates: [0, 0], weight: 1 + (j % 3) }));
    const fixture: PrecomputedData = {
        distMatrix: candXY.map(c => poiXY.map(p => Math.hypot(c.x - p.x, c.y - p.y))),
        attractivenessCache: new Map(candXY.map((_, i) => [i, 1 + (i % 4) * 0.5])),
        fallbackCellCount: 0,
    };

    for (const objective of ['accessibility', 'coverage'] as const) {
        it(`${objective}: identical selection, score and trajectory to full rescoring for 3 seeds`, () => {
            for (const seed of [1, 2, 3]) {
                for (const p of [3, 12]) {
                    const options = { seed, movesPerTemp: 30, coolingRate: 0.93, sic: { objective } };
                    const full = simulatedAnnealingSIC(C, p, pois, 500, fixture, { ...options, scoring: 'full' });
                    const incremental = simulatedAnnealingSIC(C, p, pois, 500, fixture, { ...options, scoring: 'incremental' });
                    // best set, bestScore, T0, iterations and acceptedWorse all match exactly
                    expect(incremental).toEqual(full);
                }
            }
        });
    }
});

// ---------------------------------------------------------------------------
// 6. Determinism of the whole count + placement
// ---------------------------------------------------------------------------

describe('determinism', () => {
    it('same seed + inputs → identical optimalP and stops', async () => {
        quietOffline();
        const route = straightRoute(3_000);
        const pois: POI[] = Array.from({ length: 40 }, (_, j) => ({
            id: String(j), name: '', categoryLabel: j % 2 ? 'food' : 'park',
            coordinates: [24.94 + ((j % 5) - 2) * 0.003, 60.17 + (j / 40) * 0.027], weight: 1 + (j % 3),
        }));
        const input = {
            route: { path: route, source: 'suggested' as const, viaPoints: [], imported: null }, pois, method: 'grid-sa' as const,
            priorityCategories: ['food', 'park'], allCategories: ['food', 'park'], seed: 4242, customStationCount: null,
        };
        const a = await runStationPlan(input);
        const b = await runStationPlan(input);
        expect(b.count!.optimalP).toBe(a.count!.optimalP);
        expect(b.count!.scores).toEqual(a.count!.scores);
        expect(b.plan.stations.map(s => s.position)).toEqual(a.plan.stations.map(s => s.position));
        expect(b.count!.coverages).toEqual(a.count!.coverages);
        // Route cap ceil(3000 / 250) = 12, lowered to the most stops that fit 300 m apart
        expect(a.count!.diagnostics.maxStations).toBe(Math.min(12, a.count!.diagnostics.maxFeasibleP));
        expect(a.count!.diagnostics.maxFeasibleP).toBeLessThanOrEqual(Math.floor(3000 / 300) + 1);
        // optimalP = first p covering ≥ 90% of coverable demand, and the search stopped there
        const { coverages } = a.count!;
        expect(coverages).toHaveLength(a.count!.scores.length);
        expect(a.count!.optimalP).toBe(coverageRule(coverages));
        expect(a.count!.diagnostics.countMethod).toBe('coverage-target-90');
        if (a.count!.diagnostics.coverageTargetReached) {
            expect(coverages[a.count!.optimalP - 1]).toBeGreaterThanOrEqual(0.9);
            expect(coverages.slice(0, -1).every(c => c < 0.9)).toBe(true);
            expect(coverages.length).toBe(a.count!.optimalP);
        }
        coverages.forEach(c => { expect(c).toBeGreaterThanOrEqual(0); expect(c).toBeLessThanOrEqual(1); });
    });

    it('a manual station count still plans exactly that many stops', async () => {
        quietOffline();
        const route = straightRoute(3_000);
        const pois: POI[] = [{ id: '1', name: '', categoryLabel: 'food', coordinates: [24.941, 60.18], weight: 1 }];
        const { stations } = await planStationsGridSa({ pointA: route[0], pointB: route[1], routePath: route, pois, stationCount: 6, seed: 3 });
        expect(stations).toHaveLength(6);
    });
});
