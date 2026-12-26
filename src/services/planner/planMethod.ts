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
 * The method of `stations`: only while they are the stations it was set with.
 * Anything that replaces or clears the planned stations (results cleared, a
 * new plan, the planner closed, another project) makes it null, so a stale
 * method can never colour other stations.
 */
export function methodOfStations(shown: ShownPlan | null, stations: readonly PlannedStation[]): CandidateMethod | null {
    return shown !== null && stations.length > 0 && shown.stations === stations ? shown.method : null;
}
