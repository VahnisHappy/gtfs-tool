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
 * and reload when activeAgencyId changes
 */
export function useLoadRoutes() {
  const dispatch = useDispatch();
  const stops = useSelector((state: RootState) => state.stopState.data);
  const activeAgencyId = useSelector((state: RootState) => state.agencyState.activeAgencyId);
  const loadedForAgency = useRef<string | null>(null);

  useEffect(() => {
    // Wait until an agency is selected
    if (!activeAgencyId) return;

    // Wait until stops are loaded (routes depend on stops for index mapping)
    // but don't block forever — if there are no stops, that's fine too
    // We check if we've already loaded for this agency to prevent infinite loops
    if (loadedForAgency.current === activeAgencyId) return;

    const loadRoutes = async () => {
      try {
        // Ensure the agency header is set before making the API call
        setApiAgencyId(activeAgencyId);
        console.log('Loading routes from backend for agency:', activeAgencyId);
        const backendRoutes = await routesApi.getAll() as BackendRoute[];

        // Convert backend route format to frontend Route type
        const routes: Route[] = backendRoutes.map(backendRoute => backendRouteToRoute(backendRoute, stops));

        console.log(`Loaded ${routes.length} routes from backend`);

        // Load all routes into Redux store
        dispatch(RouteActions.setRoutes(routes));
        loadedForAgency.current = activeAgencyId;

      } catch (error) {
        console.error('Failed to load routes from backend:', error);
        // Don't throw - allow app to work with empty state
      }
    };

    // Only load routes once stops have loaded (or if there are no stops to load)
    // We use a small delay to let stops settle
    const timer = setTimeout(() => {
      loadRoutes();
    }, stops.length > 0 ? 0 : 500);

    return () => clearTimeout(timer);
  }, [dispatch, stops, activeAgencyId]);
}
