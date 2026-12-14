import { describe, expect, it } from 'vitest';
import appSlice, { addPolygonVertex, clearPolygon, closePlanner, closePolygon, hasUnsavedPlan, openPlanner, setImportedRoute, setPlannedStations } from '../slices/appSlice';
import { studyConditionFrom } from '../../config/studyCondition';
import type { AppState } from '../states';

const reduce = (state: AppState | undefined, ...actions: Parameters<typeof appSlice.reducer>[1][]) =>
    actions.reduce((s, a) => appSlice.reducer(s, a), state ?? appSlice.reducer(undefined, { type: 'init' }));

const corner = (lat: number) => addPolygonVertex({ lat, lng: 100 });

describe('station planner: area step', () => {
    it('opening the planner with no area starts drawing', () => {
        const state = reduce(undefined, openPlanner());
        expect(state.isPolygonPanelOpen).toBe(true);
        expect(state.mode).toBe('polygon');
    });

    it('opening again keeps the area and the mode the user is in', () => {
        let state = reduce(undefined, openPlanner(), corner(1), corner(2), corner(3), closePolygon());
        state = { ...state, mode: 'pickA' };
        state = reduce(state, openPlanner());
        expect(state.polygonVertices).toHaveLength(3);
        expect(state.mode).toBe('pickA');
    });

    it('done closes the area; clear drops it and draws again, the panel stays open', () => {
        let state = reduce(undefined, openPlanner(), corner(1), corner(2), corner(3), closePolygon());
        expect(state.polygonClosed).toBe(true);
        state = reduce(state, clearPolygon());
        expect(state.polygonVertices).toEqual([]);
        expect(state.polygonClosed).toBe(false);
        expect(state.isPolygonPanelOpen).toBe(true);
        expect(state.mode).toBe('polygon');
    });

    it('closing the planner clears its area, plan and imported route', () => {
        const route = { routeId: 'r', shortName: null, pointA: { lat: 0, lng: 0 }, pointB: { lat: 1, lng: 1 }, shape: [{ lat: 0, lng: 0 }, { lat: 1, lng: 1 }] };
        let state = reduce(undefined, setImportedRoute(route as never));
        state = reduce(state, closePlanner());
        expect(state.isPolygonPanelOpen).toBe(false);
        expect(state.importedRoute).toBeNull();
        expect(state.stationPlanRoutePath).toEqual([]);
        expect(state.mode).toBe('view');
    });
});

describe('leaving the stops tab', () => {
    it('only a computed, unsaved plan counts as unsaved (a drawn area alone does not)', () => {
        const drawn = reduce(undefined, openPlanner(), corner(1), corner(2), corner(3), closePolygon());
        expect(hasUnsavedPlan(drawn)).toBe(false);
        const planned = reduce(drawn, setPlannedStations([{ index: 1, position: { lat: 1, lng: 100 }, nearbyPOIs: [] } as never]));
        expect(hasUnsavedPlan(planned)).toBe(true);
        expect(hasUnsavedPlan(reduce(planned, closePlanner()))).toBe(false);
    });
});

describe('study condition flag', () => {
    it('is Manual only when set to "manual"', () => {
        expect(studyConditionFrom('manual')).toBe('manual');
        expect(studyConditionFrom(' Manual ')).toBe('manual');
        expect(studyConditionFrom(undefined)).toBe('assisted');
        expect(studyConditionFrom('')).toBe('assisted');
        expect(studyConditionFrom('assisted')).toBe('assisted');
    });
});

describe('planner method selector', () => {
    it('offers Grid-SA and Gravity-SA, starts with Gravity-SA, and has one help line for each', async () => {
        const { CANDIDATE_METHODS } = await import('../../constants/methods');
        const { DEFAULT_CANDIDATE_METHOD, METHOD_HELP } = await import('../../constants/plannerMethod');
        expect([...CANDIDATE_METHODS]).toEqual(['grid-sa', 'gravity-sa']);
        expect(DEFAULT_CANDIDATE_METHOD).toBe('gravity-sa');
        for (const id of CANDIDATE_METHODS) expect(METHOD_HELP[id]).toMatch(/^[^\n]{1,80}$/);
    });
});
