/**
 * Random reference placement: p stops drawn at random from the route's
 * Grid-SA candidate grid, seeded, keeping MIN_STOP_SPACING_M along the
 * route. Seeded random greedy over a shuffled grid; if that gets stuck below
 * p, the leftmost packing is used (always feasible up to maxFeasibleP).
 */

import type { Candidate } from '../services/stationPlannerCore';
import { MIN_STOP_SPACING_M, packFeasibleStops } from '../services/stationPlannerCore';

/** mulberry32, the planner's PRNG */
function mulberry32(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** Indices into `candidates` of p randomly placed stops, ≥ minSpacing apart along the route, in route order */
export function randomFeasibleStops(
    candidates: readonly Candidate[],
    p: number,
    seed: number,
    minSpacing: number = MIN_STOP_SPACING_M,
): number[] {
    const chainage = candidates.map(c => c.chainage);
    const maxP = packFeasibleStops(chainage, [], minSpacing).length;
    const target = Math.min(p, maxP);
    const rng = mulberry32(seed);
    const order = candidates.map((_, i) => i);
    for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
    }
    let picked: number[] = [];
    for (const c of order) {
        if (picked.length === target) break;
        if (picked.every(q => Math.abs(chainage[q] - chainage[c]) >= minSpacing)) picked.push(c);
    }
    if (picked.length < target) picked = packFeasibleStops(chainage, [], minSpacing).slice(0, target);
    return picked.sort((a, b) => chainage[a] - chainage[b]);
}
