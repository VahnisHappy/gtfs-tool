/**
 * What the delete confirmation shows: routes a stop is removed from, routes
 * deleted with it (fewer than 2 stops left), and trips that block the delete.
 */

import { describe, expect, it } from 'vitest';
import type { Route, Trip } from '../../types';
import { calendarDeleteImpact, routeDeleteImpact, stopDeleteImpact } from '../deleteImpact';

const route = (id: string, stopIds: string[]): Route => ({
    id: { value: id }, name: { value: id }, routeType: 3, stopIds, path: [], color: '#000', edit: false,
});
const trip = (id: string, routeId: string | null, serviceId: string | null, stopIds: string[] = []): Trip => ({
    id: { value: id }, routeId, serviceId,
    stopTimes: stopIds.map(stopId => ({ arrivalTime: { value: null }, departureTime: { value: null }, stopId })),
});

const routes = [
    route('R10', ['s1', 's2', 's3']),
    route('R2', ['s1', 's2', 's4']),
    route('R3', ['s3', 's4']),
    route('R4', ['s5', 's6']),
];

describe('stopDeleteImpact', () => {
    it('a stop used by routes only: lists the routes, nothing blocks', () => {
        expect(stopDeleteImpact('s1', routes, [])).toEqual({
            blockingTrips: [], routesUpdated: ['R2', 'R10'], routesDeleted: [],
        });
    });

    it('a route left with fewer than 2 stops is listed for deletion', () => {
        expect(stopDeleteImpact('s3', routes, [])).toEqual({
            blockingTrips: [], routesUpdated: ['R10'], routesDeleted: ['R3'],
        });
    });

    it('is blocked by trips that stop there', () => {
        const trips = [trip('T2', 'R10', 'WK', ['s1', 's2']), trip('T1', 'R2', 'WK', ['s1']), trip('T3', 'R4', 'WK', ['s5'])];
        expect(stopDeleteImpact('s1', routes, trips).blockingTrips).toEqual(['T1', 'T2']);
    });

    it('is blocked by trips on a route the delete would remove', () => {
        const trips = [trip('T9', 'R3', 'WK', [])];
        const impact = stopDeleteImpact('s4', routes, trips);
        expect(impact.routesDeleted).toEqual(['R3']);
        expect(impact.blockingTrips).toEqual(['T9']);
    });

    it('an unused stop has no impact', () => {
        expect(stopDeleteImpact('s99', routes, [trip('T1', 'R4', 'WK', ['s5'])])).toEqual({
            blockingTrips: [], routesUpdated: [], routesDeleted: [],
        });
    });
});

describe('routeDeleteImpact / calendarDeleteImpact', () => {
    const trips = [trip('T10', 'R1', 'WK'), trip('T2', 'R1', 'SA'), trip('T3', 'R2', 'WK'), trip('T4', null, null)];

    it('a route used by trips is blocked, listing them in natural order', () => {
        expect(routeDeleteImpact('R1', trips).blockingTrips).toEqual(['T2', 'T10']);
        expect(routeDeleteImpact('R9', trips).blockingTrips).toEqual([]);
    });

    it('a calendar used by trips is blocked', () => {
        expect(calendarDeleteImpact('WK', trips).blockingTrips).toEqual(['T3', 'T10']);
        expect(calendarDeleteImpact('SU', trips).blockingTrips).toEqual([]);
    });
});
