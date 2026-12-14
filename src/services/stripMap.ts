import type { Route } from '../types';

/** Another route that serves a stop: its colour and the label shown on its chip */
export type Transfer = { id: string, label: string, color: string };

const FALLBACK_COLOR = '#9ca3af';

/**
 * The other routes serving `stopId` (from their stopIds), in list order: the
 * route being edited is left out. Label: the short name, else the route_id.
 */
export function transfersAt(stopId: string, routes: Route[]): Transfer[] {
    const seen = new Set<string>();
    const transfers: Transfer[] = [];
    for (const route of routes) {
        if (route.edit || !route.stopIds.includes(stopId)) continue;
        const id = route.id.value;
        if (seen.has(id)) continue;
        seen.add(id);
        const color = route.color ? (route.color.startsWith('#') ? route.color : `#${route.color}`) : FALLBACK_COLOR;
        transfers.push({ id, label: route.name.value || id, color });
    }
    return transfers;
}

/** Chips shown after the name; the rest go into "+n" */
export const MAX_TRANSFER_CHIPS = 3;

/** Index a row moves to with Alt+↑ / Alt+↓, or null at either end */
export function stepIndex(index: number, direction: -1 | 1, length: number): number | null {
    const next = index + direction;
    return next >= 0 && next < length ? next : null;
}

/**
 * Where the drop placeholder goes while dragging row `from` over row `over`:
 * reorderStopsInRoute removes the row and inserts it at `over`, so dragging
 * down lands after the row hovered, dragging up before it.
 */
export function placeholderSide(from: number, over: number): 'before' | 'after' | null {
    if (from === over) return null;
    return over > from ? 'after' : 'before';
}

/** A route needs at least this many stops to be saved */
export const MIN_ROUTE_STOPS = 2;
