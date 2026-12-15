import { haversine } from '../factory';
import type { Point } from '../types';

/** A new stop this close to another one gets a soft warning (it may be a duplicate) */
export const NEAR_STOP_METERS = 10;

const RANGE = { lat: 90, lng: 180 } as const;

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** The inline error for a typed latitude or longitude; null when it's fine (or not set yet) */
export function coordinateError(value: number | null | undefined, axis: 'lat' | 'lng'): string | null {
    if (value === null || value === undefined) return null;
    if (!isNumber(value)) return `${axis === 'lat' ? 'latitude' : 'longitude'} must be a number`;
    const max = RANGE[axis];
    return Math.abs(value) <= max ? null : `${axis === 'lat' ? 'latitude' : 'longitude'} must be between -${max} and ${max}`;
}

/** The position from the lat/lon fields: both set and in range, else null (save stays disabled) */
export function validPosition(lat: number | null | undefined, lng: number | null | undefined): Point | null {
    return isNumber(lat) && isNumber(lng) && !coordinateError(lat, 'lat') && !coordinateError(lng, 'lng') ? { lat, lng } : null;
}

/** The nearest other stop within NEAR_STOP_METERS of `point` (the stop at `exceptIndex` itself left out) */
export function nearbyStop(
    point: Point,
    stops: readonly { id: { value: string }, lat: number, lng: number }[],
    exceptIndex: number | undefined,
): { id: string, meters: number } | null {
    let nearest: { id: string, meters: number } | null = null;
    stops.forEach((stop, i) => {
        if (i === exceptIndex) return;
        const meters = haversine(point, stop);
        if (meters <= NEAR_STOP_METERS && (!nearest || meters < nearest.meters)) nearest = { id: stop.id.value, meters };
    });
    return nearest;
}
