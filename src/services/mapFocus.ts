/**
 * Map extents of list items, for flying to a route or trip when it is opened.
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
/** Widths of the floating panels (Content.tsx w-80; detail panels 338 px; planner 368 px) */
export const PANEL_WIDTH = { left: 320, detail: 338, planner: 368 } as const;

/**
 * The map padding that keeps flyTo / fitBounds clear of the floating panels:
 * the left editor panel always, plus the open right panel (a detail panel
 * takes precedence over the planner). Each side: gap + panel + gap.
 */
export function panelPadding(open: { detail: boolean; planner: boolean }) {
    const side = (width: number) => PANEL_GAP + width + PANEL_GAP;
    const right = open.detail ? side(PANEL_WIDTH.detail) : open.planner ? side(PANEL_WIDTH.planner) : 0;
    return { top: 0, bottom: 0, left: side(PANEL_WIDTH.left), right };
}
