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

/**
 * While a trip's panel is open: its route (as chosen in the panel) and its stops, by id.
 * The map draws them at full strength, on top, and fades every other route, stop and
 * stop name to about 25 % (faded stops can still be clicked). null: nothing is faded.
 */
export const tripFocus = createViewStore<{ routeId: string, stopIds: ReadonlySet<string> }>();

/** Opacity of a faded route line, stop and stop name while a trip is open (about 25 %) */
export const TRIP_FADE_OPACITY = 0.25;
