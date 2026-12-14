import { describe, expect, it } from 'vitest';
import { PLANNER_STEPS, plannerStepStatuses } from '../plannerSteps';

const none = { areaReady: false, routeReady: false, planned: false };

describe('planner steps', () => {
    it('are in order: area & POIs, route, settings, results (lowercase)', () => {
        expect(PLANNER_STEPS.map(s => s.label)).toEqual(['area & POIs', 'route', 'settings', 'results']);
    });
    it('start at "area & POIs"', () => {
        expect(plannerStepStatuses(none)).toEqual({ area: 'current', route: 'next', settings: 'next', results: 'next' });
    });
    it('move on as each step is done; settings are current until a plan exists', () => {
        expect(plannerStepStatuses({ ...none, areaReady: true }).route).toBe('current');
        expect(plannerStepStatuses({ ...none, areaReady: true, routeReady: true }))
            .toEqual({ area: 'done', route: 'done', settings: 'current', results: 'next' });
        expect(plannerStepStatuses({ areaReady: true, routeReady: true, planned: true }))
            .toEqual({ area: 'done', route: 'done', settings: 'done', results: 'done' });
    });
    it('a route that is not accepted yet keeps "route" current', () => {
        expect(plannerStepStatuses({ areaReady: true, routeReady: false, planned: false }).route).toBe('current');
    });
    it('later steps are never "done" past an unfinished one', () => {
        expect(plannerStepStatuses({ areaReady: false, routeReady: true, planned: true }))
            .toEqual({ area: 'current', route: 'next', settings: 'next', results: 'next' });
    });
});
