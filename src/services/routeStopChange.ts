/**
 * Trips after their route's stops change in the app (route panel, planner
 * replace). The backend marks the affected trips when the route is saved
 * (backend routes/route-stop-change.ts, the same rule); here the rule gives
 * the count shown before saving and the trips "update trips" may change, and
 * refitTripStops gives a trip the route's current stops.
 */

import type { Route, Stop, Trip } from '../types';
import { stopDistancesAlongRoute } from './autoStopTimes';
import { secondsToTime, timeToSeconds } from './gtfsTime';
import { tripStopSequence, type TripStopSequenceItem } from './tripStopTimes';

type RouteStops = Pick<Route, 'stopIds' | 'variants'>;

const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((id, i) => id === b[i]);

/**
 * Whether the route's own stop list (what the app edits) describes trips in
 * this direction: every trip on a route built in the app; on an imported
 * route only the first direction, which its own list mirrors.
 */
export function runsOwnList(route: Pick<Route, 'variants'>, direction: number | null | undefined): boolean {
    const first = route.variants?.[0];
    return !first || (direction ?? null) === (first.directionId ?? null);
}

/** The route's current stops for a trip in this direction */
export function routeStopsFor(route: RouteStops, direction: number | null | undefined): string[] {
    if (runsOwnList(route, direction)) return route.stopIds;
    return route.variants?.find(v => (v.directionId ?? null) === (direction ?? null))?.stopIds ?? route.stopIds;
}

/**
 * The trips a new stop list affects, in the changed direction: those whose
 * stops were exactly the old list (`updatable`: "update trips" gives them the
 * new list), and those that visit a stop the new list dropped (a short run or
 * a loop: checked one by one). The same list: none.
 */
export function stopChangeImpact(before: RouteStops, newStopIds: readonly string[], trips: readonly Trip[]): { affected: Trip[], updatable: Trip[] } {
    const old = before.stopIds;
    if (same(old, newStopIds)) return { affected: [], updatable: [] };
    const kept = new Set(newStopIds);
    const removed = new Set(old.filter(id => !kept.has(id)));
    const affected: Trip[] = [];
    const updatable: Trip[] = [];
    for (const trip of trips) {
        const stops = trip.stopTimes.map(st => st.stopId);
        if (stops.length === 0 || !runsOwnList(before, trip.directionId)) continue;
        if (same(stops, old)) {
            affected.push(trip);
            updatable.push(trip);
        } else if (stops.some(id => removed.has(id))) {
            affected.push(trip);
        }
    }
    return { affected, updatable };
}

/** "3 trips use this route. They keep their old stops until you update them." */
export function keepOldStopsNote(count: number): string {
    return count === 1
        ? '1 trip uses this route. It keeps its old stops until you update it.'
        : `${count} trips use this route. They keep their old stops until you update them.`;
}

const seconds = (time: string | undefined) => timeToSeconds(time?.trim() || null);

/**
 * The trip's stops as the route's current list, for the form or "update trips":
 * the first and last stop keep the trip's first and last times, a stop that
 * stays keeps its times and optional fields, and every other stop gets times
 * from its distance along the route's line between the stops with times
 * before and after it (the "fill in times" measure, at the speed those times
 * give). Distances along the shape are measured again on the current line.
 * Throws what to show when it can't (a missing time at either end, a stop
 * not found, stops that don't follow the line).
 */
export function refitTripStops(
    sequence: readonly TripStopSequenceItem[],
    route: Pick<Route, 'id' | 'stopIds' | 'path' | 'variants'>,
    newStopIds: readonly string[],
    stops: readonly Stop[],
): TripStopSequenceItem[] {
    if (newStopIds.length < 2) throw new Error(`route ${route.id.value} has fewer than 2 stops`);
    const first = sequence[0]?.stopTime;
    const last = sequence[sequence.length - 1]?.stopTime;
    const timeOf = (t: typeof first) => t && (seconds(t.arrivalTime) ?? seconds(t.departureTime));
    if (timeOf(first) === null || timeOf(first) === undefined || timeOf(last) === null || timeOf(last) === undefined) {
        throw new Error('it has no time at its first or last stop');
    }

    // Each stop that stays keeps its own row (a stop visited twice: in order)
    const rowsByStop = new Map<string, TripStopSequenceItem[]>();
    for (const row of sequence.slice(1, -1)) rowsByStop.set(row.stopId, [...rowsByStop.get(row.stopId) ?? [], row]);
    const byId = new Map(stops.map(s => [s.id.value, s]));
    const rows: TripStopSequenceItem[] = newStopIds.map((stopId, i) => {
        const stopName = byId.get(stopId)?.name.value ?? '';
        // The ends keep the trip's first and last times (and their other fields, when it is the same stop)
        const end = i === 0 ? sequence[0] : i === newStopIds.length - 1 ? sequence[sequence.length - 1] : null;
        if (end) {
            const { arrivalTime, departureTime } = end.stopTime!;
            return { stopId, stopName, stopTime: end.stopId === stopId ? { ...end.stopTime! } : { arrivalTime, departureTime } };
        }
        const kept = rowsByStop.get(stopId)?.shift();
        return { stopId, stopName, stopTime: kept?.stopTime ? { ...kept.stopTime } : { arrivalTime: '', departureTime: '' } };
    });

    const { meters, exported } = stopDistancesAlongRoute(
        newStopIds.map(stopId => {
            const stop = byId.get(stopId);
            return { stopId, point: stop ? { lat: stop.lat, lng: stop.lng } : null };
        }),
        { ...route, stopIds: [...newStopIds] },
    );

    // Times between the stops that have them, by distance along the line
    const timed = rows.map(r => seconds(r.stopTime?.arrivalTime) !== null || seconds(r.stopTime?.departureTime) !== null);
    for (let i = 1; i < rows.length - 1; i++) {
        if (timed[i]) continue;
        let a = i - 1;
        while (!timed[a]) a--;
        let b = i + 1;
        while (!timed[b]) b++;
        const from = seconds(rows[a].stopTime!.departureTime) ?? seconds(rows[a].stopTime!.arrivalTime)!;
        const to = seconds(rows[b].stopTime!.arrivalTime) ?? seconds(rows[b].stopTime!.departureTime)!;
        const span = meters[b] - meters[a];
        const at = Math.round(from + (span > 0 ? (meters[i] - meters[a]) / span : 0) * Math.max(0, to - from));
        rows[i].stopTime = { ...rows[i].stopTime!, arrivalTime: secondsToTime(at), departureTime: secondsToTime(at) };
    }
    return rows.map((row, i) => ({
        ...row,
        stopTime: { ...row.stopTime!, shapeDistTraveled: exported ? (meters[i] / 1000).toFixed(3) : '' },
    }));
}

/** refitTripStops for a saved trip, on its route's current stops */
export function refitTrip(trip: Trip, route: Route, stops: readonly Stop[]): TripStopSequenceItem[] {
    return refitTripStops(tripStopSequence(trip, stops), route, routeStopsFor(route, trip.directionId), stops);
}
