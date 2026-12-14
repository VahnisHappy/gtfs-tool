/**
 * Map extents of list items, for the panels' "zoom to" buttons, and the map
 * padding that keeps them clear of the floating panels.
 */

import type { Bounds, Point, Route, Stop, Trip } from '../types';

/** [minLng, minLat, maxLng, maxLat] of the points; undefined without any */
export function boundsOf(points: readonly Point[]): Bounds | undefined {
    if (points.length === 0) return undefined;
    let minLat = Infinity, maxLat = -Infinity, minLng = Infinity, maxLng = -Infinity;
    for (const p of points) {
        minLat = Math.min(minLat, p.lat);
        maxLat = Math.max(maxLat, p.lat);
        minLng = Math.min(minLng, p.lng);
        maxLng = Math.max(maxLng, p.lng);
    }
    return [minLng, minLat, maxLng, maxLat];
}

function stopsByIds(ids: readonly string[], stops: readonly Stop[]): Point[] {
    const byId = new Map(stops.map(s => [s.id.value, s]));
    return ids.flatMap(id => {
        const stop = byId.get(id);
        return stop ? [stop] : [];
    });
}

/** A route's extent: its path, or its stops while it has no path */
export function routeBounds(route: Route, stops: readonly Stop[]): Bounds | undefined {
    return boundsOf(route.path.length >= 2 ? route.path : stopsByIds(route.stopIds, stops));
}

/** A trip's extent: the stops it serves */
export function tripBounds(trip: Trip, stops: readonly Stop[]): Bounds | undefined {
    return boundsOf(stopsByIds(trip.stopTimes.map(st => st.stopId), stops));
}

/** Gap between a floating panel and the screen edge, and between panel and map content */
const PANEL_GAP = 12;
/** Widths of the floating panels (Content.tsx w-80; RightPanel.tsx 338 px, every right-hand panel) */
export const PANEL_WIDTH = { left: 320, right: 338 } as const;

/**
 * The map padding that keeps flyTo / fitBounds clear of the floating panels:
 * the left editor panel always, plus a right-hand panel when one is open
 * (detail panels and planner share one width). Each side: gap + panel + gap.
 */
export function panelPadding(rightPanelOpen: boolean) {
    const side = (width: number) => PANEL_GAP + width + PANEL_GAP;
    const right = rightPanelOpen ? side(PANEL_WIDTH.right) : 0;
    return { top: 0, bottom: 0, left: side(PANEL_WIDTH.left), right };
}

/**
 * A trip's line: its route's line (path, or stops while it has none) when the
 * route is known, else the stops the trip serves
 */
export function tripLineBounds(trip: Pick<Trip, 'stopTimes'> & { routeId?: string | null }, routes: readonly Route[], stops: readonly Stop[]): Bounds | undefined {
    const route = trip.routeId ? routes.find(r => r.id.value === trip.routeId) : undefined;
    return (route && routeBounds(route, stops)) ?? boundsOf(stopsByIds(trip.stopTimes.map(st => st.stopId), stops));
}
