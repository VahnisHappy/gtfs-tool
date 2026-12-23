import { useEffect, useRef } from 'react';
import { useDispatch, useSelector, useStore } from 'react-redux';
import { useGetTripsQuery } from '../services/gtfsApi';
import { errorReason } from '../services/api';
import { LoadActions, TripAction } from '../store/actions';
import { backendTripToTrip, type BackendTrip } from '../services/tripMapper';
import type { RootState } from '../store';

type TripsError = NonNullable<ReturnType<typeof useGetTripsQuery>['error']>;

/** A short, user-facing reason for a failed trips query (the same wording as errorReason) */
export function tripsErrorReason(error: TripsError): string {
  if (!('status' in error)) return error.message ?? 'unknown error';
  if (error.status === 'FETCH_ERROR') return errorReason(new TypeError('Failed to fetch'));
  if (typeof error.status !== 'number') return error.error;
  const message = (error.data as { message?: unknown } | undefined)?.message;
  return typeof message === 'string' ? message : `HTTP ${error.status}`;
}

/**
 * Load the project's trips (an RTK query, which also reloads them after a trip
 * is saved or deleted), reporting how it went like useProjectLoad does.
 */
export function useLoadTrips() {
  const dispatch = useDispatch();
  const store = useStore<RootState>();
  const agencyId = useSelector((state: RootState) => state.agencyState.activeAgencyId);
  const request = useSelector((state: RootState) => state.loadState.trips.request);
  // currentData: this project's trips only (data would still hold the previous project's)
  const { currentData, error, isFetching, refetch } = useGetTripsQuery(agencyId || '', { skip: !agencyId });

  // Another project: its trips aren't the previous one's
  useEffect(() => {
    if (agencyId && store.getState().loadState.trips.agencyId !== agencyId) dispatch(TripAction.setTrips([]));
  }, [agencyId, store, dispatch]);

  useEffect(() => {
    if (!currentData) return;
    // Trips keep their references as IDs (route_id, service_id, stop_id)
    dispatch(TripAction.setTrips((currentData as unknown as BackendTrip[]).map(backendTripToTrip)));
  }, [currentData, dispatch]);

  useEffect(() => {
    if (!agencyId) return;
    if (isFetching) {
      dispatch(LoadActions.loadStarted({ kind: 'trips', agencyId }));
    } else if (error) {
      console.error('Failed to load trips:', error);
      dispatch(LoadActions.loadFailed({ kind: 'trips', reason: tripsErrorReason(error) }));
    } else if (currentData) {
      dispatch(LoadActions.loadStarted({ kind: 'trips', agencyId })); // cached trips start no request
      dispatch(LoadActions.loadSucceeded('trips'));
    }
  }, [agencyId, isFetching, error, currentData, dispatch]);

  // "retry" in the list
  const lastRequest = useRef(request);
  useEffect(() => {
    if (lastRequest.current === request) return;
    lastRequest.current = request;
    refetch();
  }, [request, refetch]);
}
