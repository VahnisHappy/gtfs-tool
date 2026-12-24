/** The station planner's steps, in order */
export const PLANNER_STEPS = [
    { id: 'area', label: 'area & POIs' },
    { id: 'route', label: 'route' },
    { id: 'settings', label: 'settings' },
    { id: 'results', label: 'results' },
] as const;

export type PlannerStepId = (typeof PLANNER_STEPS)[number]['id'];
export type PlannerStepStatus = 'done' | 'current' | 'next';

/**
 * Status of each step: a step is done when it and every step before it are
 * done; the first step that isn't is current; the rest are next.
 * Area & POIs: scanned, with at least one POI in the chosen categories.
 * Route: accepted (planning then uses the scanned POIs within 700 m of it).
 * Settings (optional) and results: done once a plan is computed.
 */
export function plannerStepStatuses(s: {
    areaReady: boolean,
    routeReady: boolean,
    planned: boolean,
}): Record<PlannerStepId, PlannerStepStatus> {
    const done: Record<PlannerStepId, boolean> = {
        area: s.areaReady,
        route: s.routeReady,
        settings: s.planned,
        results: s.planned,
    };
    const statuses = {} as Record<PlannerStepId, PlannerStepStatus>;
    let reachedCurrent = false;
    for (const { id } of PLANNER_STEPS) {
        if (!reachedCurrent && done[id]) statuses[id] = 'done';
        else if (!reachedCurrent) { statuses[id] = 'current'; reachedCurrent = true; }
        else statuses[id] = 'next';
    }
    return statuses;
}
