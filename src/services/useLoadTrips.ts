import { useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useGetTripsQuery } from './gtfsApi';
import tripSlice from '../store/slices/tripSlice';
import type { Trip } from '../types';
import { backendTripToTrip, type BackendTrip } from './tripMapper';
import type { RootState } from '../store';

export function useLoadTrips() {
  const dispatch = useDispatch();
  const activeAgencyId = useSelector((state: RootState) => state.agencyState.activeAgencyId);
  const { data: tripsData, error, isLoading } = useGetTripsQuery(activeAgencyId || '', {
    skip: !activeAgencyId,
  });
  
  useEffect(() => {
    if (!tripsData) return;
    // Trips keep their references as IDs (route_id, service_id, stop_id)
    const convertedTrips: Trip[] = (tripsData as unknown as BackendTrip[]).map(backendTripToTrip);
    dispatch(tripSlice.actions.setTrips(convertedTrips));
  }, [tripsData, dispatch]);

  if (error) {
    console.error('Failed to load trips:', error);
  }

  return { isLoading, error };
}