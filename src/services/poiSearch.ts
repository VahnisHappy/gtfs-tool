/**
 * POI search service — bridges the backend Overpass API to the frontend's
 * POI shape (types/) used by PolygonResultsPanel, StationPlanDisplay, the
 * station planner, and Redux state.
 *
 * The backend POST /poi/search accepts { polygon, filters } and returns
 * { items: OverpassPOI[] }. This service:
 *   1. Sends one request with a { key, values } filter per OSM key
 *      (amenity, shop, leisure, etc.)
 *   2. Maps each OverpassPOI → POI with its categoryLabel
 *   3. Deduplicates by OSM node ID
 */

import { poiApi } from './api';
import type { OsmElementType, OverpassPOI, SearchPoisResponse } from './api';
import { poi_categories } from '../data';
import type { Point, POI } from '../types';

export const POI_CATEGORIES = poi_categories;

export type POICategory = typeof POI_CATEGORIES[number]['id'];

/**
 * Maps OSM key+value pairs to frontend category labels.
 * The key is `"osmKey=osmValue"`, the value is the POI_CATEGORIES id.
 *
 * Categories follow the amenity groups of the OSM wiki's Map features page
 * (https://wiki.openstreetmap.org/wiki/Map_features#Amenity). Only values
 * that are trip destinations are included. Street furniture and parking
 * infrastructure are left out — e.g. atm, payment_terminal, bicycle_parking,
 * parking, parking_space, fuel, charging_station, post_box, fountain,
 * public_bookcase, stage — because they are very numerous, rarely the
 * reason for a trip, and would fill the backend's 1000-POI Overpass limit.
 * Adult venues (brothel, love_hotel, stripclub, swingerclub) are also left out.
 */
const OSM_TAG_TO_CATEGORY: Record<string, string> = {
    // Sustenance
    'amenity=bar': 'sustenance',
    'amenity=biergarten': 'sustenance',
    'amenity=cafe': 'sustenance',
    'amenity=fast_food': 'sustenance',
    'amenity=food_court': 'sustenance',
    'amenity=ice_cream': 'sustenance',
    'amenity=pub': 'sustenance',
    'amenity=restaurant': 'sustenance',
    // Education
    'amenity=college': 'education',
    'amenity=dancing_school': 'education',
    'amenity=driving_school': 'education',
    'amenity=first_aid_school': 'education',
    'amenity=kindergarten': 'education',
    'amenity=language_school': 'education',
    'amenity=library': 'education',
    'amenity=music_school': 'education',
    'amenity=research_institute': 'education',
    'amenity=school': 'education',
    'amenity=surf_school': 'education',
    'amenity=toy_library': 'education',
    'amenity=training': 'education',
    'amenity=university': 'education',
    // Transportation
    'amenity=bicycle_rental': 'transportation',
    'amenity=boat_rental': 'transportation',
    'amenity=boat_sharing': 'transportation',
    'amenity=bus_station': 'transportation',
    'amenity=car_rental': 'transportation',
    'amenity=car_sharing': 'transportation',
    'amenity=ferry_terminal': 'transportation',
    'amenity=taxi': 'transportation',
    // Rail stations are not amenity=* in OSM, but are transit trip generators
    'railway=station': 'transportation',
    'railway=halt': 'transportation',
    // Financial
    'amenity=bank': 'financial',
    'amenity=bureau_de_change': 'financial',
    'amenity=money_transfer': 'financial',
    'amenity=payment_centre': 'financial',
    // Healthcare
    'amenity=clinic': 'healthcare',
    'amenity=dentist': 'healthcare',
    'amenity=doctors': 'healthcare',
    'amenity=hospital': 'healthcare',
    'amenity=nursing_home': 'healthcare',
    'amenity=pharmacy': 'healthcare',
    'amenity=social_facility': 'healthcare',
    'amenity=veterinary': 'healthcare',
    // Entertainment, Arts & Culture
    'amenity=arts_centre': 'entertainment',
    'amenity=casino': 'entertainment',
    'amenity=cinema': 'entertainment',
    'amenity=community_centre': 'entertainment',
    'amenity=conference_centre': 'entertainment',
    'amenity=events_venue': 'entertainment',
    'amenity=exhibition_centre': 'entertainment',
    'amenity=gambling': 'entertainment',
    'amenity=music_venue': 'entertainment',
    'amenity=nightclub': 'entertainment',
    'amenity=planetarium': 'entertainment',
    'amenity=social_centre': 'entertainment',
    'amenity=studio': 'entertainment',
    'amenity=theatre': 'entertainment',
    // Public Service
    'amenity=courthouse': 'public service',
    'amenity=fire_station': 'public service',
    'amenity=police': 'public service',
    'amenity=post_depot': 'public service',
    'amenity=post_office': 'public service',
    'amenity=prison': 'public service',
    'amenity=ranger_station': 'public service',
    'amenity=townhall': 'public service',
};

/**
 * Groups the tag map by OSM key so we can fan out one request per key.
 * Result: { amenity: ['bar','biergarten',...], railway: ['station','halt'] }
 */
function groupByKey(): Record<string, string[]> {
    const groups: Record<string, string[]> = {};
    for (const tag of Object.keys(OSM_TAG_TO_CATEGORY)) {
        const [key, value] = tag.split('=');
        if (!groups[key]) groups[key] = [];
        groups[key].push(value);
    }
    return groups;
}

const OSM_GROUPS = groupByKey();

/**
 * Search for POIs within a polygon via the backend Overpass service.
 *
 * Makes one backend request per OSM key (amenity, shop, etc.),
 * maps results to POI shape, and deduplicates.
 */
export async function searchPOIs(
    polygonVertices: Point[],
    _categories?: POICategory[],
): Promise<POI[]> {
    return (await searchPOIsWithSource(polygonVertices, _categories)).pois;
}

/** searchPOIs plus the Overpass source metadata (endpoint, timestamp_osm_base) for frozen snapshots */
export async function searchPOIsWithSource(
    polygonVertices: Point[],
    _categories?: POICategory[],
    /** endpoint: pin the backend's Overpass endpoint (one OSM data version for a snapshot) */
    options: { endpoint?: string, fresh?: boolean } = {},
): Promise<{ pois: POI[], source: SearchPoisResponse['source'] | null }> {
    if (polygonVertices.length < 3) return { pois: [], source: null };

    // Convert Point[] to [lon, lat][] (GeoJSON order) and close the ring
    const polygon: [number, number][] = polygonVertices.map(v => [v.lng, v.lat]);
    // Ensure closed ring (first === last)
    if (
        polygon.length >= 3 &&
        (polygon[0][0] !== polygon[polygon.length - 1][0] ||
            polygon[0][1] !== polygon[polygon.length - 1][1])
    ) {
        polygon.push([...polygon[0]] as [number, number]);
    }

    // Build filters array from OSM_GROUPS — sent as a SINGLE request
    const filters = Object.entries(OSM_GROUPS).map(([key, values]) => ({
        key,
        values,
    }));

    const response = await poiApi.search(polygon, filters, options);
    if (response.truncated) {
        console.warn(`[POI search] Overpass result limit reached — only the first ${response.items.length} POIs were returned`);
    }

    // Deduplicate by ID and map to POI
    const seen = new Set<number>();
    const result: POI[] = [];

    for (const poi of response.items) {
        if (seen.has(poi.id)) continue;
        seen.add(poi.id);

        // Determine category from tags
        const categoryLabel = resolveCategory(poi);
        if (!categoryLabel) continue; // skip unrecognized

        result.push({
            id: String(poi.id),
            name: poi.name,
            categoryLabel,
            coordinates: [poi.lon, poi.lat],
            weight: 1.0,
        });
    }

    return { pois: result, source: response.source ?? null };
}

/**
 * Result limit for batch snapshots: far above any route's POI count. The
 * backend asks Overpass for limit+1, so a response that reaches the limit
 * may be cut — searchPOIsComplete then fails instead of returning it.
 */
export const BATCH_POI_LIMIT = 100_000;

/** What a complete (never truncated) fetch returned, for the frozen snapshot's metadata */
export type PoiFetchStats = {
    /** Result limit the query used */
    limit: number,
    /** Elements Overpass returned (< limit, else the fetch fails) */
    rawCount: number,
    /** Raw elements by OSM type */
    rawTypeCounts: Record<OsmElementType, number>,
    truncated: false,
    dedupKey: 'type/id',
    /** Elements dropped as repeats of the same (type, id) */
    duplicates: number,
    /** Elements whose tags match no category */
    unrecognized: number,
};

/**
 * POIs within a polygon for batch snapshots: one query with a limit of
 * BATCH_POI_LIMIT, deduplicated by (OSM type, id), so a node and a way that
 * share a numeric id both stay. Throws if the response is (or may be)
 * truncated — rawCount ≥ limit — or if the backend doesn't report its limit.
 * The UI keeps using searchPOIs (1000 limit, numeric-id dedup), unchanged.
 */
export async function searchPOIsComplete(
    polygonVertices: Point[],
    options: { endpoint?: string, fresh?: boolean } = {},
): Promise<{ pois: POI[], source: SearchPoisResponse['source'] | null, stats: PoiFetchStats }> {
    if (polygonVertices.length < 3) throw new Error('POI search polygon needs at least 3 vertices');
    const polygon: [number, number][] = polygonVertices.map(v => [v.lng, v.lat]);
    if (polygon[0][0] !== polygon[polygon.length - 1][0] || polygon[0][1] !== polygon[polygon.length - 1][1]) {
        polygon.push([...polygon[0]] as [number, number]);
    }
    const filters = Object.entries(OSM_GROUPS).map(([key, values]) => ({ key, values }));
    const limit = BATCH_POI_LIMIT;
    const response = await poiApi.search(polygon, filters, { ...options, limit });

    if (response.limit !== limit || response.rawCount === undefined || !response.rawTypeCounts) {
        throw new Error(`POI search: the backend did not confirm limit ${limit} (got ${response.limit ?? 'none'}) — restart it with the current code`);
    }
    if (response.truncated || response.rawCount >= limit) {
        throw new Error(`POI search truncated: ${response.rawCount} elements for a limit of ${limit}`);
    }

    const seen = new Set<string>();
    const pois: POI[] = [];
    let duplicates = 0;
    let unrecognized = 0;
    for (const item of response.items) {
        if (!item.type) throw new Error(`POI search: element ${item.id} has no OSM type — restart the backend with the current code`);
        const key = `${item.type}/${item.id}`;
        if (seen.has(key)) { duplicates++; continue; }
        seen.add(key);
        const categoryLabel = resolveCategory(item);
        if (!categoryLabel) { unrecognized++; continue; }
        pois.push({ id: String(item.id), osmType: item.type, name: item.name, categoryLabel, coordinates: [item.lon, item.lat], weight: 1.0 });
    }
    return {
        pois,
        source: response.source ?? null,
        stats: { limit, rawCount: response.rawCount, rawTypeCounts: response.rawTypeCounts, truncated: false, dedupKey: 'type/id', duplicates, unrecognized },
    };
}

/**
 * Resolve an OverpassPOI's tags to a frontend category label.
 * Checks each tag against OSM_TAG_TO_CATEGORY.
 */
function resolveCategory(poi: OverpassPOI): string | null {
    for (const [tagKey, tagValue] of Object.entries(poi.tags)) {
        const lookup = `${tagKey}=${tagValue}`;
        if (OSM_TAG_TO_CATEGORY[lookup]) {
            return OSM_TAG_TO_CATEGORY[lookup];
        }
    }
    return null;
}
