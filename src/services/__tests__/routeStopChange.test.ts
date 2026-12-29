/**
 * Trips after their route's stops change in the app (the backend marks them by
 * the same rule): which trips a new stop list affects, which of them "update
 * trips" may change, and a trip's stops refitted to the route's current list.
 */
import { describe, expect, it } from 'vitest';
import { keepOldStopsNote, refitTripStops, routeStopsFor, runsOtherDirection, stopChangeImpact, withoutDirectionStops } from '../routeStopChange';
import { cumulativeDistances } from '../../factory';
import type { Route, RouteVariant, Stop, Time, Trip } from '../../types';

const at = (hour: number, minute: number): { value: Time } => ({ value: { hour, minute, second: 0 } });
const trip = (id: string, stopIds: string[], directionId?: number): Trip => ({
    id: { value: id }, routeId: 'R1', serviceId: 'wk',
    stopTimes: stopIds.map((stopId, i) => ({ stopId, arrivalTime: at(8, i * 10), departureTime: at(8, i * 10) })),
    ...(directionId !== undefined ? { directionId } : {}),
});
const ids = (trips: Trip[]) => trips.map(t => t.id.value);
const list = (stopIds: string[]) => ({ stopIds });

describe('which trips a new stop list affects', () => {
    const route = { stopIds: ['a', 'b', 'c', 'd'] };
    const trips = [
        trip('FULL', ['a', 'b', 'c', 'd']),
        trip('SHORT', ['a', 'b']),
        trip('SHORT_C', ['b', 'c']),
        trip('LOOP', ['a', 'b', 'c', 'd', 'a']),
        trip('EMPTY', []),
    ];

    it('the same list (only the line changed): none', () => {
        expect(stopChangeImpact(route, list(['a', 'b', 'c', 'd']), trips)).toEqual({ affected: [], updatable: [], otherDirection: [] });
    });

    it('a trip on exactly the old list can be updated; a short run or loop on a dropped stop is only marked', () => {
        const { affected, updatable } = stopChangeImpact(route, list(['a', 'b', 'e', 'd']), trips);
        expect(ids(affected)).toEqual(['FULL', 'SHORT_C', 'LOOP']);
        expect(ids(updatable)).toEqual(['FULL']);
    });

    it('a stop added only: trips on the old list, not a short run or loop', () => {
        const { affected, updatable } = stopChangeImpact(route, list(['a', 'b', 'x', 'c', 'd']), trips);
        expect(ids(affected)).toEqual(['FULL']);
        expect(ids(updatable)).toEqual(['FULL']);
    });

    it('the stops in another order: trips on the old list', () => {
        expect(ids(stopChangeImpact(route, list(['a', 'c', 'b', 'd']), trips).affected)).toEqual(['FULL']);
    });

    it('an imported route: only trips in the direction its own list mirrors', () => {
        const variant = (directionId: number, stopIds: string[]) => ({ directionId, stopIds } as RouteVariant);
        const imported = { stopIds: ['a', 'b', 'c'], variants: [variant(0, ['a', 'b', 'c']), variant(1, ['c', 'b', 'a'])] };
        const both = [trip('OUT', ['a', 'b', 'c'], 0), trip('BACK', ['c', 'b', 'a'], 1)];
        expect(ids(stopChangeImpact(imported, { ...imported, stopIds: ['a', 'c'] }, both).affected)).toEqual(['OUT']);
        expect(routeStopsFor({ ...imported, stopIds: ['a', 'c'] }, 1)).toEqual(['c', 'b', 'a']);
        expect(routeStopsFor({ ...imported, stopIds: ['a', 'c'] }, 0)).toEqual(['a', 'c']);
    });

    it('the planner replacing an imported route: trips in both directions, the return trips never updated together', () => {
        const variant = (directionId: number, stopIds: string[]) => ({ directionId, stopIds, path: [] } as unknown as RouteVariant);
        const imported = { stopIds: ['a', 'b', 'c'], variants: [variant(0, ['a', 'b', 'c']), variant(1, ['c', 'b', 'a'])] };
        const both = [trip('OUT', ['a', 'b', 'c'], 0), trip('BACK', ['c', 'b', 'a'], 1), trip('BACK_SHORT', ['c', 'b'], 1)];
        const replaced = withoutDirectionStops({ stopIds: ['p1', 'p2', 'p3'], variants: imported.variants });
        const { affected, updatable, otherDirection } = stopChangeImpact(imported, replaced, both);
        expect(ids(affected)).toEqual(['OUT', 'BACK', 'BACK_SHORT']);
        expect(ids(updatable)).toEqual(['OUT']);
        expect(ids(otherDirection)).toEqual(['BACK', 'BACK_SHORT']);
        // Afterwards the route's stops hold for every direction; the directions' lines stay
        expect(routeStopsFor(replaced, 1)).toEqual(['p1', 'p2', 'p3']);
        expect(replaced.variants.map(v => v.stopIds)).toEqual([[], []]);
    });

    it('a route built in the app: a trip in direction 1 on the old list runs the other way, so it is not updated with the rest', () => {
        const app = { stopIds: ['a', 'b', 'c'] };
        const trips = [trip('OUT', ['a', 'b', 'c'], 0), trip('NONE', ['a', 'b', 'c']), trip('BACK', ['a', 'b', 'c'], 1)];
        const { affected, updatable, otherDirection } = stopChangeImpact(app, list(['a', 'c']), trips);
        expect(ids(affected)).toEqual(['OUT', 'NONE', 'BACK']);
        expect(ids(updatable)).toEqual(['OUT', 'NONE']);
        expect(ids(otherDirection)).toEqual(['BACK']);
        expect(runsOtherDirection({}, 1)).toBe(true);
        expect(runsOtherDirection({}, null)).toBe(false);
        expect(runsOtherDirection({ variants: [{ directionId: 1 } as RouteVariant] }, 1)).toBe(false);
    });

    it('the note before saving', () => {
        expect(keepOldStopsNote(3)).toBe('3 trips use this route. They keep their old stops until you update them.');
        expect(keepOldStopsNote(1)).toBe('1 trip uses this route. It keeps its old stops until you update it.');
    });
});

describe("a trip's stops refitted to the route", () => {
    const p = (lat: number, lng: number) => ({ lat, lng });
    // A straight road east: a at 0, b at 1 km, e (and c) at 2 km, d at 4 km (about)
    const path = [p(0, 0), p(0, 0.036)];
    const stop = (id: string, lng: number): Stop => ({ id: { value: id }, name: { value: `Stop ${id}` }, lat: 0, lng });
    const stops = [stop('a', 0), stop('b', 0.009), stop('c', 0.018), stop('e', 0.018), stop('d', 0.036)];
    const route: Pick<Route, 'id' | 'stopIds' | 'path' | 'variants'> = { id: { value: 'R1' }, stopIds: ['a', 'b', 'e', 'd'], path };
    const row = (stopId: string, arrivalTime: string, departureTime = arrivalTime, extra = {}) => ({
        stopId, stopName: `Stop ${stopId}`, stopTime: { arrivalTime, departureTime, ...extra },
    });
    const sequence = [
        row('a', '08:00:00', '08:00:30', { pickupType: '1' }),
        row('b', '08:05:00', '08:05:30', { shapeDistTraveled: '9.9' }),
        row('c', '08:10:00'),
        row('d', '08:30:00'),
    ];

    it('keeps the first and last times and those of stops that stay; a new stop gets times by distance between them', () => {
        const rows = refitTripStops(sequence, route, route.stopIds, stops);
        expect(rows.map(r => [r.stopId, r.stopTime?.arrivalTime, r.stopTime?.departureTime])).toEqual([
            ['a', '08:00:00', '08:00:30'],
            ['b', '08:05:00', '08:05:30'],
            // e is a third of the way from b (1 km, departs 08:05:30) to d (4 km, arrives 08:30:00): 8 min 10 s after b
            ['e', '08:13:40', '08:13:40'],
            ['d', '08:30:00', '08:30:00'],
        ]);
        // The first stop's other fields stay with it
        expect(rows[0].stopTime?.pickupType).toBe('1');
    });

    it('measures the distances along the shape again, on the route\'s line', () => {
        const rows = refitTripStops(sequence, route, route.stopIds, stops);
        const total = cumulativeDistances(path)[1] / 1000;
        expect(rows.map(r => Number(r.stopTime?.shapeDistTraveled))).toEqual([0, total / 4, total / 2, total].map(km => Number(km.toFixed(3))));
        // b's old distance (9.9, on the old line) is not kept
        expect(rows[1].stopTime?.shapeDistTraveled).not.toBe('9.9');
    });

    it('new end stops take the trip\'s first and last times', () => {
        const rows = refitTripStops(sequence, { ...route, stopIds: ['b', 'e'] }, ['b', 'e'], stops);
        expect(rows.map(r => [r.stopId, r.stopTime?.arrivalTime, r.stopTime?.departureTime])).toEqual([
            ['b', '08:00:00', '08:00:30'],
            ['e', '08:30:00', '08:30:00'],
        ]);
    });

    it('says why it cannot', () => {
        const noEnd = [row('a', ''), row('b', '08:05:00'), row('d', '08:30:00')];
        expect(() => refitTripStops(noEnd, route, route.stopIds, stops)).toThrow('it has no time at its first or last stop');
        expect(() => refitTripStops(sequence, route, ['a', 'gone', 'd'], stops)).toThrow('stop gone not found');
        expect(() => refitTripStops(sequence, route, ['a'], stops)).toThrow('route R1 has fewer than 2 stops');
    });
});
