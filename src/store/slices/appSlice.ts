import { createSlice } from "@reduxjs/toolkit";
import type { PayloadAction } from "@reduxjs/toolkit";
import type { AppState } from "../states";
import type { Content, ImportedRoute, PlannedStation, Point, POI, RouteOption } from "../../types";
import type { modes } from "../../data";
import type { CoverageEntry } from "../states";
import { roundCoord } from '../../factory';

const initialState: AppState = {
    content: 'stops',
    isStopDetailOpen: false,
    selectedStop: null,
    isRouteDetailOpen: false,
    selectedRoute: null,
    isCalendarDetailOpen: false,
    selectedCalendar: null,
    isTripDetailOpen: false,
    selectedTrip: null,
    mode: 'view',
    isPolygonPanelOpen: false,
    stationPlanPointA: null,
    stationPlanPointB: null,
    stationCount: 3,
    plannedStations: [],
    stationPlanRoutePath: [],
    coverageReport: [],
    priorityCategoryIds: [],
    importedRoute: null,
    routeOptions: [],
    selectedRouteOption: 0,
    viaPoints: [],
    routeReview: 'none',
    scanRoute: null,
    areaStep: 'pending',
    areaVertices: [],
    areaPOIs: [],
    areaLoaded: false,
    areaCategories: [],
    tripsUpdateOffer: null,
}

/** Forget the area and its POIs (the step itself is set by the caller) */
function resetArea(state: AppState) {
    state.areaVertices = [];
    state.areaPOIs = [];
    state.areaLoaded = false;
    state.areaCategories = [];
}

/** Drop the computed plan (stations and coverage); the steps before it stay */
function resetPlan(state: AppState) {
    state.plannedStations = [];
    state.coverageReport = [];
}

/** Forget the A→B route (suggestions, via points, acceptance) and the plan built on it */
function resetRouteReview(state: AppState) {
    state.routeOptions = [];
    state.selectedRouteOption = 0;
    state.viaPoints = [];
    state.routeReview = 'none';
    state.stationPlanRoutePath = state.importedRoute?.shape ?? [];
    state.plannedStations = [];
    state.scanRoute = state.importedRoute?.shape ?? null;
}

/** Forget the planner's area, plan and results (the panel itself is left as it is) */
function clearPlanner(state: AppState) {
    state.stationPlanPointA = null;
    state.stationPlanPointB = null;
    state.plannedStations = [];
    state.stationPlanRoutePath = [];
    state.coverageReport = [];
    state.priorityCategoryIds = [];
    state.importedRoute = null;
    resetArea(state);
    state.areaStep = 'pending';
    resetRouteReview(state);
}

const appSlice = createSlice({
    name: "appState",
    initialState,
    reducers: {
        setContent: (state, { payload }: PayloadAction<Content>) => {
            state.content = payload;
        },
        openStopDetail: (state, action: PayloadAction<AppState['selectedStop']>) => {
            state.isStopDetailOpen = true;
            state.selectedStop = action.payload || null;
            if (action.payload?.mode === 'new') {
                state.mode = 'mark';
            }
        },
        closeStopDetail: (state) => {
            state.isStopDetailOpen = false;
            state.selectedStop = null;
            state.mode = 'view';
        },
        setMode: (state, action: PayloadAction<typeof modes[number]>) => {
            state.mode = action.payload;
        },
        updateStopCoordinates: (state, action: PayloadAction<{ lat: number; lng: number; stopIndex?: number }>) => {
            if (state.selectedStop) {
                state.selectedStop.lat = roundCoord(action.payload.lat);
                state.selectedStop.lng = roundCoord(action.payload.lng);
                if (action.payload.stopIndex !== undefined) {
                    state.selectedStop.stopIndex = action.payload.stopIndex;
                }
            }
        },
        openRouteDetail: (state, action: PayloadAction<AppState['selectedRoute']>) => {
            state.isRouteDetailOpen = true;
            state.selectedRoute = action.payload || null;
            if (action.payload?.mode === 'new') {
                state.mode = 'draw';
            }
        },
        /** After a route save that left trips on its old stops (null: nothing to offer) */
        offerTripsUpdate: (state, action: PayloadAction<AppState['tripsUpdateOffer']>) => {
            state.tripsUpdateOffer = action.payload;
        },
        closeRouteDetail: (state) => {
            state.isRouteDetailOpen = false;
            state.selectedRoute = null;
            state.mode = 'view';
        },
        openCalendarDetail: (state, action: PayloadAction<AppState['selectedCalendar']>) => {
            state.isCalendarDetailOpen = true;
            state.selectedCalendar = action.payload || null;
            state.mode = 'edit';
        },
        closeCalendarDetail: (state) => {
            state.isCalendarDetailOpen = false;
            state.selectedCalendar = null;
            state.mode = 'view';
        },
        openTripDetail: (state, action: PayloadAction<AppState['selectedTrip']>) => {
            state.isTripDetailOpen = true;
            state.selectedTrip = action.payload || null;
            state.mode = 'edit';
        },
        closeTripDetail: (state) => {
            state.isTripDetailOpen = false;
            state.selectedTrip = null;
            state.mode = 'view';
        },
        /** Open the station planner (at its first unfinished step; a route or plan in progress is kept) */
        openPlanner: (state) => {
            state.isPolygonPanelOpen = true;
        },
        /** Close the planner and clear its area, plan and map layers */
        closePlanner: (state) => {
            clearPlanner(state);
            state.isPolygonPanelOpen = false;
            state.mode = 'view';
        },
        // ── Step 1, area & POIs: draw an area, scan its POIs once, choose the categories ──
        /**
         * Draw the area (again). Everything after it (its POIs, the route and
         * the plan) is cleared: the planner asks first when there is any.
         */
        startArea: (state) => {
            resetArea(state);
            state.areaStep = 'drawing';
            state.mode = 'area';
            state.stationPlanPointA = state.importedRoute?.pointA ?? null;
            state.stationPlanPointB = state.importedRoute?.pointB ?? null;
            resetRouteReview(state);
            resetPlan(state);
        },
        addAreaVertex: (state, action: PayloadAction<Point>) => {
            if (state.areaStep === 'drawing') state.areaVertices.push(action.payload);
        },
        /** Clear the corners while drawing */
        clearAreaDrawing: (state) => {
            if (state.areaStep !== 'drawing') return;
            state.areaVertices = [];
        },
        /** The area is finished: its POIs are scanned next */
        finishArea: (state) => {
            if (state.areaStep !== 'drawing' || state.areaVertices.length < 3) return;
            state.areaStep = 'drawn';
            if (state.mode === 'area') state.mode = 'view';
        },
        /** The area's complete POIs; every category found counts at first */
        setAreaPOIs: (state, action: PayloadAction<POI[]>) => {
            state.areaPOIs = action.payload;
            state.areaLoaded = true;
            state.areaCategories = Array.from(new Set(action.payload.map(p => p.categoryLabel)));
        },
        setAreaCategories: (state, action: PayloadAction<string[]>) => {
            state.areaCategories = action.payload;
        },
        /** Drop the computed plan only (a change it no longer matches, confirmed by the user) */
        discardPlan: (state) => {
            resetPlan(state);
        },
        setStationPlanPointA: (state, action: PayloadAction<Point>) => {
            state.stationPlanPointA = action.payload;
            resetRouteReview(state);
        },
        setStationPlanPointB: (state, action: PayloadAction<Point>) => {
            state.stationPlanPointB = action.payload;
            resetRouteReview(state);
        },
        setStationCount: (state, action: PayloadAction<number>) => {
            state.stationCount = action.payload;
        },
        setPlannedStations: (state, action: PayloadAction<PlannedStation[]>) => {
            state.plannedStations = action.payload;
        },
        clearStationPlan: (state) => {
            // An imported route keeps its own A/B and shape; only the plan is cleared
            state.stationPlanPointA = state.importedRoute?.pointA ?? null;
            state.stationPlanPointB = state.importedRoute?.pointB ?? null;
            state.plannedStations = [];
            state.stationPlanRoutePath = state.importedRoute?.shape ?? [];
            state.stationCount = 3;
            state.coverageReport = [];
            state.priorityCategoryIds = [];
            resetRouteReview(state);
        },
        /**
         * The plan was saved: back to the route step. The area and its POIs stay;
         * A/B, the route (an imported one too) and the plan go.
         */
        planSaved: (state) => {
            state.importedRoute = null;
            state.stationPlanPointA = null;
            state.stationPlanPointB = null;
            state.stationCount = 3;
            state.coverageReport = [];
            state.priorityCategoryIds = [];
            if (state.mode === 'pickA' || state.mode === 'pickB') state.mode = 'view';
            resetRouteReview(state);
        },
        setStationPlanRoutePath: (state, action: PayloadAction<Point[]>) => {
            state.stationPlanRoutePath = action.payload;
        },
        setCoverageReport: (state, action: PayloadAction<CoverageEntry[]>) => {
            state.coverageReport = action.payload;
        },
        setPriorityCategoryIds: (state, action: PayloadAction<string[]>) => {
            state.priorityCategoryIds = action.payload;
        },
        /**
         * Switch to imported-route mode: the route's shape replaces the routed
         * A→B path, its endpoints become A/B, and the POI panel opens (POIs
         * come from the drawn area, within 700 m of the shape).
         */
        setImportedRoute: (state, action: PayloadAction<ImportedRoute>) => {
            const route = action.payload;
            state.importedRoute = route;
            state.isPolygonPanelOpen = true;
            state.stationPlanPointA = route.pointA;
            state.stationPlanPointB = route.pointB;
            state.stationPlanRoutePath = route.shape;
            state.plannedStations = [];
            state.coverageReport = [];
            state.priorityCategoryIds = [];
            state.mode = 'view';
            resetRouteReview(state);
        },
        // ── A→B route review: suggest → accept, or adjust with via points ──
        setRouteOptions: (state, action: PayloadAction<RouteOption[]>) => {
            state.routeOptions = action.payload;
            state.selectedRouteOption = 0;
            state.viaPoints = [];
            state.routeReview = action.payload.length > 0 ? 'review' : 'none';
            state.stationPlanRoutePath = action.payload[0]?.path ?? [];
            state.plannedStations = [];
        },
        selectRouteOption: (state, action: PayloadAction<number>) => {
            const option = state.routeOptions[action.payload];
            if (!option || state.routeReview !== 'review') return;
            state.selectedRouteOption = action.payload;
            state.stationPlanRoutePath = option.path;
        },
        startAdjustRoute: (state) => {
            if (state.routeReview === 'none') return;
            state.routeReview = 'adjusting';
            state.scanRoute = state.importedRoute?.shape ?? null;
            state.mode = 'addVia';
            state.plannedStations = [];
        },
        setViaPoints: (state, action: PayloadAction<Point[]>) => {
            state.viaPoints = action.payload;
        },
        /** Path of the route through the current via points */
        setAdjustedRoutePath: (state, action: PayloadAction<Point[]>) => {
            state.stationPlanRoutePath = action.payload;
        },
        /** Drop all via points and go back to the suggestions */
        resetAdjustRoute: (state) => {
            state.viaPoints = [];
            state.routeReview = 'review';
            state.mode = 'view';
            state.stationPlanRoutePath = state.routeOptions[state.selectedRouteOption]?.path ?? [];
        },
        acceptRoute: (state) => {
            if (state.stationPlanRoutePath.length < 2) return;
            state.routeReview = 'accepted';
            state.scanRoute = state.stationPlanRoutePath;
            if (state.mode === 'addVia') state.mode = 'view';
        },
        /** Re-open the accepted route for review (the plan built on it is cleared) */
        editRoute: (state) => {
            state.routeReview = state.viaPoints.length > 0 ? 'adjusting' : 'review';
            state.scanRoute = state.importedRoute?.shape ?? null;
            if (state.routeReview === 'adjusting') state.mode = 'addVia';
            state.plannedStations = [];
        },
        clearImportedRoute: (state) => {
            state.importedRoute = null;
            state.isPolygonPanelOpen = false;
            state.stationPlanPointA = null;
            state.stationPlanPointB = null;
            state.stationPlanRoutePath = [];
            state.plannedStations = [];
            state.coverageReport = [];
            state.priorityCategoryIds = [];
            state.mode = 'view';
            resetRouteReview(state);
        }
    }
})

export const {
    openStopDetail,
    closeStopDetail,
    setMode,
    updateStopCoordinates,
    setContent,
    openRouteDetail,
    offerTripsUpdate,
    closeRouteDetail,
    openCalendarDetail,
    closeCalendarDetail,
    openTripDetail,
    closeTripDetail,
    openPlanner,
    startArea,
    addAreaVertex,
    clearAreaDrawing,
    finishArea,
    setAreaPOIs,
    setAreaCategories,
    discardPlan,
    closePlanner,
    setStationPlanPointA,
    setStationPlanPointB,
    setStationCount,
    setPlannedStations,
    clearStationPlan,
    planSaved,
    setStationPlanRoutePath,
    setCoverageReport,
    setPriorityCategoryIds,
    setImportedRoute,
    clearImportedRoute,
    setRouteOptions,
    selectRouteOption,
    startAdjustRoute,
    setViaPoints,
    setAdjustedRoutePath,
    resetAdjustRoute,
    acceptRoute,
    editRoute,
} = appSlice.actions;
export default appSlice;

/** Whether any right-hand detail panel (stop, route, calendar, trip) is open */
export const isAnyDetailOpen = (state: AppState): boolean =>
    Boolean(state.isStopDetailOpen || state.isRouteDetailOpen || state.isCalendarDetailOpen || state.isTripDetailOpen);

/** The planner holds a computed plan that hasn't been saved (leaving the stops tab would lose it) */
export const hasUnsavedPlan = (state: AppState): boolean => state.plannedStations.length > 0;

/** Step 1's area is drawn and its POIs loaded completely */
export const isAreaScanned = (state: AppState): boolean => state.areaStep === 'drawn' && state.areaLoaded;
