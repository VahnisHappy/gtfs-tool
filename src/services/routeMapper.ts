import type { Point, Route, RouteFormData } from "../types";
import type { CreateRoutePayload, UpdateRoutePayload } from "./api";
import { ROUTE_FIELDS, storedFields } from "./optionalFields";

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
  route_long_name?: string | null;
  route_desc?: string | null;
  route_url?: string | null;
  route_color?: string | null;
  route_text_color?: string | null;
  route_sort_order?: number | null;
  continuous_pickup?: string | null;
  continuous_drop_off?: string | null;
  network_id?: string | null;
  cemv_support?: string | null;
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

/** Backend route → frontend Route (path points stay {lat, lng}; stops stay referenced by stop_id) */
export function backendRouteToRoute(backendRoute: BackendRoute): Route {
  // Handle color - might already have # or not
  let color = '#3b82f6'; // default
  if (backendRoute.route_color) {
    color = backendRoute.route_color.startsWith('#')
      ? backendRoute.route_color
      : `#${backendRoute.route_color}`;
  }

  return {
    id: { value: backendRoute.route_id, error: false },
    name: { value: backendRoute.route_short_name, error: false },
    routeType: backendRoute.route_type,
    color,
    stopIds: backendRoute.route_stop_ids || [],
    // Every optional routes.txt field that is set, so the route form shows and sends it back
    fields: storedFields(backendRoute, ROUTE_FIELDS),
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
