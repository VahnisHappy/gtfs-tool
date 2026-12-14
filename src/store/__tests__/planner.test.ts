import { describe, expect, it } from 'vitest';
import appSlice, { addExploreVertex, finishExplore, isExploreFinished, setExplorePOIs, skipExplore, startExplore, acceptRoute, chooseCustomArea, chooseRouteCorridor, editRoute, selectRouteOption, setRouteOptions, setStationPlanPointA, setStationPlanRoutePath, addPolygonVertex, clearPolygon, closePlanner, closePolygon, hasUnsavedPlan, openPlanner, setImportedRoute, setPlannedStations } from '../slices/appSlice';
import { studyConditionFrom } from '../../config/studyCondition';
import type { AppState } from '../states';

const reduce = (state: AppState | undefined, ...actions: Parameters<typeof appSlice.reducer>[1][]) =>
    actions.reduce((s, a) => appSlice.reducer(s, a), state ?? appSlice.reducer(undefined, { type: 'init' }));

const corner = (lat: number) => addPolygonVertex({ lat, lng: 100 });

describe('station planner: opening and the custom area', () => {
    it('opens at step 1 (set route): nothing is drawn, map clicks stay ordinary', () => {
        const state = reduce(undefined, openPlanner());
        expect(state.isPolygonPanelOpen).toBe(true);
        expect(state.mode).toBe('view');
        expect(state.scanArea).toBe('corridor');
    });

    it('opening again keeps the area and the mode the user is in', () => {
        let state = reduce(undefined, openPlanner(), chooseCustomArea(), corner(1), corner(2), corner(3), closePolygon());
        state = { ...state, mode: 'pickA' };
        state = reduce(state, openPlanner());
        expect(state.polygonVertices).toHaveLength(3);
        expect(state.mode).toBe('pickA');
    });

    it('custom area: done closes it; clear drops it (not the route) and draws again, the panel stays open', () => {
        let state = reduce(undefined, openPlanner(), setStationPlanPointA({ lat: 13.7, lng: 100.5 }), chooseCustomArea(), corner(1), corner(2), corner(3), closePolygon());
        expect(state.polygonClosed).toBe(true);
        state = reduce(state, clearPolygon());
        expect(state.polygonVertices).toEqual([]);
        expect(state.polygonClosed).toBe(false);
        expect(state.isPolygonPanelOpen).toBe(true);
        expect(state.mode).toBe('polygon');
        expect(state.stationPlanPointA).toEqual({ lat: 13.7, lng: 100.5 });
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

describe('scan area switch', () => {
    it('custom area: drawing starts and the plan is dropped; corridor: back, polygon dropped', () => {
        const planned = reduce(undefined, openPlanner(), setPlannedStations([{ index: 1, position: { lat: 1, lng: 100 }, nearbyPOIs: [] } as never]));
        const custom = reduce(planned, chooseCustomArea());
        expect(custom.scanArea).toBe('custom');
        expect(custom.mode).toBe('polygon');
        expect(custom.plannedStations).toEqual([]);
        const corridor = reduce(custom, corner(1), corner(2), chooseRouteCorridor());
        expect(corridor.scanArea).toBe('corridor');
        expect(corridor.polygonVertices).toEqual([]);
        expect(corridor.mode).toBe('view');
        expect(reduce(corridor, closePlanner()).scanArea).toBe('corridor');
    });
});

describe('explore step', () => {
    const at = (lat: number) => addExploreVertex({ lat, lng: 100.5 + lat / 100 });
    const school = { id: '1', osmType: 'node', name: 's', categoryLabel: 'education', coordinates: [100.5, 13.7], weight: 1 } as never;
    const path1 = [{ lat: 13.74, lng: 100.53 }, { lat: 13.75, lng: 100.54 }];

    it('draw, done, POIs loaded: finished; every category shown on the heatmap', () => {
        let state = reduce(undefined, openPlanner(), startExplore());
        expect(state.mode).toBe('explore');
        state = reduce(state, at(1), at(2), at(3), finishExplore());
        expect(state.exploreStep).toBe('drawn');
        expect(state.mode).toBe('view');
        expect(isExploreFinished(state)).toBe(false); // POIs still loading
        state = reduce(state, setExplorePOIs([school]));
        expect(isExploreFinished(state)).toBe(true);
        expect(state.exploreCategories).toEqual(['education']);
    });

    it('skip finishes it without an area', () => {
        const state = reduce(undefined, openPlanner(), skipExplore());
        expect(isExploreFinished(state)).toBe(true);
        expect(state.exploreVertices).toEqual([]);
    });

    it('going back to redraw keeps the route, clears the scan POIs and the plan', () => {
        let state = reduce(undefined, openPlanner(), skipExplore(),
            setRouteOptions([{ path: path1, distanceM: 1, durationS: 1 }]), acceptRoute(),
            setPlannedStations([{ index: 1, position: { lat: 1, lng: 100 }, nearbyPOIs: [] } as never]));
        state = reduce(state, startExplore());
        expect(state.routeReview).toBe('accepted');
        expect(state.scanRoute).toEqual(path1);
        expect(state.plannedStations).toEqual([]);
        expect(state.selectedPOIs).toEqual([]);
        expect(isExploreFinished(state)).toBe(false);
    });

    it('a custom area can be the explored area; redrawing the explored area drops it', () => {
        let state = reduce(undefined, openPlanner(), startExplore(), at(1), at(2), at(3), finishExplore(), setExplorePOIs([school]));
        state = reduce(state, chooseCustomArea('explore'));
        expect(state.scanArea).toBe('custom');
        expect(state.polygonClosed).toBe(true);
        expect(state.polygonVertices).toEqual(state.exploreVertices);
        expect(state.mode).toBe('view');
        state = reduce(state, startExplore());
        expect(state.scanArea).toBe('corridor');
        expect(state.polygonVertices).toEqual([]);
    });
});
