import { describe, expect, it } from 'vitest';
import { createField, createRoute, createStop, createStopTime } from '../../factory';
import { tripLineBounds } from '../mapFocus';

const stops = [createStop({ lat: 1, lng: 1 }, 'a'), createStop({ lat: 2, lng: 3 }, 'b'), createStop({ lat: 5, lng: 4 }, 'c')];
const stopTime = (stopId: string) => ({ ...createStopTime(), stopId });

describe('tripLineBounds', () => {
    it("fits the trip's route line when the route is known", () => {
        const route = { ...createRoute('#000'), id: createField('R1'), path: [{ lat: 0, lng: 0 }, { lat: 6, lng: 7 }] };
        expect(tripLineBounds({ routeId: 'R1', stopTimes: [stopTime('a')] }, [route], stops)).toEqual([0, 0, 7, 6]);
    });

    it('falls back to the stops the trip serves', () => {
        expect(tripLineBounds({ routeId: 'missing', stopTimes: [stopTime('a'), stopTime('c')] }, [], stops)).toEqual([1, 1, 4, 5]);
        expect(tripLineBounds({ routeId: null, stopTimes: [] }, [], stops)).toBeUndefined();
    });
});
