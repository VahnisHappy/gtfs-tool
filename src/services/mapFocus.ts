import { createViewStore } from './viewStore';

/**
 * When the user last moved the map themselves (drag, scroll zoom, keys; Date.now()), not
 * counting moves by the app (zoom-to calls). A fit the app wants to make after a long task
 * (a plan finishing) is skipped when this is later than the task's start.
 */
export const userMovedMapAt = createViewStore<number>();

/** Gap between a floating panel and the screen edge, and between panel and map content */
const PANEL_GAP = 12;
/** Widths of the floating panels (Content.tsx w-80; RightPanel.tsx 338 px, every right-hand panel) */
export const PANEL_WIDTH = { left: 320, right: 338 } as const;

/**
 * The space the floating panels cover: the left editor panel always, plus a
 * right-hand panel when one is open (detail panels and planner share one
 * width). Each side: gap + panel + gap.
 *
 * Only ever passed to zoom-to calls (zoomToPoint / zoomToBounds), never set
 * on the map: changing the map's padding moves its content (Mapbox keeps the
 * same centre but draws it in the middle of the new padded area), so opening
 * or closing a panel would shift every marker.
 */
export function panelPadding(rightPanelOpen: boolean) {
    const side = (width: number) => PANEL_GAP + width + PANEL_GAP;
    const right = rightPanelOpen ? side(PANEL_WIDTH.right) : 0;
    return { top: 0, bottom: 0, left: side(PANEL_WIDTH.left), right };
}

/**
 * flyTo options that put `center` in the middle of the part of the map the panels leave
 * visible. An offset, not `padding`: flyTo keeps a padding option as the map's padding.
 */
export function zoomToPoint(center: [number, number], zoom: number, rightPanelOpen: boolean) {
    const p = panelPadding(rightPanelOpen);
    return { center, zoom, offset: [(p.left - p.right) / 2, (p.top - p.bottom) / 2] as [number, number] };
}

/**
 * fitBounds padding: the panels' space plus `margin` on each side. fitBounds only uses it
 * to work out the camera (it never becomes the map's padding).
 */
export function zoomToBoundsPadding(rightPanelOpen: boolean, margin: { top: number, right: number, bottom: number, left: number }) {
    const p = panelPadding(rightPanelOpen);
    return { top: p.top + margin.top, right: p.right + margin.right, bottom: p.bottom + margin.bottom, left: p.left + margin.left };
}

/** Whether a right-hand panel (a detail panel or the planner) is open */
export const rightPanelOpen = (app: { isPolygonPanelOpen: boolean }, anyDetailOpen: boolean) => anyDetailOpen || app.isPolygonPanelOpen;

/** The [west, south, east, north] box around `points` (what fitBounds takes, via mapState.bounds); null for none */
export function boundsOf(points: readonly { lat: number, lng: number }[]): [number, number, number, number] | null {
    const valid = points.filter(p => Number.isFinite(p.lat) && Number.isFinite(p.lng));
    if (valid.length === 0) return null;
    const lngs = valid.map(p => p.lng);
    const lats = valid.map(p => p.lat);
    return [Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)];
}

/** A route's bounds: its shape, or its stops when it has no shape; null when neither is placed */
export function routeBounds(
    route: { path?: readonly { lat: number, lng: number }[], stopIds: readonly string[] },
    stops: readonly { id: { value: string }, lat: number, lng: number }[],
): [number, number, number, number] | null {
    if (route.path && route.path.length >= 2) return boundsOf(route.path);
    const byId = new Map(stops.map(s => [s.id.value, s]));
    return boundsOf(route.stopIds.flatMap(id => byId.get(id) ?? []));
}
