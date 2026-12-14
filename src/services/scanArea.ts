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

// ---------------------------------------------------------------------------
// Reusing the explored area's POIs
// ---------------------------------------------------------------------------

/** The explored area and its complete (never truncated) POIs */
export type ExploredArea = { ring: Point[], pois: POI[] };

function pointInRing(p: Point, ring: Point[]): boolean {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const a = ring[i], b = ring[j];
        if ((a.lat > p.lat) !== (b.lat > p.lat)
            && p.lng < ((b.lng - a.lng) * (p.lat - a.lat)) / (b.lat - a.lat) + a.lng) {
            inside = !inside;
        }
    }
    return inside;
}

function cross(o: Point, a: Point, b: Point): number {
    return (a.lng - o.lng) * (b.lat - o.lat) - (a.lat - o.lat) * (b.lng - o.lng);
}

/** Segments ab and cd cross or touch */
function segmentsMeet(a: Point, b: Point, c: Point, d: Point): boolean {
    const d1 = cross(c, d, a), d2 = cross(c, d, b), d3 = cross(a, b, c), d4 = cross(a, b, d);
    if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return true;
    const onSegment = (p: Point, q: Point, r: Point) =>
        Math.min(p.lng, q.lng) <= r.lng && r.lng <= Math.max(p.lng, q.lng)
        && Math.min(p.lat, q.lat) <= r.lat && r.lat <= Math.max(p.lat, q.lat);
    return (d1 === 0 && onSegment(c, d, a)) || (d2 === 0 && onSegment(c, d, b))
        || (d3 === 0 && onSegment(a, b, c)) || (d4 === 0 && onSegment(a, b, d));
}

/** Edges of a ring, closing it if its last point isn't its first */
function edges(ring: Point[]): [Point, Point][] {
    return ring.map((p, i) => [p, ring[(i + 1) % ring.length]] as [Point, Point])
        .filter(([a, b]) => a.lat !== b.lat || a.lng !== b.lng);
}

/**
 * `inner` lies strictly inside `outer` (straight edges in lng/lat, as the
 * POI search's polygon filter uses): every inner vertex is inside and no
 * edges meet. Touching the boundary counts as outside (conservative).
 */
export function ringWithin(inner: Point[], outer: Point[]): boolean {
    if (inner.length < 3 || outer.length < 3) return false;
    if (!inner.every(p => pointInRing(p, outer))) return false;
    const outerEdges = edges(outer);
    return edges(inner).every(([a, b]) => outerEdges.every(([c, d]) => !segmentsMeet(a, b, c, d)));
}

function sameRing(a: Point[], b: Point[]): boolean {
    return a.length === b.length && a.every((p, i) => p.lat === b[i].lat && p.lng === b[i].lng);
}

/**
 * The scan area's POIs taken from the explored area, or null if they must be
 * fetched. A corridor qualifies when its query ring (the polygon the corridor
 * fetch would send, which contains the whole 700 m buffer) lies inside the
 * explored area; it then gets the explored POIs filtered to 700 m with the
 * corridor's own filter. A custom area qualifies when it is the explored area.
 * The explored POIs are complete: a truncated explore fetch never stores any.
 */
export function explorePOIsFor(source: ScanSource, explored: ExploredArea | null): POI[] | null {
    if (!explored) return null;
    if (source.kind === 'polygon') return sameRing(source.ring, explored.ring) ? explored.pois : null;
    if (!ringWithin(corridorQueryRing(source.path), explored.ring)) return null;
    return filterPOIsNearPath(explored.pois, source.path, SCAN_CORRIDOR_METERS);
}

/** The scan area's POIs: from the explored area when the rules allow, else fetched */
export async function scanWithExplored(
    source: ScanSource,
    explored: ExploredArea | null,
    search: PoiSearch = completePoiSearch,
    signal?: AbortSignal,
): Promise<{ pois: POI[], reused: boolean }> {
    const reused = explorePOIsFor(source, explored);
    if (reused) return { pois: reused, reused: true };
    return { pois: await scanPOIs(source, search, signal), reused: false };
}
