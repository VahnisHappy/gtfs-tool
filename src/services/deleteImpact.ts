/**
 * What deleting a stop, route or calendar would do, worked out from the
 * loaded data the same way the backend decides (backend common/delete-guards):
 * the delete confirmation shows it before anything is sent. The backend checks
 * again and answers 409 with the blocking trips if the data changed meanwhile.
 */

import type { Route, Trip } from '../types';
import { naturalCompare } from './naturalSort';

export type DeleteImpact = {
    /** Trips that use the item (or a route its delete would remove): the delete is blocked */
    blockingTrips: string[];
    /** Stops: routes that keep 2+ stops and lose this one */
    routesUpdated: string[];
    /** Stops: routes left with fewer than 2 stops, deleted with the stop */
    routesDeleted: string[];
};

const sortedUnique = (ids: string[]) => [...new Set(ids)].sort(naturalCompare);

export function stopDeleteImpact(stopId: string, routes: readonly Route[], trips: readonly Trip[]): DeleteImpact {
    const routesUpdated: string[] = [];
    const routesDeleted: string[] = [];
    for (const route of routes) {
        if (!route.stopIds.includes(stopId)) continue;
        const remaining = route.stopIds.filter(id => id !== stopId);
        (remaining.length < 2 ? routesDeleted : routesUpdated).push(route.id.value);
    }
    const blockingTrips = trips
        .filter(t => t.stopTimes.some(st => st.stopId === stopId) || (t.routeId !== null && routesDeleted.includes(t.routeId)))
        .map(t => t.id.value);
    return { blockingTrips: sortedUnique(blockingTrips), routesUpdated: sortedUnique(routesUpdated), routesDeleted: sortedUnique(routesDeleted) };
}

export function routeDeleteImpact(routeId: string, trips: readonly Trip[]): DeleteImpact {
    return { blockingTrips: sortedUnique(trips.filter(t => t.routeId === routeId).map(t => t.id.value)), routesUpdated: [], routesDeleted: [] };
}

export function calendarDeleteImpact(serviceId: string, trips: readonly Trip[]): DeleteImpact {
    return { blockingTrips: sortedUnique(trips.filter(t => t.serviceId === serviceId).map(t => t.id.value)), routesUpdated: [], routesDeleted: [] };
}
