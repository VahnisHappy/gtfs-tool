import { useEffect, useRef } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { routesApi, setApiAgencyId } from './api';
import { RouteActions } from '../store/actions';
import type { Route } from '../types';
import { backendRouteToRoute } from './routeMapper';
import type { BackendRoute } from './routeMapper';
import type { RootState } from '../store';


/**
 * Hook to load routes from the backend on app initialization
 * and reload when activeAgencyId changes. Routes refer to their stops by
 * stop_id, so they don't depend on the stops having loaded first.
 */
export function useLoadRoutes() {
  const dispatch = useDispatch();
  const activeAgencyId = useSelector((state: RootState) => state.agencyState.activeAgencyId);
  const loadedForAgency = useRef<string | null>(null);

  useEffect(() => {
    // Wait until an agency is selected; load once per agency
    if (!activeAgencyId || loadedForAgency.current === activeAgencyId) return;
    loadedForAgency.current = activeAgencyId;

    const loadRoutes = async () => {
      try {
        // Ensure the agency header is set before making the API call
        setApiAgencyId(activeAgencyId);
        console.log('Loading routes from backend for agency:', activeAgencyId);
        const backendRoutes = await routesApi.getAll() as BackendRoute[];
        const routes: Route[] = backendRoutes.map(backendRouteToRoute);
        console.log(`Loaded ${routes.length} routes from backend`);
        dispatch(RouteActions.setRoutes(routes));
      } catch (error) {
        console.error('Failed to load routes from backend:', error);
        // Don't throw - allow app to work with empty state
      }
    };

    loadRoutes();
  }, [dispatch, activeAgencyId]);
}
