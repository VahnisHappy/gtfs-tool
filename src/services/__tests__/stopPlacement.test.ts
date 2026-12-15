import { describe, expect, it } from 'vitest';
import { suggestStopId } from '../uniqueIds';
import { coordinateError, nearbyStop, validPosition } from '../stopPlacement';

describe('a new stop\'s suggested id follows the project\'s pattern', () => {
    it('the most common prefix, numbered after its highest', () => {
        expect(suggestStopId(['station_001', 'station_035', 'station_012', 'depot', 'stop_9'])).toBe('station_036');
    });

    it('keeps the separator and the padding of the existing ids', () => {
        expect(suggestStopId(['BKK-0041', 'BKK-0042'])).toBe('BKK-0043');
        expect(suggestStopId(['s1', 's2', 's7'])).toBe('s8');
        expect(suggestStopId(['weekday_01', 'weekday_02'])).toBe('weekday_03');
    });

    it('skips an id already taken', () => {
        expect(suggestStopId(['a_001', 'a_002', 'a_003'])).toBe('a_004');
    });

    it('stop_001 for an empty project, or one whose ids follow no pattern', () => {
        expect(suggestStopId([])).toBe('stop_001');
        expect(suggestStopId(['depot', 'central'])).toBe('stop_001');
        expect(suggestStopId(['depot', 'stop_001'])).toBe('stop_002');
    });
});

describe('a new stop\'s position', () => {
    it('lat within -90..90 and lon within -180..180; empty is not an error (yet)', () => {
        expect(coordinateError(13.7, 'lat')).toBeNull();
        expect(coordinateError(-90, 'lat')).toBeNull();
        expect(coordinateError(90.1, 'lat')).toBe('latitude must be between -90 and 90');
        expect(coordinateError(-180.5, 'lng')).toBe('longitude must be between -180 and 180');
        expect(coordinateError(null, 'lat')).toBeNull();
        expect(coordinateError(Number.NaN, 'lng')).toBe('longitude must be a number');
    });

    it('a position only when both are set and valid (never 0 for empty)', () => {
        expect(validPosition(13.7, 100.5)).toEqual({ lat: 13.7, lng: 100.5 });
        expect(validPosition(null, 100.5)).toBeNull();
        expect(validPosition(13.7, null)).toBeNull();
        expect(validPosition(95, 100.5)).toBeNull();
        expect(validPosition(0, 0)).toEqual({ lat: 0, lng: 0 });
    });

    it('the nearest other stop within 10 m, leaving out the new stop itself', () => {
        const stops = [
            { id: { value: 'a' }, lat: 13.75, lng: 100.54 },
            { id: { value: 'b' }, lat: 13.75005, lng: 100.54 },
            { id: { value: 'self' }, lat: 13.75002, lng: 100.54 },
        ];
        expect(nearbyStop({ lat: 13.75002, lng: 100.54 }, stops, 2)?.id).toBe('a');
        expect(nearbyStop({ lat: 13.76, lng: 100.54 }, stops, 2)).toBeNull();
    });
});
