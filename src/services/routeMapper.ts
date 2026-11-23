import type { Point, Route, RouteFormData, Stop } from "../types";
import type { CreateRoutePayload, UpdateRoutePayload } from "./api";

export function routeToCreatePayload(route: RouteFormData, path?: Point[]): CreateRoutePayload {
    const payload: CreateRoutePayload = {
        route_id: route.id.value,
        route_short_name: route.routeName.value,
        route_type: route.routeType
    };

    if (route.routeLongName?.value) payload.route_long_name = route.routeLongName.value;
    if (route.routeDesc?.value) payload.route_desc = route.routeDesc.value;
    if (route.routeUrl?.value) payload.route_url = route.routeUrl.value;
    if (route.routeColor?.value) payload.route_color = route.routeColor.value;
    if (route.routeTextColor?.value) payload.route_text_color = route.routeTextColor.value;
    if (route.routeSortOrder !== undefined) payload.route_sort_order = route.routeSortOrder;
    if (route.continuousPickup?.value) payload.continuous_pickup = route.continuousPickup.value;
    if (route.continuousDropOff?.value) payload.continuous_drop_off =  route.continuousDropOff.value;
    if (route.networkId?.value) payload.network_id = route.networkId.value;
    if (route.cemvSupport?.value) payload.cemv_support = route.cemvSupport.value;
    if (path && path.length > 0) payload.route_path = path;

    return payload;
}

export function routeToUpdatePayload(route: RouteFormData, path?: Point[]): UpdateRoutePayload {
    return routeToCreatePayload(route, path)
}

export interface BackendRoute {
  route_id: string;
  route_short_name: string;
  route_type: number;
  route_long_name?: string;
  route_desc?: string;
  route_url?: string;
  route_color?: string;
  route_text_color?: string;
  route_sort_order?: number;
  continuous_pickup?: string;
  continuous_drop_off?: string;
  network_id?: string;
  cemv_support?: string;
  route_path?: { lat: number; lng: number }[];
  route_stop_ids?: string[];
  route_variants?: {
    direction_id: number | null;
    shape_id: string | null;
    trip_id: string;
    trip_count: number;
    headsign: string | null;
    path: { lat: number; lng: number }[];
    stop_ids: string[];
  }[];
}

/** Backend route → frontend Route (path points stay {lat, lng}; stop ids → indexes into `stops`) */
export function backendRouteToRoute(backendRoute: BackendRoute, stops: Stop[]): Route {
  // Handle color - might already have # or not
  let color = '#3b82f6'; // default
  if (backendRoute.route_color) {
    color = backendRoute.route_color.startsWith('#')
      ? backendRoute.route_color
      : `#${backendRoute.route_color}`;
  }

  // Convert stop IDs back to indices (using current stops state)
  const stopIds = backendRoute.route_stop_ids || [];
  const stopIndexes = stopIds
    .map(stopId => stops.findIndex(s => s.id.value === stopId))
    .filter(idx => idx !== -1);

  return {
    id: { value: backendRoute.route_id, error: false },
    name: { value: backendRoute.route_short_name, error: false },
    routeType: backendRoute.route_type,
    color,
    stopIndexes,
    stopIds,
    path: backendRoute.route_path || [],
    edit: false,
    isNew: false,
    variants: backendRoute.route_variants?.map(v => ({
      directionId: v.direction_id,
      shapeId: v.shape_id,
      tripId: v.trip_id,
      tripCount: v.trip_count,
      headsign: v.headsign,
      path: v.path,
      stopIds: v.stop_ids,
    })),
  };
}
