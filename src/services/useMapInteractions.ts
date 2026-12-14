import type { Bounds, Point } from "../types";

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