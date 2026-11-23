import type { Bounds, Point } from "../types";
import { geoApi } from './api';

/**
 * Fetch a driving route between waypoints via the backend OSRM proxy.
 *
 * OSRM has no waypoint-count limit (unlike Mapbox's 25), so batching
 * is unnecessary. For multi-stop routes we chain pairwise calls.
 */
export async function direction(routes: Point[]): Promise<Point[]> {
    if (routes.length < 2) {
        console.warn('Need at least 2 points for directions');
        return [];
    }

    try {
        // Simple A→B case (most common — PolygonResultsPanel calls direction([pointA, pointB]))
        if (routes.length === 2) {
            const from: [number, number] = [routes[0].lng, routes[0].lat];
            const to: [number, number] = [routes[1].lng, routes[1].lat];
            const data = await geoApi.route(from, to);

            if (!data.routes || data.routes.length === 0) {
                console.warn('OSRM returned no routes');
                return [];
            }

            const coords = data.routes[0].geometry.coordinates;
            console.log(`Direction API returned ${coords.length} points`);
            return coords.map(([lng, lat]) => ({ lng, lat }));
        }

        // Multi-waypoint: chain pairwise
        const fullPath: Point[] = [];
        for (let i = 0; i < routes.length - 1; i++) {
            const from: [number, number] = [routes[i].lng, routes[i].lat];
            const to: [number, number] = [routes[i + 1].lng, routes[i + 1].lat];
            const data = await geoApi.route(from, to);

            if (!data.routes || data.routes.length === 0) {
                console.warn(`OSRM returned no route for segment ${i + 1}`);
                continue;
            }

            const segmentCoords = data.routes[0].geometry.coordinates;
            const segmentPoints = segmentCoords.map(([lng, lat]) => ({ lng, lat }));

            if (fullPath.length > 0 && segmentPoints.length > 0) {
                // Skip first point of subsequent segments to avoid duplicate at junction
                fullPath.push(...segmentPoints.slice(1));
            } else {
                fullPath.push(...segmentPoints);
            }
        }

        console.log(`Direction API returned ${fullPath.length} total points from ${routes.length - 1} segments`);
        return fullPath;

    } catch (error) {
        console.error('Direction API error:', error);
        return [];
    }
}

/**
 * Calculate the bounding box of an array of points.
 */
export function getBounds(points: Point[]): Bounds | undefined {
    if (points.length === 0) return undefined;
    let minLat = Infinity, maxLat = -Infinity;
    let minLng = Infinity, maxLng = -Infinity;
    for (const p of points) {
        if (p.lat < minLat) minLat = p.lat;
        if (p.lat > maxLat) maxLat = p.lat;
        if (p.lng < minLng) minLng = p.lng;
        if (p.lng > maxLng) maxLng = p.lng;
    }
    return [minLng, minLat, maxLng, maxLat];
}