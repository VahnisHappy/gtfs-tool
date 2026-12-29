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
type RouteVariant = NonNullable<Route['variants']>[number];

const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((id, i) => id === b[i]);

/** The imported directions that still have their own stop list (a planner replace empties them; their lines stay) */
function stopLists(route: Pick<Route, 'variants'>): RouteVariant[] {
    return (route.variants ?? []).filter(v => v.stopIds.length > 0);
}

/**
 * Whether the route's own stop list (what the app edits) describes trips in
 * this direction: every trip on a route built in the app or replaced by the
 * planner; on an imported route only the first direction, which its own list
 * mirrors.
 */
export function runsOwnList(route: Pick<Route, 'variants'>, direction: number | null | undefined): boolean {
    const first = stopLists(route)[0];
    return !first || (direction ?? null) === (first.directionId ?? null);
}

/** The route's current stops for a trip in this direction */
export function routeStopsFor(route: RouteStops, direction: number | null | undefined): string[] {
    if (runsOwnList(route, direction)) return route.stopIds;
    return stopLists(route).find(v => (v.directionId ?? null) === (direction ?? null))?.stopIds ?? route.stopIds;
}

/**
 * Whether a trip runs the other way from the route's own stop list: the
 * route's first imported direction, or direction 0 on a route built in the
 * app. Its stops in the route's order would turn it around.
 */
export function runsOtherDirection(route: Pick<Route, 'variants'>, direction: number | null | undefined): boolean {
    const variants = route.variants ?? [];
    const first = variants.length > 0 ? variants[0].directionId : 0;
    return direction != null && first != null && direction !== first;
}

/** The route as a planner replace leaves it: the imported directions' stop lists emptied, their lines kept */
export function withoutDirectionStops<R extends Pick<Route, 'variants'>>(route: R): R {
    return route.variants ? { ...route, variants: route.variants.map(v => ({ ...v, stopIds: [] })) } : route;
}

/**
 * The trips a change of the route's stops affects, direction by direction:
 * those whose stops were exactly the old list of their direction, and those
 * that visit a stop the new list dropped (a short run or a loop: checked one
 * by one). `updatable`: those on exactly the old list that run the route's
 * own way ("update trips" gives them the new list); `otherDirection`:
 * affected trips that run the other way (never updated together: the
 * route's order would turn them around). The same lists: none.
 */
export function stopChangeImpact(
    before: RouteStops,
    after: RouteStops,
    trips: readonly Trip[],
): { affected: Trip[], updatable: Trip[], otherDirection: Trip[] } {
    const affected: Trip[] = [];
    const updatable: Trip[] = [];
    const otherDirection: Trip[] = [];
    for (const trip of trips) {
        const stops = trip.stopTimes.map(st => st.stopId);
        const old = routeStopsFor(before, trip.directionId);
        const now = routeStopsFor(after, trip.directionId);
        if (stops.length === 0 || same(old, now)) continue;
        const kept = new Set(now);
        const exact = same(stops, old);
        if (!exact && !stops.some(id => old.includes(id) && !kept.has(id))) continue;
        affected.push(trip);
        if (runsOtherDirection(before, trip.directionId)) otherDirection.push(trip);
        else if (exact) updatable.push(trip);
    }
    return { affected, updatable, otherDirection };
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
