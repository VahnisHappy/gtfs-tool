import type { ExploreStep } from '../store/states';
import type { POI } from '../types';

/** How the explored area's demand shows on the map */
export type ExploreDisplayLevel = 'full' | 'light' | 'hidden';

/**
 * Full while exploring, lighter once the user sets the route (picks A or B),
 * hidden from the scan step on (the scan area's POIs show instead), and when
 * the planner is closed or nothing was explored.
 */
export function exploreDisplayLevel(s: {
    isOpen: boolean,
    exploreStep: ExploreStep,
    pickingRoute: boolean,
    routeReady: boolean,
}): ExploreDisplayLevel {
    if (!s.isOpen || s.routeReady) return 'hidden';
    if (s.exploreStep === 'pending' || s.exploreStep === 'skipped') return 'hidden';
    if (s.exploreStep === 'drawn' && s.pickingRoute) return 'light';
    return 'full';
}

/** Number of places per category, most first (ties by category id) */
export function exploreCategoryCounts(pois: POI[]): { category: string, count: number }[] {
    const counts = new Map<string, number>();
    for (const poi of pois) counts.set(poi.categoryLabel, (counts.get(poi.categoryLabel) ?? 0) + 1);
    return [...counts].map(([category, count]) => ({ category, count }))
        .sort((a, b) => b.count - a.count || a.category.localeCompare(b.category));
}
