import { createViewStore } from './viewStore';

/**
 * The stop to highlight on the map while its row in a list is hovered or
 * focused (the route panel's stop sequence), by stop_id: StopDisplay shows it
 * like a selection, without zooming.
 */
export const stopHighlight = createViewStore<string>();

/**
 * The planned station to highlight while its row in the planner's results is
 * hovered or focused, by its index: StationPlanDisplay rings it.
 */
export const stationHighlight = createViewStore<number>();
