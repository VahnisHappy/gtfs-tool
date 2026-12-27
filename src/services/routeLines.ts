/**
 * The route lines drawn on the map (PathDisplay) and clicked there (Map): one GeoJSON
 * collection, keyed by route id, in four layers.
 */
import type { Route, Stop } from '../types';
import { roundedPath } from './roundCorners';

/** The routes' layers, bottom to top: every casing, every line, then the focused route's casing and line */
export const ROUTE_LAYERS = {
    casing: 'routes-casing',
    line: 'routes-line',
    focusCasing: 'routes-focus-casing',
    focusLine: 'routes-focus-line',
} as const;
/** The layers a click on a route line hits, the one drawn on top first */
export const ROUTE_CLICK_LAYERS = [ROUTE_LAYERS.focusLine, ROUTE_LAYERS.line];
/** A new route's draft has no id yet: its line's key */
export const DRAFT_ROUTE_KEY = '__draft__';
const FALLBACK_COLOR = '#00a8e8';

export type RouteLineProperties = { key: string, color: string };

/**
 * The route lines: saved routes with their corners rounded (display only, roundCorners;
 * a stop on a corner keeps it), the route being drawn or edited with its own points.
 * `key`: the route's id, which the focus and a click on the line use.
 */
export function routeLineFeatures(
    routes: readonly Route[],
    edited: Route | null,
    draft: Route | null,
    stops: readonly Stop[],
): GeoJSON.FeatureCollection<GeoJSON.LineString, RouteLineProperties> {
    const byId = new Map(stops.map(s => [s.id.value, s]));
    const line = (route: Route, key: string, round: boolean) => {
        const path = round ? roundedPath(route.path, route.stopIds.flatMap(id => byId.get(id) ?? [])) : route.path;
        return {
            type: 'Feature' as const,
            geometry: { type: 'LineString' as const, coordinates: path.map(p => [p.lng, p.lat]) },
            properties: { key, color: route.color || FALLBACK_COLOR },
        };
    };
    const features = routes
        .filter(route => route.path?.length >= 2)
        .map(route => line(route, route.id.value, route !== edited));
    if (draft && draft.path?.length >= 2) features.push(line(draft, DRAFT_ROUTE_KEY, false));
    return { type: 'FeatureCollection', features };
}

/** Pixels around the pointer a click on a line still hits (thin lines are hard to hit exactly) */
const HIT_PX = 4;

/** The parts of a Mapbox map routeKeyAt uses */
export type RenderedFeatureMap = {
    queryRenderedFeatures(box: [[number, number], [number, number]], options: { layers: string[] }): { properties?: Record<string, unknown> | null }[];
};

/**
 * The key of the route line under `point` (within HIT_PX), the one drawn on top where lines
 * overlap (Mapbox lists the topmost first); null over no line, or over the draft's
 */
export function routeKeyAt(map: RenderedFeatureMap, point: { x: number, y: number }, layers: string[]): string | null {
    if (layers.length === 0) return null;
    const hits = map.queryRenderedFeatures([[point.x - HIT_PX, point.y - HIT_PX], [point.x + HIT_PX, point.y + HIT_PX]], { layers });
    const key = hits[0]?.properties?.key;
    return typeof key === 'string' && key !== DRAFT_ROUTE_KEY ? key : null;
}
