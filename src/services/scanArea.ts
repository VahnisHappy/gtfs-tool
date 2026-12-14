/**
 * The planner's scan area: where its POIs come from. Either the corridor
 * around the accepted route (the default) or a polygon the user drew.
 *
 * The corridor is exactly the experiments' POI area: the batch runner
 * (batch/batchRunner.ts, frozenPois) queries routeQueryRing(shape, 700) and
 * keeps filterPOIsNearPath(found, shape, 700), with poiAreaBufferM = 700 in
 * experiments/config.json. Here the same two functions run with
 * routeBufferMeters(UI_PULL_RADIUS) = 500 + 200 = 700 m. The map shows
 * routeBufferGeoJSON at the same distance, as for an imported route.
 *
 * Every scan fetches with the batch runner's searchPOIsComplete: the same
 * result limit (BATCH_POI_LIMIT), the same (OSM type, id) de-duplication, and
 * an error instead of a cut list when the limit is reached.
 */
import type { Feature, MultiPolygon, Polygon } from 'geojson';
import type { Point, POI } from '../types';
import { filterPOIsNearPath, routeBufferGeoJSON, routeBufferMeters, routeQueryRing } from './routeArea';
import { UI_PULL_RADIUS } from './stationPlanRunner';
import { PoiTruncatedError, searchPOIsComplete } from './poiSearch';

/** Width of the route corridor on each side, in meters (fixed; not user-editable) */
export const SCAN_CORRIDOR_METERS = routeBufferMeters(UI_PULL_RADIUS);

export type ScanAreaKind = 'corridor' | 'custom';

export type ScanSource =
    | { kind: 'corridor', path: Point[] }
    | { kind: 'polygon', ring: Point[] };

/**
 * The active scan area, or null when there's nothing to scan yet: the
 * corridor needs an accepted route, a custom area a finished polygon.
 */
export function scanSourceFor(s: {
    scanArea: ScanAreaKind,
    scanRoute: Point[] | null,
    polygonClosed: boolean,
    polygonVertices: Point[],
}): ScanSource | null {
    if (s.scanArea === 'custom') {
        return s.polygonClosed && s.polygonVertices.length >= 3 ? { kind: 'polygon', ring: s.polygonVertices } : null;
    }
    return s.scanRoute && s.scanRoute.length >= 2 ? { kind: 'corridor', path: s.scanRoute } : null;
}

/** The ring sent to the POI search for a route corridor (the batch runner's query ring) */
export function corridorQueryRing(path: Point[]): Point[] {
    return routeQueryRing(path, SCAN_CORRIDOR_METERS);
}

/** The corridor as drawn on the map */
export function corridorGeoJSON(path: Point[]): Feature<Polygon | MultiPolygon> | null {
    return routeBufferGeoJSON(path, SCAN_CORRIDOR_METERS);
}

/** POI search of one polygon ring; `signal` cancels it */
export type PoiSearch = (ring: Point[], signal?: AbortSignal) => Promise<POI[]>;

/** The batch runner's complete fetch (no truncation, (type, id) de-duplication) */
export const completePoiSearch: PoiSearch = async (ring, signal) => (await searchPOIsComplete(ring, { signal })).pois;

/**
 * The POIs of a scan area. A corridor uses the batch runner's two steps:
 * search the query ring, then keep the POIs within the corridor distance.
 */
export async function scanPOIs(source: ScanSource, search: PoiSearch = completePoiSearch, signal?: AbortSignal): Promise<POI[]> {
    if (source.kind === 'polygon') return search(source.ring, signal);
    const found = await search(corridorQueryRing(source.path), signal);
    return filterPOIsNearPath(found, source.path, SCAN_CORRIDOR_METERS);
}

/** A scan still waiting after this long is stopped (the backend may retry Overpass for longer) */
export const SCAN_TIMEOUT_MS = 3 * 60 * 1000;

/** Why a scan was stopped by the planner (the reason given to AbortController.abort) */
export type ScanAbortReason = 'cancelled' | 'timeout';

export type ScanFailure = {
    kind: 'truncated' | 'timeout' | 'cancelled' | 'failed',
    message: string,
};

/** What to tell the user about a failed or stopped scan */
export function scanFailure(err: unknown, abortReason?: ScanAbortReason): ScanFailure {
    if (abortReason === 'timeout') return { kind: 'timeout', message: 'the POI search took longer than 3 minutes and was stopped' };
    if (abortReason === 'cancelled') return { kind: 'cancelled', message: 'POI search cancelled' };
    if (err instanceof PoiTruncatedError) return { kind: 'truncated', message: 'too many places in this area to load completely' };
    return { kind: 'failed', message: err instanceof Error && err.message ? err.message : 'Failed to search for POIs' };
}

/** The POIs in the chosen categories (kept across rescans of a changed area) */
export function poisInCategories(pois: POI[], categories: ReadonlySet<string>): POI[] {
    return pois.filter(poi => categories.has(poi.categoryLabel));
}
