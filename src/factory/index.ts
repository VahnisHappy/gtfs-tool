import type { Calendar, ExceptionDate, Field, Point, POI, Route, Stop, StopTime, Time, Trip } from "../types"

export function createField<T>(value: T, optional?: boolean): Field<T> {
    return { value, error: !optional }
}

/**
 * Round a number to the specified decimal places.
 * 6 decimal places ≈ 11cm precision — more than sufficient for transit stops.
 */
export function roundCoord(val: number, decimals = 6): number {
    const factor = 10 ** decimals;
    return Math.round(val * factor) / factor;
}

/** A new, unsaved stop at `point`; `id` is a free stop_id generated at creation (uniqueIds.ts) */
export function createStop(point: Point, id = ""): Stop {
    return {
        lat: roundCoord(point.lat),
        lng: roundCoord(point.lng),
        id: createField(id),
        name: createField(""),
        isNew: true,
    }
}

export function createRoute(color: string): Route {
    return {
        id: createField(""),
        name: createField(""),
        path: [],
        color,
        routeType: 3, // Default to bus
        stopIds: [],
        edit: false,
    }
}

export function createCalendar(): Calendar {
    return {
        id: createField(""),
        startDate: createField<string | null>(null),
        endDate: createField<string | null>(null),
        days: [false, false, false, false, false, false, false], // Mon-Sun
        exception: 0,
        exceptions: []
    }
}

export function createTrip(): Trip {
    return {
        id: createField(""),
        routeId: null,
        serviceId: null,
        stopTimes: []
    }
}

export function createStopTime(): StopTime {
    return {
        arrivalTime: createField<Time | null>(null),
        departureTime: createField<Time | null>(null),
        stopId: ""
    }
}

export function createExceptionDate(): ExceptionDate {
    return {
        id: createField(""),
        date: createField<string | null>(null),
        type: createField("1") // Default to "1" (service added)
    }
}

const EARTH_RADIUS = 6371e3; // meters

/**
 * Great-circle (haversine) distance between two points in meters.
 */
export function haversine(p1: Point, p2: Point): number {
    const toRad = (deg: number) => (deg * Math.PI) / 180;
    const dLat = toRad(p2.lat - p1.lat);
    const dLng = toRad(p2.lng - p1.lng);
    const a =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(toRad(p1.lat)) * Math.cos(toRad(p2.lat)) * Math.sin(dLng / 2) ** 2;
    return EARTH_RADIUS * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/** POI.coordinates is [lon, lat] */
export function poiToPoint(poi: POI): Point {
    return { lat: poi.coordinates[1], lng: poi.coordinates[0] };
}

/** A POI's OSM "type/id", also the fetch's de-duplication key (a node and a way may share an id) */
export function poiKey(poi: POI): string {
    return `${poi.osmType ?? 'poi'}/${poi.id}`;
}

/**
 * Compute cumulative distances along a path of points
 */
export function cumulativeDistances(path: Point[]): number[] {
    const dists = [0];
    for (let i = 1; i < path.length; i++) {
        dists.push(dists[i - 1] + haversine(path[i - 1], path[i]));
    }
    return dists;
}

/**
 * Interpolate along a path at a given total distance from start
 */
export function interpolateAlongPath(path: Point[], cumDists: number[], targetDist: number): Point {
    if (targetDist <= 0) return path[0];
    if (targetDist >= cumDists[cumDists.length - 1]) return path[path.length - 1];

    // Find the segment containing the target distance
    for (let i = 1; i < cumDists.length; i++) {
        if (cumDists[i] >= targetDist) {
            const segmentStart = cumDists[i - 1];
            const segmentEnd = cumDists[i];
            const t = (targetDist - segmentStart) / (segmentEnd - segmentStart);
            return {
                lat: path[i - 1].lat + (path[i].lat - path[i - 1].lat) * t,
                lng: path[i - 1].lng + (path[i].lng - path[i - 1].lng) * t,
            };
        }
    }
    return path[path.length - 1];
}

/** `count` evenly spaced interior points (path endpoints excluded) */
export function evenlySpacedAlongPath(path: Point[], cumDists: number[], count: number): Point[] {
    const totalDistance = cumDists[cumDists.length - 1];
    const points: Point[] = [];
    for (let i = 1; i <= count; i++) {
        const d = (totalDistance * i) / (count + 1);
        points.push(interpolateAlongPath(path, cumDists, d));
    }
    return points;
}
