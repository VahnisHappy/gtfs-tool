/**
 * Auto calculated times use the distance along the route's shape, not straight lines.
 */
import { describe, expect, it } from 'vitest';
import { calculateStopTimes, stopDistancesAlongRoute } from '../autoStopTimes';
import { timeToSeconds } from '../gtfsTime';
import { cumulativeDistances, haversine } from '../../factory';

const p = (lat: number, lng: number) => ({ lat, lng });
/** A road round three sides of a block: a → b is about 111 m straight, about 1.2 km by road */
const path = [p(0, 0), p(0, 0.005), p(0.001, 0.005), p(0.001, 0), p(0.002, 0)];
const a = { stopId: 'a', point: path[0] };
const b = { stopId: 'b', point: path[3] };
const c = { stopId: 'c', point: path[4] };
const route = { id: { value: 'R1' }, stopIds: ['a', 'b', 'c'], path };
const input = { startTime: '23:59:30', speedKph: 36, dwellSeconds: 20 };
const along = cumulativeDistances(path);

describe('calculateStopTimes', () => {
    it('drives along the shape at the given speed, dwelling at every stop but the last', () => {
        const times = calculateStopTimes([a, b, c], route, input);
        const straight = haversine(a.point, b.point);
        expect(along[3]).toBeGreaterThan(straight * 10);
        // 36 km/h = 10 m/s
        const toB = Math.round(along[3] / 10);
        expect(timeToSeconds(times[0].departureTime)).toBe(timeToSeconds('23:59:50'));
        expect(timeToSeconds(times[1].arrivalTime)! - timeToSeconds(times[0].departureTime)!).toBe(toB);
        expect(times[2].arrivalTime).toBe(times[2].departureTime);
        // Never backwards, and on past midnight
        const order = times.flatMap(t => [timeToSeconds(t.arrivalTime)!, timeToSeconds(t.departureTime)!]);
        expect(order).toEqual([...order].sort((x, y) => x - y));
        expect(times[2].arrivalTime).toMatch(/^24:/);
        // km, like shapes.txt
        expect(times.map(t => t.shapeDistTraveled)).toEqual([0, 3, 4].map(i => (along[i] / 1000).toFixed(3)));
    });

    it('a loop: the same stop first and last gets both its times', () => {
        const loop = { ...route, stopIds: ['a', 'b', 'a'], path: [...path.slice(0, 4), path[0]] };
        const { meters } = stopDistancesAlongRoute([a, b, a], loop);
        expect(meters[0]).toBe(0);
        expect(meters[2]).toBeCloseTo(cumulativeDistances(loop.path)[4], 3);
    });

    it('the opposite direction runs the shape backwards', () => {
        const { meters, exported } = stopDistancesAlongRoute([c, b, a], route);
        expect(meters[2]).toBeCloseTo(along[4], 3);
        expect(exported).toBe(false);
    });

    it('says why it cannot calculate instead of using straight lines', () => {
        expect(() => calculateStopTimes([a, b], { ...route, path: [] }, input)).toThrow(/R1 has no shape/);
        expect(() => calculateStopTimes([b, a, c], route, input)).toThrow(/don't follow the shape/);
        expect(() => calculateStopTimes([a, { stopId: 'x', point: null }], route, input)).toThrow('stop x not found');
        expect(() => calculateStopTimes([a, b], route, { ...input, startTime: '8 AM' })).toThrow(/arrival at first stop/);
        expect(() => calculateStopTimes([a, b], route, { ...input, speedKph: 0 })).toThrow(/speed/);
    });
});
