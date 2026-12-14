/** The station planner's steps, in order */
export const PLANNER_STEPS = [
    { id: 'explore', label: 'explore' },
    { id: 'route', label: 'set route' },
    { id: 'scan', label: 'scan area' },
    { id: 'categories', label: 'POI categories' },
    { id: 'settings', label: 'settings' },
    { id: 'results', label: 'results' },
] as const;

export type PlannerStepId = (typeof PLANNER_STEPS)[number]['id'];
export type PlannerStepStatus = 'done' | 'current' | 'next';

/**
 * Status of each step: a step is done when it and every step before it are
 * done; the first step that isn't is current; the rest are next. Explore is
 * optional (done once drawn and loaded, or skipped); settings count as done
 * once categories are chosen.
 */
export function plannerStepStatuses(s: {
    exploreFinished: boolean,
    routeAccepted: boolean,
    poisScanned: boolean,
    categoriesChosen: boolean,
    planned: boolean,
}): Record<PlannerStepId, PlannerStepStatus> {
    const done: Record<PlannerStepId, boolean> = {
        explore: s.exploreFinished,
        route: s.routeAccepted,
        scan: s.poisScanned,
        categories: s.categoriesChosen,
        settings: s.categoriesChosen,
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
