import { describe, expect, it } from 'vitest';
import appSlice, { addAreaVertex, clearAreaDrawing, discardPlan, finishArea, isAreaScanned, setAreaPOIs, startArea, acceptRoute, editRoute, selectRouteOption, setRouteOptions, setStationPlanPointA, setStationPlanRoutePath, closePlanner, hasUnsavedPlan, openPlanner, setImportedRoute, setPlannedStations, planSaved } from '../slices/appSlice';
import { plannerStepStatuses } from '../../services/planner/plannerSteps';
import { savedNoticeText } from '../../services/planner/plannerSavedNotice';
import { studyConditionFrom } from '../../config/studyCondition';
import type { AppState } from '../states';

const reduce = (state: AppState | undefined, ...actions: Parameters<typeof appSlice.reducer>[1][]) =>
    actions.reduce((s, a) => appSlice.reducer(s, a), state ?? appSlice.reducer(undefined, { type: 'init' }));

const at = (lat: number) => addAreaVertex({ lat, lng: 100.5 + lat / 100 });
const school = { id: '1', osmType: 'node', name: 's', categoryLabel: 'education', coordinates: [100.5, 13.7], weight: 1 } as never;
const station = { index: 1, position: { lat: 1, lng: 100 }, nearbyPOIs: [] } as never;
const path1 = [{ lat: 13.74, lng: 100.53 }, { lat: 13.75, lng: 100.54 }];

describe('station planner: opening and closing', () => {
    it('opens at step 1 with nothing drawn; map clicks stay ordinary', () => {
        const state = reduce(undefined, openPlanner());
        expect(state.isPolygonPanelOpen).toBe(true);
        expect(state.mode).toBe('view');
        expect(state.areaStep).toBe('pending');
    });

    it('opening again keeps the area and the mode the user is in', () => {
        let state = reduce(undefined, openPlanner(), startArea(), at(1), at(2), at(3), finishArea());
        state = { ...state, mode: 'pickA' };
        state = reduce(state, openPlanner());
        expect(state.areaVertices).toHaveLength(3);
        expect(state.mode).toBe('pickA');
    });

    it('closing the planner clears its area, plan and imported route', () => {
        const route = { routeId: 'r', shortName: null, pointA: { lat: 0, lng: 0 }, pointB: { lat: 1, lng: 1 }, shape: [{ lat: 0, lng: 0 }, { lat: 1, lng: 1 }] };
        let state = reduce(undefined, setImportedRoute(route as never), startArea(), at(1), at(2), at(3), finishArea(), setAreaPOIs([school]));
        state = reduce(state, closePlanner());
        expect(state.isPolygonPanelOpen).toBe(false);
        expect(state.importedRoute).toBeNull();
        expect(state.stationPlanRoutePath).toEqual([]);
        expect(state.areaStep).toBe('pending');
        expect(state.areaPOIs).toEqual([]);
        expect(state.mode).toBe('view');
    });
});

describe('leaving the stops tab', () => {
    it('only a computed, unsaved plan counts as unsaved (a drawn area alone does not)', () => {
        const drawn = reduce(undefined, openPlanner(), startArea(), at(1), at(2), at(3), finishArea());
        expect(hasUnsavedPlan(drawn)).toBe(false);
        const planned = reduce(drawn, setPlannedStations([station]));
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

describe('scan route: the corridor follows the accepted route', () => {
    const path1 = [{ lat: 13.74, lng: 100.53 }, { lat: 13.75, lng: 100.54 }];
    const path2 = [{ lat: 13.74, lng: 100.53 }, { lat: 13.76, lng: 100.52 }, { lat: 13.75, lng: 100.54 }];
    const options = [{ path: path1, distanceM: 1500, durationS: 200 }, { path: path2, distanceM: 2100, durationS: 260 }];
    const accepted = () => reduce(undefined, openPlanner(), setRouteOptions(options), acceptRoute());

    it('is set when a route is accepted, not before', () => {
        expect(reduce(undefined, openPlanner(), setRouteOptions(options)).scanRoute).toBeNull();
        expect(accepted().scanRoute).toEqual(path1);
    });

    it('stays the same when planning re-sets the drawn path (no refetch after planning)', () => {
        const before = accepted();
        const after = reduce(before, setStationPlanRoutePath([...path1]));
        expect(after.scanRoute).toBe(before.scanRoute);
    });

    it('changes with the route: another suggestion, or new A/B', () => {
        const other = reduce(accepted(), editRoute(), selectRouteOption(1), acceptRoute());
        expect(other.scanRoute).toEqual(path2);
        expect(reduce(accepted(), editRoute()).scanRoute).toBeNull();
        expect(reduce(accepted(), setStationPlanPointA({ lat: 13.7, lng: 100.5 })).scanRoute).toBeNull();
    });
});

describe('step 1, area & POIs', () => {
    it('draw, scan: finished once its POIs arrive; every category counts at first', () => {
        let state = reduce(undefined, openPlanner(), startArea());
        expect(state.mode).toBe('area');
        state = reduce(state, at(1), at(2), finishArea());
        expect(state.areaStep).toBe('drawing'); // at least 3 corners
        state = reduce(state, at(3), finishArea());
        expect(state.areaStep).toBe('drawn');
        expect(state.mode).toBe('view');
        expect(isAreaScanned(state)).toBe(false); // POIs still loading
        state = reduce(state, setAreaPOIs([school]));
        expect(isAreaScanned(state)).toBe(true);
        expect(state.areaCategories).toEqual(['education']);
    });

    it('clearing the corners while drawing keeps drawing', () => {
        const state = reduce(undefined, openPlanner(), startArea(), at(1), at(2), clearAreaDrawing());
        expect(state.areaVertices).toEqual([]);
        expect(state.areaStep).toBe('drawing');
        expect(state.mode).toBe('area');
    });

    it('redrawing the area clears its POIs and everything after it: route and plan', () => {
        let state = reduce(undefined, openPlanner(), startArea(), at(1), at(2), at(3), finishArea(), setAreaPOIs([school]),
            setStationPlanPointA({ lat: 13.7, lng: 100.5 }),
            setRouteOptions([{ path: path1, distanceM: 1, durationS: 1 }]), acceptRoute(),
            setPlannedStations([station]));
        state = reduce(state, startArea());
        expect(state.areaStep).toBe('drawing');
        expect(state.areaPOIs).toEqual([]);
        expect(state.stationPlanPointA).toBeNull();
        expect(state.routeReview).toBe('none');
        expect(state.scanRoute).toBeNull();
        expect(state.plannedStations).toEqual([]);
    });

    it('discarding the plan keeps the area and the route', () => {
        let state = reduce(undefined, openPlanner(), startArea(), at(1), at(2), at(3), finishArea(), setAreaPOIs([school]),
            setRouteOptions([{ path: path1, distanceM: 1, durationS: 1 }]), acceptRoute(), setPlannedStations([station]));
        state = reduce(state, discardPlan());
        expect(state.plannedStations).toEqual([]);
        expect(state.routeReview).toBe('accepted');
        expect(state.areaPOIs).toEqual([school]);
    });
});

describe('station planner: after a successful save', () => {
    const planned = () => {
        let state = reduce(undefined, openPlanner(), startArea(), at(1), at(2), at(3), finishArea(), setAreaPOIs([school]));
        state = reduce(state, setStationPlanPointA({ lat: 13.74, lng: 100.53 }), setRouteOptions([{ path: path1, distanceM: 1, durationS: 1 }]), acceptRoute(), setPlannedStations([station]));
        return { ...state, stationPlanPointB: { lat: 13.75, lng: 100.54 } };
    };

    it('goes back to the route step: area and POIs kept, A/B, route and results cleared', () => {
        const state = reduce(planned(), planSaved());
        expect(isAreaScanned(state)).toBe(true);
        expect(state.areaPOIs).toEqual([school]);
        expect(state.stationPlanPointA).toBeNull();
        expect(state.stationPlanPointB).toBeNull();
        expect(state.routeReview).toBe('none');
        expect(state.stationPlanRoutePath).toEqual([]);
        expect(state.plannedStations).toEqual([]);
        expect(hasUnsavedPlan(state)).toBe(false);
        expect(state.isPolygonPanelOpen).toBe(true);
        // area done, route current, nothing planned: no results step
        expect(plannerStepStatuses({ areaReady: true, routeReady: false, planned: state.plannedStations.length > 0 }))
            .toEqual({ area: 'done', route: 'current', settings: 'next', results: 'next' });
    });

    it('a plan along an imported route also goes back to the route step', () => {
        const route = { routeId: 'r', shortName: null, pointA: { lat: 0, lng: 0 }, pointB: { lat: 1, lng: 1 }, shape: [{ lat: 0, lng: 0 }, { lat: 1, lng: 1 }] };
        let state = reduce(planned(), setImportedRoute(route as never), setPlannedStations([station]));
        state = reduce(state, planSaved());
        expect(state.importedRoute).toBeNull();
        expect(state.stationPlanPointA).toBeNull();
        expect(state.stationPlanRoutePath).toEqual([]);
        expect(state.isPolygonPanelOpen).toBe(true);
        expect(isAreaScanned(state)).toBe(true);
    });

    it('the notice says what was saved', () => {
        expect(savedNoticeText({ kind: 'stops-and-route', stations: 7 })).toBe('7 stations and the route are saved');
        expect(savedNoticeText({ kind: 'stops', stations: 7 })).toBe('7 stations are saved');
        expect(savedNoticeText({ kind: 'stops', stations: 1 })).toBe('1 station is saved');
    });
});
