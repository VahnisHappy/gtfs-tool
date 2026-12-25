/**
 * The map's marker sizes moved out of the Mapbox layers into theme/mapMarkers.ts
 * unchanged: the expressions are the ones the layers had, and atZoom (the
 * gallery's sizes) follows Mapbox's interpolation.
 */
import { describe, expect, it } from 'vitest';
import { ANCHOR_PIN, PLAN_LINES, POI_DOT, REAL_STOP_ICON_SIZE, STATION_HIGHLIGHT, STATION_ICON_SIZE, atZoom, zoomInterpolate } from '../mapMarkers';

describe('map marker sizes', () => {
    it('build the zoom expressions the POI layer had', () => {
        expect(zoomInterpolate(POI_DOT.radius)).toEqual(['interpolate', ['linear'], ['zoom'], 12, 3, 17, 7]);
        expect(zoomInterpolate(POI_DOT.rim)).toEqual(['interpolate', ['linear'], ['zoom'], 12, 0.5, 17, 1.5]);
        expect(POI_DOT.opacity).toEqual({ full: 0.9, faded: 0.3 });
    });

    it('keep the pin, ring, icon and line sizes', () => {
        expect(ANCHOR_PIN).toEqual({ radius: 10, outline: 1.5, letterSize: 12, font: ['DIN Pro Bold', 'Arial Unicode MS Bold'] });
        expect(STATION_HIGHLIGHT).toEqual({ radius: 16, fillOpacity: 0.3, outline: 2 });
        expect([REAL_STOP_ICON_SIZE, STATION_ICON_SIZE]).toEqual([20, 22]);
        expect(PLAN_LINES).toEqual({
            route: { accepted: 4, reviewing: 3, reviewingOpacity: 0.6 },
            imported: 3,
            dashed: { width: 2, dash: [2, 1.5] },
            corridor: { width: 1.5, dash: [3, 2] },
        });
    });

    it('interpolate linearly between stops and hold at the ends', () => {
        expect(atZoom(POI_DOT.radius, 10)).toBe(3);
        expect(atZoom(POI_DOT.radius, 14.5)).toBe(5);
        expect(atZoom(POI_DOT.radius, 17)).toBe(7);
        expect(atZoom(POI_DOT.radius, 20)).toBe(7);
        // The largest dot is 17 px across: the rim is outside the radius
        expect(2 * (atZoom(POI_DOT.radius, 17) + atZoom(POI_DOT.rim, 17))).toBe(17);
    });
});
