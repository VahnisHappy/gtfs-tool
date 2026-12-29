/**
 * Existing GTFS route → planner reference route.
 *
 * The planner can run along a route already stored in the project (loaded
 * from a GTFS feed through the project import) instead of routing A→B:
 *
 *   - shape (travel order): the route's route_path if it has one; otherwise
 *     the path of its direction 0 variant, i.e. the shape_id used by the
 *     most direction 0 trips (see backend route-variants.ts). No shape → error.
 *   - pointA / pointB: first / last shape point. The Direction API is never
 *     called for such a route (stationPlanRunner uses the shape as-is).
 *   - real stops: the stops of the direction 0 representative trip, in
 *     stop_sequence order — a reference layer only, not used by the optimizer.
 *
 * Feeds without direction_id store the variant with directionId null; it
 * stands in for direction 0. Nothing about the original route is modified.
 */

import type { ImportedRoute, Route, RouteVariant, Stop } from '../types';
import { uniqueStopIds } from './stopProjection';

/** The direction 0 variant (most frequent shape), or the no-direction one if the feed has no direction_id */
export function directionZeroVariant(route: Route): RouteVariant | null {
    const variants = route.variants ?? [];
    return variants.find(v => v.directionId === 0)
        ?? variants.find(v => v.directionId === null)
        ?? null;
}

function samePath(a: RouteVariant['path'], b: RouteVariant['path']): boolean {
    return a.length === b.length && a.every((p, i) => p.lat === b[i].lat && p.lng === b[i].lng);
}

export type ShapeChoice = {
    shape: RouteVariant['path'],
    shapeSource: ImportedRoute['shapeSource'],
    /** shape_id of the shape, when known (null for a path drawn or edited in the app) */
    shapeId: string | null,
    variant: RouteVariant | null,
}

/**
 * The shape to plan on: route_path first, else the direction 0 variant's
 * shape. Throws when neither has at least 2 points.
 */
export function chooseRouteShape(route: Route): ShapeChoice {
    const variant = directionZeroVariant(route);
    if (route.path.length >= 2) {
        // The import mirrors the direction 0 shape into route_path; report its shape_id only if it still matches
        const shapeId = variant && samePath(route.path, variant.path) ? variant.shapeId : null;
        return { shape: route.path, shapeSource: 'route_path', shapeId, variant };
    }
    if (variant && variant.path.length >= 2) {
        return { shape: variant.path, shapeSource: 'shapes', shapeId: variant.shapeId, variant };
    }
    throw new Error(
        `Route ${routeLabel(route)} has no shape: route_path is empty and no direction 0 trip has shape points`,
    );
}

/** Routes that have a shape the planner can follow */
export function plannableRoutes(routes: Route[]): Route[] {
    return routes.filter(r => {
        try {
            chooseRouteShape(r);
            return true;
        } catch {
            return false;
        }
    });
}

function routeLabel(route: Route): string {
    const routeId = route.id.value;
    const shortName = route.name.value;
    return shortName && shortName !== routeId ? `${shortName} (${routeId})` : routeId;
}

/**
 * The planner reference for an existing route (direction 0). Real stop ids
 * that aren't in the project's stop list are skipped and counted in
 * `missingStops`. Throws when the route has no shape.
 */
export function existingRouteReference(
    route: Route,
    stops: Stop[],
    city: string | null,
): { route: ImportedRoute, missingStops: number } {
    const { shape, shapeSource, shapeId, variant } = chooseRouteShape(route);

    // Representative trip's stops in stop_sequence order, each stop_id once (the real stop set
    // used for scoring); routes without variants, or replaced by the planner (no stop lists
    // per direction), use their stored stop list
    const stopIds = uniqueStopIds(variant && variant.stopIds.length > 0 ? variant.stopIds : (route.stopIds ?? []));
    const byId = new Map(stops.map(s => [s.id.value, s]));
    const found = stopIds
        .map(id => byId.get(id))
        .filter((s): s is Stop => s !== undefined);
    const realStops = found.map(s => ({ lat: s.lat, lng: s.lng }));

    const directionId = variant?.directionId === null || variant === null ? null : String(variant.directionId);
    // "12 (R1), direction 0, shape S0" (the route label has its own brackets)
    const sourceName = [
        routeLabel(route),
        directionId !== null ? `direction ${directionId}` : null,
        shapeId ? `shape ${shapeId}` : shapeSource === 'route_path' ? 'stored path' : null,
    ].filter(Boolean).join(', ');

    return {
        route: {
            shape,
            realStops,
            realStopIds: found.map(s => s.id.value),
            pointA: shape[0],
            pointB: shape[shape.length - 1],
            city,
            routeId: route.id.value,
            shortName: route.name.value || route.id.value,
            directionId,
            shapeId,
            shapeSource,
            sourceName,
        },
        missingStops: stopIds.length - realStops.length,
    };
}
