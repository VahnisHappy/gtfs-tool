/**
 * Planning POIs from the scanned area, without a second fetch.
 *
 * Planning uses the scanned POIs (all inside the drawn area) within
 * SCAN_CORRIDOR_METERS (700 m) of the accepted route: the batch runner's
 * corridor filter (filterPOIsNearPath) applied to the area scan. Where the
 * corridor reaches outside the area nothing is fetched: the user drew the
 * area they want, so places outside it don't count. When the corridor lies
 * inside the area this is the same set as a direct corridor fetch.
 */
import { intersect } from '@turf/intersect';
import { featureCollection, polygon } from '@turf/helpers';
import type { Feature, MultiPolygon, Polygon } from 'geojson';
import type { Point, POI } from '../../types';
import { filterPOIsNearPath } from '../routeArea';
import { SCAN_CORRIDOR_METERS, corridorGeoJSON, ringWithin } from './scanArea';

/** What step 1 scanned: the drawn area and its complete POIs */
export type ScannedArea = { ring: Point[], pois: POI[] };

/** The planning POIs: the scanned POIs within 700 m of the route. Never fetches. */
export function corridorPOIs(area: ScannedArea, path: Point[]): POI[] {
    if (path.length < 2) return [];
    return filterPOIsNearPath(area.pois, path, SCAN_CORRIDOR_METERS);
}

const toPoints = (ring: number[][]): Point[] => ring.map(([lng, lat]) => ({ lat, lng }));

/** The 700 m corridor reaches outside the drawn area (so places there aren't counted) */
export function corridorLeavesArea(ring: Point[], path: Point[]): boolean {
    const corridor = corridorGeoJSON(path);
    if (!corridor || ring.length < 3) return false;
    const outlines = corridor.geometry.type === 'Polygon'
        ? [corridor.geometry.coordinates[0]]
        : corridor.geometry.coordinates.map(part => part[0]);
    return !outlines.every(outline => ringWithin(toPoints(outline), ring));
}

/** The area as a closed GeoJSON polygon */
function areaPolygon(ring: Point[]): Feature<Polygon> {
    const coordinates = ring.map(p => [p.lng, p.lat]);
    return polygon([[...coordinates, coordinates[0]]]);
}

/**
 * The effective zone, for the map: the 700 m corridor clipped to the drawn
 * area (only the part inside it). Without an area, the whole corridor.
 */
export function effectiveCorridorGeoJSON(ring: Point[] | null, path: Point[]): Feature<Polygon | MultiPolygon> | null {
    const corridor = corridorGeoJSON(path);
    if (!corridor || !ring || ring.length < 3) return corridor;
    return intersect(featureCollection<Polygon | MultiPolygon>([corridor, areaPolygon(ring)]));
}
