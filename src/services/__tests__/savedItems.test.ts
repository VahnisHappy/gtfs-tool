/**
 * The left-panel lists show saved items only: an item being created appears
 * only in the right panel ("new …") until it's saved.
 */
import { describe, expect, it } from 'vitest';
import { isSaved, savedDisplayOrder } from '../savedItems';
import type { Calendar, Route, Stop, Trip } from '../../types';

describe('savedDisplayOrder', () => {
    it('leaves out a new route, sorted by id otherwise', () => {
        const routes = [
            { id: { value: 'route_002' } }, { id: { value: '' }, isNew: true }, { id: { value: 'route_001' } },
        ] as unknown as Route[];
        expect(savedDisplayOrder(routes, isSaved.route)).toEqual([2, 0]);
    });

    it('leaves out a new stop (it has its free id already)', () => {
        const stops = [{ id: { value: 'a' } }, { id: { value: 'b' }, isNew: true }] as unknown as Stop[];
        expect(savedDisplayOrder(stops, isSaved.stop)).toEqual([0]);
    });

    it('leaves out a calendar or trip without an id', () => {
        const calendars = [{ id: { value: '' } }, { id: { value: 'weekday' } }] as unknown as Calendar[];
        const trips = [{ id: { value: '' } }] as unknown as Trip[];
        expect(savedDisplayOrder(calendars, isSaved.calendar)).toEqual([1]);
        expect(savedDisplayOrder(trips, isSaved.trip)).toEqual([]);
    });
});
