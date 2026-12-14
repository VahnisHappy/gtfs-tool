import type { AreaStep } from '../store/states';
import type { Point, POI, RouteReview } from '../types';

/**
 * The route the 700 m corridor is drawn and checked around, from the route
 * step on: the accepted route (or an imported shape), else the suggestion
 * being reviewed or adjusted; null before there is a route.
 */
export function corridorPathOf(s: {
    importedShape: Point[] | null,
    routeReview: RouteReview,
    scanRoute: Point[] | null,
    routePath: Point[],
}): Point[] | null {
    if (s.importedShape && s.importedShape.length >= 2) return s.importedShape;
    if (s.routeReview === 'accepted') return s.scanRoute && s.scanRoute.length >= 2 ? s.scanRoute : null;
    if (s.routeReview === 'none') return null;
    return s.routePath.length >= 2 ? s.routePath : null;
}

/** The area's dots show while the planner is open and an area is being drawn or is drawn */
export function areaDotsVisible(s: { isOpen: boolean, areaStep: AreaStep }): boolean {
    return s.isOpen && s.areaStep !== 'pending';
}

/** Number of places per category, most first (ties by category id) */
export function areaCategoryCounts(pois: POI[]): { category: string, count: number }[] {
    const counts = new Map<string, number>();
    for (const poi of pois) counts.set(poi.categoryLabel, (counts.get(poi.categoryLabel) ?? 0) + 1);
    return [...counts].map(([category, count]) => ({ category, count }))
        .sort((a, b) => b.count - a.count || a.category.localeCompare(b.category));
}
