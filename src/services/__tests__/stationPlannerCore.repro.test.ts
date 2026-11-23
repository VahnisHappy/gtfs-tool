/**
 * Reproducibility and parameter-sensitivity checks for the SIC + SA core,
 * on a synthetic PrecomputedData fixture (no OSRM calls).
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import type { POI } from '../../types';
import type { PrecomputedData, SICObjective } from '../stationPlanner';
import { allocateRidership, computeSIC, planStationsGridSa, simulatedAnnealingSIC } from '../stationPlanner';
import { sicParams } from '../stationPlannerCore';

const C = 40;
const P = 60;
const PULL_RADIUS = 500;
const STATIONS = 6;

const pois: POI[] = Array.from({ length: P }, (_, j) => ({
    id: String(j),
    name: `poi-${j}`,
    categoryLabel: 'food',
    coordinates: [0, 0],
    weight: 1 + (j % 3),
}));

const fixture: PrecomputedData = {
    distMatrix: Array.from({ length: C }, (_, i) =>
        Array.from({ length: P }, (_, j) => (i * 37 + j * 91) % 900),
    ),
    attractivenessCache: new Map(Array.from({ length: C }, (_, i) => [i, 1 + (i % 5)])),
    fallbackCellCount: 0,
};

function select(objective: SICObjective, seed: number, beta?: number): number[] {
    const { best } = simulatedAnnealingSIC(C, STATIONS, pois, PULL_RADIUS, fixture, {
        seed,
        sic: { objective, beta },
    });
    return [...best].sort((a, b) => a - b);
}

afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

describe('stationPlannerCore reproducibility (40 candidates × 60 POIs)', () => {
    it('1. same seed + same params → identical selection, both objectives', () => {
        for (const objective of ['accessibility', 'coverage'] as const) {
            const a = select(objective, 42);
            const b = select(objective, 42);
            console.log(`[repro 1] ${objective} seed 42: ${a.join(',')} | rerun: ${b.join(',')}`);
            expect(b).toEqual(a);
        }
    });

    it('2. different seeds → selections logged (may coincide if SA finds the same optimum)', () => {
        for (const objective of ['accessibility', 'coverage'] as const) {
            const runs = [1, 2, 3].map(seed => select(objective, seed));
            runs.forEach((sel, k) => console.log(`[repro 2] ${objective} seed ${k + 1}: ${sel.join(',')}`));
            const distinct = new Set(runs.map(r => r.join(','))).size;
            console.log(`[repro 2] ${objective}: ${distinct}/3 distinct selections`);
        }
    });

    /*
     * The coverage OBJECTIVE is invariant to β; the SA SELECTION is not
     * guaranteed to be. On this fixture 6 stops cover all demand, so many
     * selections tie at Z = Σαi. Rounding noise in the Huff shares (~1e-13,
     * β-dependent) decides the delta > 0 / rng() branch and the best-so-far
     * update, so different β can land on different tied optima.
     */
    it("3. 'coverage': β = 1 vs β = 3 → same objective value (invariance); selections logged", () => {
        const b1 = select('coverage', 42, 1);
        const b3 = select('coverage', 42, 3);
        console.log(`[repro 3] coverage β=1: ${b1.join(',')} | β=3: ${b3.join(',')}`);

        const zCov = (sel: number[], beta: number) =>
            computeSIC(new Set(sel), pois, PULL_RADIUS, fixture, { objective: 'coverage', beta });
        for (const sel of [b1, b3]) {
            expect(zCov(sel, 3)).toBeCloseTo(zCov(sel, 1), 9); // Z(S) does not depend on β
        }
        expect(zCov(b3, 3)).toBeCloseTo(zCov(b1, 1), 9); // both runs reach the same optimum value
        console.log(`[repro 3] Z(β=1 selection)=${zCov(b1, 1)} Z(β=3 selection)=${zCov(b3, 3)}`);
    });

    it("4. 'accessibility': β = 1 vs β = 3 → different selection", () => {
        const b1 = select('accessibility', 42, 1);
        const b3 = select('accessibility', 42, 3);
        console.log(`[repro 4] accessibility β=1: ${b1.join(',')} | β=3: ${b3.join(',')}`);
        expect(b3).not.toEqual(b1);
    });

    it('5a. PlanOptions α/β/D0/objective map onto the SA sic params', () => {
        const opts = { pointA: { lat: 0, lng: 0 }, pointB: { lat: 0, lng: 1 }, pois };
        expect(sicParams({ ...opts, alpha: 2, beta: 3, d0: 50, objective: 'coverage' }))
            .toEqual({ objective: 'coverage', alpha: 2, beta: 3, d0: 50 });
        expect(sicParams(opts))
            .toEqual({ objective: undefined, alpha: undefined, beta: undefined, d0: undefined });
    });

    it('5b. β and D0 change the accessibility score and the ridership split', () => {
        const sel = new Set(select('accessibility', 42));
        const z = (beta?: number, d0?: number) => computeSIC(sel, pois, PULL_RADIUS, fixture, { beta, d0 });
        console.log(`[repro 5b] Z(β=1)=${z(1).toFixed(4)} Z(β=2)=${z().toFixed(4)} Z(β=3)=${z(3).toFixed(4)} Z(D0=200)=${z(undefined, 200).toFixed(4)}`);
        expect(z(1)).not.toBeCloseTo(z(3), 6);
        expect(z(undefined, 200)).not.toBeCloseTo(z(), 6);

        const r1 = allocateRidership(sel, pois, PULL_RADIUS, fixture, { beta: 1 });
        const r3 = allocateRidership(sel, pois, PULL_RADIUS, fixture, { beta: 3 });
        expect([...r3.values()]).not.toEqual([...r1.values()]);
    });

    it('5c. beta passed to planStationsGridSa reaches SA (end to end, haversine fallback)', async () => {
        vi.spyOn(console, 'log').mockImplementation(() => {});
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
        const routePOIs: POI[] = Array.from({ length: 20 }, (_, j) => ({
            ...pois[j],
            coordinates: [100.501 + j * 0.0009, 13.75 + (j % 2 ? 0.002 : -0.0015)],
        }));
        const base = {
            pointA: { lat: 13.75, lng: 100.50 }, pointB: { lat: 13.75, lng: 100.52 },
            pois: routePOIs, stationCount: 4, seed: 7,
        };
        const r1 = await planStationsGridSa({ ...base, beta: 1 });
        const r3 = await planStationsGridSa({ ...base, beta: 3 });
        const rDefault = await planStationsGridSa(base);
        expect(rDefault.diagnostics.objective).toBe('accessibility');
        expect(r1.diagnostics.sa.bestScore).not.toBeCloseTo(r3.diagnostics.sa.bestScore, 6);
    });
});
