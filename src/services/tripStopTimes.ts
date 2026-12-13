/**
 * Trip form helpers (TripContentDetail): a route's stop sequence, and the
 * stop_times the trips API stores — and the GTFS export writes — for it.
 */

import type { Route, Stop } from '../types';

export type TripStopSequenceItem = {
    stopId: string;
    stopName: string;
    stopTime?: { arrivalTime: string; departureTime: string };
};

export type TripStopTimePayload = {
    stop_sequence: number;
    stop_id: string;
    arrival_time: string;
    departure_time: string;
};

/** The route's stops in order, by stop_id (ids that match no stop are left out) */
export function routeStopSequence(route: Route, stops: readonly Stop[]): TripStopSequenceItem[] {
    const byId = new Map(stops.map(s => [s.id.value, s]));
    return route.stopIds.flatMap(stopId => {
        const stop = byId.get(stopId);
        return stop ? [{ stopId, stopName: stop.name.value || '' }] : [];
    });
}

/**
 * stop_times for the trips API: stops with an arrival or departure time, in
 * order, numbered from 1; a missing arrival/departure time copies the other.
 */
export function tripStopTimesPayload(sequence: readonly TripStopSequenceItem[]): TripStopTimePayload[] {
    return sequence
        .filter(s => s.stopId && (s.stopTime?.arrivalTime || s.stopTime?.departureTime))
        .map((s, index) => ({
            stop_sequence: index + 1,
            stop_id: s.stopId,
            arrival_time: s.stopTime?.arrivalTime || s.stopTime?.departureTime || '00:00:00',
            departure_time: s.stopTime?.departureTime || s.stopTime?.arrivalTime || '00:00:00',
        }));
}
