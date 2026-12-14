import { describe, expect, it } from 'vitest';
import { PLANNER_STEPS, plannerStepStatuses } from '../plannerSteps';

const none = { routeAccepted: false, poisScanned: false, categoriesChosen: false, planned: false };

describe('planner steps', () => {
    it('are in order: set route, scan area, POI categories, settings, results (sentence case)', () => {
        expect(PLANNER_STEPS.map(s => s.label)).toEqual(['Set route', 'Scan area', 'POI categories', 'Settings', 'Results']);
    });
    it('start at "set route"', () => {
        expect(plannerStepStatuses(none)).toEqual({ route: 'current', scan: 'next', categories: 'next', settings: 'next', results: 'next' });
    });
    it('move on as each step is done; settings are optional', () => {
        expect(plannerStepStatuses({ ...none, routeAccepted: true }).scan).toBe('current');
        const chosen = plannerStepStatuses({ ...none, routeAccepted: true, poisScanned: true, categoriesChosen: true });
        expect(chosen).toEqual({ route: 'done', scan: 'done', categories: 'done', settings: 'done', results: 'current' });
    });
    it('a changed route makes step 1 current again; later steps are not "done" past it', () => {
        expect(plannerStepStatuses({ ...none, poisScanned: true, categoriesChosen: true, planned: true }))
            .toEqual({ route: 'current', scan: 'next', categories: 'next', settings: 'next', results: 'next' });
    });
});
