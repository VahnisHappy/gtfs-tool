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
 * The route the map brings forward: drawn at full strength and on top, every other route
 * (and its casing) faded to about 25 %. `stopIds`: its stops, whose names are placed
 * first; with `fadeStops`, every other stop and stop name is faded too (still clickable).
 */
export type RouteFocus = { routeId: string, stopIds: ReadonlySet<string>, fadeStops: boolean };

/** The panel that set the focus: one panel closing never clears another's (they switch in one render) */
export type PanelOwner = 'route' | 'trip';

/** A panel open on a route (its stops stay clear, to add them) or a trip (its stops only), and which */
const panelFocus = createViewStore<RouteFocus & { owner: PanelOwner }>();
/** A row hovered or focused in the routes list: wins over the panel's while it lasts */
const hoverFocus = createViewStore<RouteFocus>();

/**
 * The map's route focus: the hovered routes-list row's, else the open panel's; null:
 * nothing is faded. Each source is cleared when its row is left or its panel closes,
 * which brings the other back (or everything, when neither is set).
 */
export const routeFocus = {
    get: (): RouteFocus | null => hoverFocus.get() ?? panelFocus.get(),
    /** The open panel's focus alone (the route it keeps highlighted) */
    panel: (): RouteFocus | null => panelFocus.get(),
    subscribe(listener: () => void): () => void {
        const offPanel = panelFocus.subscribe(listener), offHover = hoverFocus.subscribe(listener);
        return () => { offPanel(); offHover(); };
    },
    /** The `owner` panel's focus; null clears it, only if it is still that panel's */
    setPanel(owner: PanelOwner, focus: RouteFocus | null) {
        if (focus) panelFocus.set({ ...focus, owner });
        else if (panelFocus.get()?.owner === owner) panelFocus.set(null);
    },
    setHover: (focus: RouteFocus | null) => hoverFocus.set(focus),
};

/** Opacity of a faded route line, casing, stop and stop name (about 25 %) */
export const FADE_OPACITY = 0.25;
