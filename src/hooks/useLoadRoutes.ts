import { routesApi } from '../services/api';
import { RouteActions } from '../store/actions';
import type { Route } from '../types';
import { backendRouteToRoute } from '../services/routeMapper';
import type { BackendRoute } from '../services/routeMapper';
import { useProjectLoad } from './useProjectLoad';

async function fetchRoutes(): Promise<Route[]> {
  return (await routesApi.getAll() as BackendRoute[]).map(backendRouteToRoute);
}

/**
 * Load the project's routes. Routes refer to their stops by stop_id, so they
 * don't depend on the stops having loaded first.
 */
export function useLoadRoutes() {
  useProjectLoad('routes', fetchRoutes, RouteActions.setRoutes);
}
