/**
 * Sizes and shapes of the planner's map layers (CSS px), in one place: the
 * Mapbox layers (AreaDisplay, StationPlanDisplay) read them, and so does the
 * dev UI gallery. Colours are in theme/colors.ts (MAP_THEME) and data/index.ts
 * (POI categories).
 *
 * Mapbox draws a circle's stroke OUTSIDE its radius: a dot of radius 7 with a
 * 1.5 px rim is 17 px across.
 */
import type { ExpressionSpecification } from 'mapbox-gl';

/** A value that changes with the zoom: [zoom, value] stops, linear between them */
export type ZoomStops = readonly (readonly [zoom: number, value: number])[];

/** A Mapbox expression for zoom stops */
export function zoomInterpolate(stops: ZoomStops): ExpressionSpecification {
    return ['interpolate', ['linear'], ['zoom'], ...stops.flat()] as unknown as ExpressionSpecification;
}

/** The value of zoom stops at one zoom, as Mapbox computes it (held at the ends) */
export function atZoom(stops: ZoomStops, zoom: number): number {
    if (zoom <= stops[0][0]) return stops[0][1];
    for (let i = 1; i < stops.length; i++) {
        const [z0, v0] = stops[i - 1];
        const [z1, v1] = stops[i];
        if (zoom <= z1) return v0 + ((zoom - z0) / (z1 - z0)) * (v1 - v0);
    }
    return stops[stops.length - 1][1];
}

/** The area's POIs (AreaDisplay): one dot each, in its category's colour, with a white rim */
export const POI_DOT = {
    /** ~3 px at zoom 12 up to ~7 px at zoom 17 */
    radius: [[12, 3], [17, 7]],
    /** A thin rim keeps overlapping dots apart */
    rim: [[12, 0.5], [17, 1.5]],
    /** Inside the corridor (or before there is one), and outside it */
    opacity: { full: 0.9, faded: 0.3 },
} as const satisfies { radius: ZoomStops; rim: ZoomStops; opacity: Record<string, number> };

/** The A and B pins (StationPlanDisplay): a circle with its letter */
export const ANCHOR_PIN = {
    radius: 10,
    outline: 1.5,
    letterSize: 12,
    font: ['DIN Pro Bold', 'Arial Unicode MS Bold'],
} as const;

/** Marker sizes: larger than the POI dots (at most ~17 px across) */
export const REAL_STOP_ICON_SIZE = 20;
export const STATION_ICON_SIZE = 22 as const;

/** The ring under the planned station whose row in the results is hovered or focused */
export const STATION_HIGHLIGHT = { radius: 16, fillOpacity: 0.3, outline: 2 } as const;

/** The planner's lines */
export const PLAN_LINES = {
    /** The route once accepted; lighter and thinner while it is still being chosen or adjusted */
    route: { accepted: 4, reviewing: 3, reviewingOpacity: 0.6 },
    /** An imported GTFS route's shape */
    imported: 3,
    /** A to the first station and the last station to B, and unpicked alternatives: dashed */
    dashed: { width: 2, dash: [2, 1.5] },
    /** The effective zone's outline */
    corridor: { width: 1.5, dash: [3, 2] },
} as const;
