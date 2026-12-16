/**
 * What a detail panel still needs before it can save (the same rule new and
 * editing): the GTFS-required fields, by name (read to screen readers with the blocked
 * save button: "incomplete: …"; each also has its own red message in the panel). An empty list means save is on. The id comes first: it must be
 * typed (the suggested id is only the field's placeholder).
 */

import { validPosition } from './stopPlacement';
import { MIN_ROUTE_STOPS } from './stripMap';
import { normalizeTime } from './gtfsTime';
import { stopTimeProblems } from './tripStopTimes';

export function stopMissing(form: { id: string | undefined, name: string | undefined, lat: number | null | undefined, lon: number | null | undefined }): string[] {
    const missing: string[] = [];
    if (!form.id?.trim()) missing.push('stop id');
    if (!form.name?.trim()) missing.push('stop name');
    if (!validPosition(form.lat, form.lon)) missing.push('location');
    return missing;
}

export function routeMissing(form: { id: string | undefined, name: string | undefined, routeType: number | string | null | undefined, stopCount: number }): string[] {
    const missing: string[] = [];
    if (!form.id?.trim()) missing.push('route id');
    if (!form.name?.trim()) missing.push('route name');
    if (form.routeType === null || form.routeType === undefined || form.routeType === '' || Number.isNaN(Number(form.routeType))) {
        missing.push('route type');
    }
    if (form.stopCount < MIN_ROUTE_STOPS) missing.push(`${MIN_ROUTE_STOPS} stops`);
    return missing;
}

type ExceptionInput = { date: string | null | undefined, type: string | undefined };

/** What is wrong with each exception row, in order: no date, no type, or a date an earlier row already has */
export function exceptionProblems(exceptions: readonly ExceptionInput[]): { noDate: boolean, noType: boolean, duplicate: boolean }[] {
    const seen = new Set<string>();
    return exceptions.map(({ date, type }) => {
        const duplicate = !!date && seen.has(date);
        if (date) seen.add(date);
        return { noDate: !date, noType: type !== '1' && type !== '2', duplicate };
    });
}

/** Dates as YYYY-MM-DD ('' = none) */
export function calendarMissing(form: {
    id: string | undefined,
    startDate: string | undefined,
    endDate: string | undefined,
    days: readonly (number | boolean | undefined)[],
    /** Exception dates: type "1" (service added) with a date counts as a day the service runs */
    exceptions: readonly ExceptionInput[],
}): string[] {
    const missing: string[] = [];
    if (!form.id?.trim()) missing.push('service id');
    if (!form.startDate) missing.push('start date');
    if (!form.endDate) missing.push('end date');
    else if (form.startDate && form.endDate < form.startDate) missing.push('end date on or after start date');
    const runsOnADay = form.days.some(d => d === true || d === 1);
    const addedDate = form.exceptions.some(e => !!e.date && e.type === '1');
    if (!runsOnADay && !addedDate) missing.push('an operating day or added date');
    const problems = exceptionProblems(form.exceptions);
    if (problems.some(p => p.noDate)) missing.push('a date for every exception');
    if (problems.some(p => p.noType)) missing.push('service added or removed for every exception');
    if (problems.some(p => p.duplicate)) missing.push('exception dates listed only once');
    return missing;
}

const hasTimes = (stopTime: { arrivalTime?: string, departureTime?: string } | undefined) =>
    normalizeTime(stopTime?.arrivalTime) !== null && normalizeTime(stopTime?.departureTime) !== null;

export function tripMissing(form: {
    id: string | undefined,
    routeId: string | undefined,
    serviceId: string | undefined,
    stopSequence: readonly { stopTime?: { arrivalTime?: string, departureTime?: string } }[],
}): string[] {
    const missing: string[] = [];
    if (!form.id?.trim()) missing.push('trip id');
    if (!form.routeId) missing.push('route');
    if (!form.serviceId) missing.push('calendar');
    const sequence = form.stopSequence;
    if (sequence.length === 0) {
        missing.push('first and last stop times');
    } else {
        const firstOk = hasTimes(sequence[0].stopTime);
        const lastOk = sequence.length === 1 || hasTimes(sequence[sequence.length - 1].stopTime);
        if (!firstOk && !lastOk) missing.push('first and last stop times');
        else if (!firstOk) missing.push('first stop times');
        else if (!lastOk) missing.push('last stop times');
    }
    const problems = stopTimeProblems(sequence).flat();
    if (problems.some(p => p.kind === 'format')) missing.push('stop times as HH:MM:SS');
    if (problems.some(p => p.kind === 'order')) missing.push('stop times in order');
    return missing;
}
