import { describe, expect, it } from 'vitest';
import { indexesSortedById, naturalCompare } from '../naturalSort';
import { hasMoreBelow } from '../../components/molecules/scrollFade';

describe('natural sort of IDs', () => {
    it('compares numbers inside IDs by value, ignoring case', () => {
        const ids = ['station_10', 'station_2', 'Station_1', 'route_003', 'route_10', 'route_2'];
        expect([...ids].sort(naturalCompare)).toEqual(['route_2', 'route_003', 'route_10', 'Station_1', 'station_2', 'station_10']);
    });

    it('gives display positions and leaves the list itself alone', () => {
        const stops = [{ id: 'station_10' }, { id: 'station_2' }, { id: 'station_1' }];
        const order = indexesSortedById(stops, s => s.id);
        expect(order).toEqual([2, 1, 0]);
        expect(order.map(i => stops[i].id)).toEqual(['station_1', 'station_2', 'station_10']);
        expect(stops.map(s => s.id)).toEqual(['station_10', 'station_2', 'station_1']);
    });

    it('keeps unsaved items (no ID yet) last, in their order', () => {
        const items = [{ id: '' }, { id: 'b' }, { id: '' }, { id: 'a' }];
        expect(indexesSortedById(items, i => i.id)).toEqual([3, 1, 0, 2]);
    });
});

describe('scroll fade', () => {
    it('shows while content is below the visible part', () => {
        expect(hasMoreBelow(1000, 0, 400)).toBe(true);
        expect(hasMoreBelow(1000, 598, 400)).toBe(true); // 2 px left
    });

    it('hides at the end, within 1 px for fractional scroll positions, and when nothing overflows', () => {
        expect(hasMoreBelow(1000, 600, 400)).toBe(false);
        expect(hasMoreBelow(1000, 599.5, 400)).toBe(false);
        expect(hasMoreBelow(300, 0, 400)).toBe(false);
    });
});
