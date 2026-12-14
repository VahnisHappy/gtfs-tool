import { describe, expect, it } from 'vitest';
import { PLANNER_STEPS, plannerStepStatuses } from '../plannerSteps';

const none = { exploreFinished: false, routeAccepted: false, poisScanned: false, categoriesChosen: false, planned: false };
const explored = { ...none, exploreFinished: true };

describe('planner steps', () => {
    it('are in order: explore, set route, scan area, POI categories, settings, results (lowercase)', () => {
        expect(PLANNER_STEPS.map(s => s.label)).toEqual(['explore', 'set route', 'scan area', 'POI categories', 'settings', 'results']);
    });
    it('start at "explore"', () => {
        expect(plannerStepStatuses(none)).toEqual({ explore: 'current', route: 'next', scan: 'next', categories: 'next', settings: 'next', results: 'next' });
    });
    it('move on as each step is done; settings are optional', () => {
        expect(plannerStepStatuses(explored).route).toBe('current');
        expect(plannerStepStatuses({ ...explored, routeAccepted: true }).scan).toBe('current');
        const chosen = plannerStepStatuses({ ...explored, routeAccepted: true, poisScanned: true, categoriesChosen: true });
        expect(chosen).toEqual({ explore: 'done', route: 'done', scan: 'done', categories: 'done', settings: 'done', results: 'current' });
    });
    it('redrawing the explored area makes explore current again; later steps are not "done" past it', () => {
        expect(plannerStepStatuses({ ...none, routeAccepted: true, poisScanned: true }))
            .toEqual({ explore: 'current', route: 'next', scan: 'next', categories: 'next', settings: 'next', results: 'next' });
    });
    it('a changed route makes "set route" current again', () => {
        expect(plannerStepStatuses({ ...explored, poisScanned: true, categoriesChosen: true, planned: true }))
            .toEqual({ explore: 'done', route: 'current', scan: 'next', categories: 'next', settings: 'next', results: 'next' });
    });
});
