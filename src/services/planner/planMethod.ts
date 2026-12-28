import { createViewStore } from '../viewStore';
import type { CandidateMethod } from '../../constants/methods';
import type { PlannedStation } from '../../types';

/** A plan's stations (the very array put in Redux) and the method stored with its result */
export type ShownPlan = { stations: readonly PlannedStation[]; method: CandidateMethod };

/**
 * The method stored with the plan on the map (its result's input.method), set
 * together with the planned stations. Outside Redux, like the map highlights;
 * it never follows the method selector.
 */
export const planMethod = createViewStore<ShownPlan>();

/**
 * Set while a new plan runs and will replace the stations on the map: they are
 * dimmed until it finishes, and back at once when it is cancelled or fails.
 */
export const planDimmed = createViewStore<true>();

/**
 * A plan that has just finished (only a finish: not a plan restored, cancelled or failed):
 * its stations (the very array put in Redux), a number new for each finish (the map shows
 * those stations in order, once), and whether the panel offers "view results" because it
 * didn't scroll to them (the user was scrolling or typing there). Cleared when a new plan
 * starts.
 */
export type ReadyPlan = { stations: readonly PlannedStation[]; finish: number; viewResults: boolean };
export const planReady = createViewStore<ReadyPlan>();

/** The ready plan while `stations` are its stations; null for any other stations (restored, cleared, replaced) */
export function readyPlanOf(ready: ReadyPlan | null, stations: readonly PlannedStation[]): ReadyPlan | null {
    return ready !== null && stations.length > 0 && ready.stations === stations ? ready : null;
}

/** How a ready plan's stations appear on the map, in order: each fades in over FADE_MS */
export const STATION_REVEAL = { FADE_MS: 200, MAX_GAP_MS: 80, TOTAL_MS: 900 } as const;

/**
 * When the station `order` (0 first) of `count` starts to fade in, in ms: one after another,
 * MAX_GAP_MS apart at most, the last one done within TOTAL_MS (under a second) however many
 */
export function stationRevealDelayMs(order: number, count: number): number {
    if (count <= 1) return 0;
    const gap = Math.min(STATION_REVEAL.MAX_GAP_MS, (STATION_REVEAL.TOTAL_MS - STATION_REVEAL.FADE_MS) / (count - 1));
    return Math.round(order * gap);
}

/**
 * The method of `stations`: only while they are the stations it was set with.
 * Anything that replaces or clears the planned stations (results cleared, a
 * new plan, the planner closed, another project) makes it null, so a stale
 * method can never colour other stations.
 */
export function methodOfStations(shown: ShownPlan | null, stations: readonly PlannedStation[]): CandidateMethod | null {
    return shown !== null && stations.length > 0 && shown.stations === stations ? shown.method : null;
}
