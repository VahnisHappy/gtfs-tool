/**
 * Plausibility of a stop set against a route's real stops, measured ALONG
 * THE ROUTE (chainage). Real stops are placed with the sequence-aware DP
 * projection; a stop_id visited twice (out-and-back) has two chainages and
 * matches through either.
 *
 *   precision200  = % of model locations with a real stop within 200 m
 *   recall200     = % of real stops with a model location within 200 m
 *   recallPOI200  = recall200 over real stops with ≥ 3 POIs within pullRadius walking
 *
 * Model stops within 50 m of each other are one location.
 */

import type { Point } from '../types';
import { haversine } from '../factory';

export const MATCH_RADIUS_M = 200;
export const POI_RICH_MIN_POIS = 3;
const SAME_LOCATION_M = 50;

export type ModelStop = { point: Point, chainage: number };
/** One real stop (unique stop_id) and the chainage of each of its visits */
export type RealStop = { stopId: string, chainages: number[], poisWithinReach: number };

/** Model stops grouped into locations (single linkage within 50 m), each as its members' chainages */
export function modelLocations(stops: readonly ModelStop[]): number[][] {
    const parent = stops.map((_, i) => i);
    const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
    for (let i = 0; i < stops.length; i++) {
        for (let j = i + 1; j < stops.length; j++) {
            if (haversine(stops[i].point, stops[j].point) <= SAME_LOCATION_M) parent[find(i)] = find(j);
        }
    }
    const groups = new Map<number, number[]>();
    stops.forEach((s, i) => {
        const root = find(i);
        if (!groups.has(root)) groups.set(root, []);
        groups.get(root)!.push(s.chainage);
    });
    return [...groups.values()];
}

const near = (a: readonly number[], b: readonly number[], radius: number) =>
    a.some(x => b.some(y => Math.abs(x - y) <= radius));

const pct = (hits: number, total: number): number | null => (total > 0 ? (100 * hits) / total : null);

export type Plausibility = { precision200: number | null, recall200: number | null, recallPOI200: number | null };

export function plausibility(model: readonly ModelStop[], real: readonly RealStop[], radius = MATCH_RADIUS_M): Plausibility {
    const locations = modelLocations(model);
    const modelChainages = model.map(s => s.chainage);
    const recalled = (r: RealStop) => near(r.chainages, modelChainages, radius);
    const rich = real.filter(r => r.poisWithinReach >= POI_RICH_MIN_POIS);
    const realChainages = real.flatMap(r => r.chainages);
    return {
        precision200: pct(locations.filter(loc => near(loc, realChainages, radius)).length, locations.length),
        recall200: pct(real.filter(recalled).length, real.length),
        recallPOI200: pct(rich.filter(recalled).length, rich.length),
    };
}
