/**
 * Trip form helpers (TripContentDetail): a trip's stop sequence, what is wrong
 * with its times, its summary, and the stop_times the trips API stores — and
 * the GTFS export writes — for it.
 */

import type { Route, Stop, StopTimeOptions, Time, Trip } from '../types';
import { formatDuration, normalizeTime, timeToSeconds } from './gtfsTime';

/** A stop's times as typed (HH:MM:SS) and its optional stop_times fields */
export type StopTimeForm = { arrivalTime: string; departureTime: string } & StopTimeOptions;

export type TripStopSequenceItem = {
    stopId: string;
    stopName: string;
    stopTime?: StopTimeForm;
};

export type TripStopTimePayload = {
    stop_sequence: number;
    stop_id: string;
    arrival_time: string;
    departure_time: string;
    stop_headsign?: string;
    pickup_type?: number;
    drop_off_type?: number;
    shape_dist_traveled?: number;
    timepoint?: number;
};

/** The route's stops in order, by stop_id (ids that match no stop are left out) */
export function routeStopSequence(route: Route, stops: readonly Stop[]): TripStopSequenceItem[] {
    const byId = new Map(stops.map(s => [s.id.value, s]));
    return route.stopIds.flatMap(stopId => {
        const stop = byId.get(stopId);
        return stop ? [{ stopId, stopName: stop.name.value || '' }] : [];
    });
}

const formatTime = (time: Time | null | undefined) =>
    time ? [time.hour, time.minute, time.second || 0].map(part => String(part).padStart(2, '0')).join(':') : '';

/** A saved trip's stops with their times and optional fields, for the form */
export function tripStopSequence(trip: Pick<Trip, 'stopTimes'>, stops: readonly Stop[]): TripStopSequenceItem[] {
    const byId = new Map(stops.map(s => [s.id.value, s]));
    return trip.stopTimes.map(({ stopId, arrivalTime, departureTime, ...options }) => ({
        stopId,
        stopName: byId.get(stopId)?.name.value || '',
        stopTime: { ...options, arrivalTime: formatTime(arrivalTime?.value), departureTime: formatTime(departureTime?.value) },
    }));
}

const optionalNumber = (value: string | undefined) => {
    const text = value?.trim();
    return text && Number.isFinite(Number(text)) ? Number(text) : undefined;
};

/**
 * stop_times for the trips API: every stop in order, numbered from 1. A missing
 * arrival/departure time copies the other. A stop with neither keeps empty times
 * and timepoint 0 (GTFS requires times where timepoint is 1).
 */
export function tripStopTimesPayload(sequence: readonly TripStopSequenceItem[]): TripStopTimePayload[] {
    return sequence
        .filter(s => s.stopId)
        .map(({ stopId, stopTime }, index) => {
            const arrival = stopTime?.arrivalTime?.trim() || stopTime?.departureTime?.trim() || '';
            const departure = stopTime?.departureTime?.trim() || arrival;
            return {
                stop_sequence: index + 1,
                stop_id: stopId,
                arrival_time: normalizeTime(arrival) ?? arrival,
                departure_time: normalizeTime(departure) ?? departure,
                stop_headsign: stopTime?.stopHeadsign?.trim() || undefined,
                pickup_type: optionalNumber(stopTime?.pickupType),
                drop_off_type: optionalNumber(stopTime?.dropOffType),
                shape_dist_traveled: optionalNumber(stopTime?.shapeDistTraveled),
                timepoint: arrival ? optionalNumber(stopTime?.timepoint) : 0,
            };
        });
}

export type StopTimeProblem = {
    field: 'arrivalTime' | 'departureTime';
    kind: 'format' | 'order';
    message: string;
    /** The rows the problem is between: it shows once one of them was touched */
    rows: number[];
};

type TimedStop = { stopTime?: { arrivalTime?: string; departureTime?: string } };

/**
 * What is wrong with each stop's times, in order: not a time, departure before
 * arrival, or arrival before the departure of the stop before it (the last one
 * with times: stops in between may have none).
 */
export function stopTimeProblems(sequence: readonly TimedStop[]): StopTimeProblem[][] {
    let previous: { row: number, departure: number } | null = null;
    return sequence.map(({ stopTime }, row) => {
        const problems: StopTimeProblem[] = [];
        for (const field of ['arrivalTime', 'departureTime'] as const) {
            if (stopTime?.[field]?.trim() && !normalizeTime(stopTime[field])) {
                problems.push({ field, kind: 'format', rows: [row], message: `${field === 'arrivalTime' ? 'arrival' : 'departure'} must be a time like 08:00:00` });
            }
        }
        const typedArrival = timeToSeconds(stopTime?.arrivalTime);
        const typedDeparture = timeToSeconds(stopTime?.departureTime);
        // One time stands for both, as it is saved
        const arrival = typedArrival ?? typedDeparture;
        const departure = typedDeparture ?? typedArrival;
        if (arrival === null || departure === null) return problems;
        if (departure < arrival) {
            problems.push({ field: 'departureTime', kind: 'order', rows: [row], message: "departure can't be before arrival" });
        }
        if (previous && arrival < previous.departure) {
            problems.push({
                field: typedArrival === null ? 'departureTime' : 'arrivalTime', kind: 'order', rows: [previous.row, row],
                message: "arrival can't be before the previous stop's departure",
            });
        }
        previous = { row, departure };
        return problems;
    });
}

/** "08:00:00 → 08:14:12 · 14 min 12 s · 7 stops"; a time that isn't known yet is "–" */
export function tripSummary(sequence: readonly TimedStop[]): string {
    const first = sequence[0]?.stopTime;
    const last = sequence[sequence.length - 1]?.stopTime;
    const start = normalizeTime(first?.departureTime) ?? normalizeTime(first?.arrivalTime);
    const end = normalizeTime(last?.arrivalTime) ?? normalizeTime(last?.departureTime);
    const seconds = start && end ? timeToSeconds(end)! - timeToSeconds(start)! : -1;
    return [
        `${start ?? '–'} → ${end ?? '–'}`,
        ...(seconds >= 0 ? [formatDuration(seconds)] : []),
        `${sequence.length} ${sequence.length === 1 ? 'stop' : 'stops'}`,
    ].join(' · ');
}
