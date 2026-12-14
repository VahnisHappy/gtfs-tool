/** The station planner's steps, in order */
export const PLANNER_STEPS = [
    { id: 'route', label: 'Set route' },
    { id: 'scan', label: 'Scan area' },
    { id: 'categories', label: 'POI categories' },
    { id: 'settings', label: 'Settings' },
    { id: 'results', label: 'Results' },
] as const;

export type PlannerStepId = (typeof PLANNER_STEPS)[number]['id'];
export type PlannerStepStatus = 'done' | 'current' | 'next';

/**
 * Status of each step: a step is done when it and every step before it are
 * done; the first step that isn't is current; the rest are next. Settings are
 * optional, so they count as done once categories are chosen.
 */
export function plannerStepStatuses(s: {
    routeAccepted: boolean,
    poisScanned: boolean,
    categoriesChosen: boolean,
    planned: boolean,
}): Record<PlannerStepId, PlannerStepStatus> {
    const done: Record<PlannerStepId, boolean> = {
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
