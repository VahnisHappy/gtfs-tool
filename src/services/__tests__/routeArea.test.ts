import { describe, expect, it } from 'vitest';
import type { Point, POI } from '../../types';
import { haversine } from '../../factory';
import {
    POI_QUERY_MAX_VERTICES,
    distanceToPath,
    filterPOIsNearPath,
    routeBufferGeoJSON,
    routeQueryRing,
    simplifyPath,
} from '../routeArea';

/** A long, wiggly loop (~2000 points) like a real GTFS shape */
function wigglyLoop(n = 2000): Point[] {
    const center = { lat: -33.45, lng: -70.66 }; // southern/western hemisphere on purpose
    return Array.from({ length: n }, (_, i) => {
        const t = (i / (n - 1)) * 2 * Math.PI;
        const r = 0.03 + 0.004 * Math.sin(17 * t); // ~3 km radius with bumps
        return { lat: center.lat + r * Math.sin(t), lng: center.lng + r * Math.cos(t) / Math.cos((center.lat * Math.PI) / 180) };
    });
}

/** Ray casting point-in-ring */
function inRing(p: Point, ring: Point[]): boolean {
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

function poiAt(p: Point, id: number): POI {
    return { id: String(id), name: '', categoryLabel: 'food', coordinates: [p.lng, p.lat], weight: 1 };
}

describe('routeArea', () => {
    const shape = wigglyLoop();
    const meters = 700;

    it('query ring fits the backend vertex limit and is closed', () => {
        const ring = routeQueryRing(shape, meters);
        expect(ring.length).toBeLessThanOrEqual(POI_QUERY_MAX_VERTICES);
        expect(ring[0]).toEqual(ring[ring.length - 1]);
    });

    it('query ring contains every point within the buffer distance of the shape', () => {
        const ring = routeQueryRing(shape, meters);
        // Points exactly `meters` away from shape vertices, perpendicular to the path on both sides
        const kLat = 1 / 111_320;
        let checked = 0;
        for (let i = 1; i < shape.length - 1; i += 1) {
            const a = shape[i - 1], b = shape[i + 1];
            const kLng = kLat / Math.cos((shape[i].lat * Math.PI) / 180);
            const dx = (b.lng - a.lng) / kLng, dy = (b.lat - a.lat) / kLat;
            const len = Math.hypot(dx, dy);
            for (const side of [1, -1]) {
                const p = {
                    lat: shape[i].lat + side * (dx / len) * meters * 0.999 * kLat,
                    lng: shape[i].lng - side * (dy / len) * meters * 0.999 * kLng,
                };
                if (distanceToPath(p, shape) <= meters) {
                    expect(inRing(p, ring)).toBe(true);
                    checked++;
                }
            }
        }
        expect(checked).toBeGreaterThan(2000);
    });

    it('filterPOIsNearPath keeps exactly the POIs within the buffer distance', () => {
        const near = { lat: shape[0].lat + 600 / 111_320, lng: shape[0].lng }; // ~600 m north of the start
        const far = { lat: -33.45, lng: -70.66 }; // loop center, ~3 km from the path
        const kept = filterPOIsNearPath([poiAt(near, 1), poiAt(far, 2)], shape, meters);
        expect(kept.map(p => p.id)).toEqual(['1']);
    });

    it('distanceToPath agrees with haversine to a vertex', () => {
        const p = { lat: shape[0].lat + 0.001, lng: shape[0].lng };
        expect(distanceToPath(p, [shape[0], shape[0]])).toBeCloseTo(haversine(p, shape[0]), -1);
    });

    it('simplifyPath keeps endpoints and every dropped point within tolerance', () => {
        const simplified = simplifyPath(shape, 50);
        expect(simplified[0]).toEqual(shape[0]);
        expect(simplified[simplified.length - 1]).toEqual(shape[shape.length - 1]);
        expect(simplified.length).toBeLessThan(shape.length);
        for (const p of shape) expect(distanceToPath(p, simplified)).toBeLessThanOrEqual(50.001);
    });

    it('display buffer is built from the full shape', () => {
        const feature = routeBufferGeoJSON(shape, meters);
        expect(feature?.geometry.type).toMatch(/Polygon/);
    });
});
