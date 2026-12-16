/**
 * Loading trips (GET /trips): trip_short_name comes back as the trip's name,
 * stop_times in stop_sequence order.
 */
import { describe, expect, it } from 'vitest';
import { backendTripToTrip } from '../tripMapper';

describe('backendTripToTrip', () => {
    it('keeps trip_short_name and orders the stop times', () => {
        const trip = backendTripToTrip({
            trip_id: 'T2', route_id: 'R1', service_id: 'weekday', trip_short_name: 'Morning express',
            stop_times: [
                { stop_sequence: 2, stop_id: 'b', arrival_time: '08:10:00', departure_time: '08:10:00' },
                { stop_sequence: 1, stop_id: 'a', arrival_time: '08:00:00', departure_time: '08:01:00' },
            ],
        });
        expect(trip).toMatchObject({ id: { value: 'T2' }, routeId: 'R1', serviceId: 'weekday', shortName: 'Morning express' });
        expect(trip.stopTimes.map(st => st.stopId)).toEqual(['a', 'b']);
        expect(trip.stopTimes[0].departureTime.value).toEqual({ hour: 8, minute: 1, second: 0 });
    });

    it('keeps the optional stop_times fields that are set', () => {
        const trip = backendTripToTrip({
            trip_id: 'T2', route_id: 'R1', service_id: 'weekday',
            stop_times: [{ stop_sequence: 1, stop_id: 'a', arrival_time: '25:10:05', departure_time: '25:10:05', pickup_type: 0, timepoint: 1, stop_headsign: null as never }],
        });
        expect(trip.stopTimes[0]).toEqual({
            stopId: 'a', pickupType: '0', timepoint: '1',
            arrivalTime: { value: { hour: 25, minute: 10, second: 5 } }, departureTime: { value: { hour: 25, minute: 10, second: 5 } },
        });
    });

    it('a trip without a short name has none (optional)', () => {
        expect(backendTripToTrip({ trip_id: 'T3', route_id: 'R1', service_id: 'weekday' }).shortName).toBeUndefined();
    });
});
