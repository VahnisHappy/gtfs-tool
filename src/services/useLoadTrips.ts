import { useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useGetTripsQuery } from './gtfsApi';
import tripSlice from '../store/slices/tripSlice';
import type { Trip, StopTime, Time } from '../types';
import type { RootState } from '../store';

interface BackendTrip {
  trip_id: string;
  route_id: string;
  service_id: string;
  trip_headsign?: string;
  trip_short_name?: string;
  direction_id?: number;
  block_id?: string;
  wheelchair_accessible?: number;
  bikes_allowed?: number;
  cars_allowed?:number;
  stop_times?: Array<{
    stop_sequence: number;
    stop_id: string;
    arrival_time: string;
    departure_time: string;
    stop_headsign?: string;
    pickup_type?: number;
    drop_off_type?: number;
    shape_dist_traveled?: number;
    timepoint?: number;
  }>;
}

// Parse time string to Time object
const parseTimeString = (timeStr: string): Time | null => {
  if (!timeStr) return null;
  const parts = timeStr.split(':').map(Number);
  if (parts.length < 2) return null;
  return {
    hour: parts[0] || 0,
    minute: parts[1] || 0,
    second: parts[2] || 0
  };
};

export function useLoadTrips() {
  const dispatch = useDispatch();
  const activeAgencyId = useSelector((state: RootState) => state.agencyState.activeAgencyId);
  const { data: tripsData, error, isLoading } = useGetTripsQuery(activeAgencyId || '', {
    skip: !activeAgencyId,
  });
  
  useEffect(() => {
    if (!tripsData) return;
    // Trips keep their references as IDs (route_id, service_id, stop_id)
    const convertedTrips: Trip[] = (tripsData as unknown as BackendTrip[]).map((backendTrip) => {
      // Sort stop_times by stop_sequence to ensure correct order
      const sortedStopTimes = [...(backendTrip.stop_times || [])].sort(
        (a, b) => a.stop_sequence - b.stop_sequence
      );
      const stopTimes: StopTime[] = sortedStopTimes.map(st => ({
        arrivalTime: { value: parseTimeString(st.arrival_time) },
        departureTime: { value: parseTimeString(st.departure_time) },
        stopId: st.stop_id,
      }));
      return {
        id: { value: backendTrip.trip_id },
        routeId: backendTrip.route_id || null,
        serviceId: backendTrip.service_id || null,
        stopTimes,
      };
    });
    dispatch(tripSlice.actions.setTrips(convertedTrips));
  }, [tripsData, dispatch]);

  if (error) {
    console.error('Failed to load trips:', error);
  }

  return { isLoading, error };
}