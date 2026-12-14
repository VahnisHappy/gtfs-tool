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
    polygonVertices: [],
    polygonClosed: false,
    isPolygonPanelOpen: false,
    stationPlanPointA: null,
    stationPlanPointB: null,
    stationCount: 3,
    plannedStations: [],
    stationPlanRoutePath: [],
    selectedPOIs: [],
    coverageReport: [],
    priorityCategoryIds: [],
    allFoundCategories: [],
    importedRoute: null,
    routeOptions: [],
    selectedRouteOption: 0,
    viaPoints: [],
    routeReview: 'none',
    scanArea: 'corridor',
    scanRoute: null,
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
    state.polygonVertices = [];
    state.polygonClosed = false;
    state.stationPlanPointA = null;
    state.stationPlanPointB = null;
    state.plannedStations = [];
    state.stationPlanRoutePath = [];
    state.selectedPOIs = [];
    state.coverageReport = [];
    state.priorityCategoryIds = [];
    state.allFoundCategories = [];
    state.importedRoute = null;
    state.scanArea = 'corridor';
    resetRouteReview(state);
}

const appSlice = createSlice({
    name: "appState",
    initialState,
    reducers: {
        setContent: (state, { payload }: PayloadAction<Content>) => {
            state.content = payload;
        },
        openStopDetail: (state, action: PayloadAction<any>) => {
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
        openRouteDetail: (state, action: PayloadAction<any>) => {
            state.isRouteDetailOpen = true;
            state.selectedRoute = action.payload || null;
            if (action.payload?.mode === 'new') {
                state.mode = 'draw';
            }
        },
        closeRouteDetail: (state) => {
            state.isRouteDetailOpen = false;
            state.selectedRoute = null;
            state.mode = 'view';
        },
        openCalendarDetail: (state, action: PayloadAction<any>) => {
            state.isCalendarDetailOpen = true;
            state.selectedCalendar = action.payload || null;
            state.mode = 'edit';
        },
        closeCalendarDetail: (state) => {
            state.isCalendarDetailOpen = false;
            state.selectedCalendar = null;
            state.mode = 'view';
        },
        openTripDetail: (state, action: PayloadAction<any>) => {
            state.isTripDetailOpen = true;
            state.selectedTrip = action.payload || null;
            state.mode = 'edit';
        },
        closeTripDetail: (state) => {
            state.isTripDetailOpen = false;
            state.selectedTrip = null;
            state.mode = 'view';
        },
        /**
         * Open the station planner. Without an area yet, drawing starts at once
         * (map clicks add corners); an existing area or plan is kept.
         */
        openPlanner: (state) => {
            state.isPolygonPanelOpen = true;
            if (!state.importedRoute && !state.polygonClosed && state.polygonVertices.length === 0) {
                state.mode = 'polygon';
            }
        },
        addPolygonVertex: (state, action: PayloadAction<Point>) => {
            if (!state.polygonClosed) {
                state.polygonVertices.push(action.payload);
            }
        },
        closePolygon: (state) => {
            state.polygonClosed = true;
            state.isPolygonPanelOpen = true;
        },
        /** Drop the area and everything planned in it; an open planner starts drawing again */
        clearPolygon: (state) => {
            clearPlanner(state);
            state.mode = state.isPolygonPanelOpen ? 'polygon' : 'view';
        },
        /** Close the planner and clear its area, plan and map layers */
        closePlanner: (state) => {
            clearPlanner(state);
            state.isPolygonPanelOpen = false;
            state.mode = 'view';
        },
        /** Scan a drawn polygon instead of the route corridor: start drawing; the plan is dropped */
        chooseCustomArea: (state) => {
            state.scanArea = 'custom';
            state.polygonVertices = [];
            state.polygonClosed = false;
            state.plannedStations = [];
            state.coverageReport = [];
            state.mode = 'polygon';
        },
        /** Back to the route corridor: the drawn polygon and the plan are dropped */
        chooseRouteCorridor: (state) => {
            state.scanArea = 'corridor';
            state.polygonVertices = [];
            state.polygonClosed = false;
            state.plannedStations = [];
            state.coverageReport = [];
            if (state.mode === 'polygon') state.mode = 'view';
        },
        openPolygonPanel: (state) => {
            state.isPolygonPanelOpen = true;
        },
        closePolygonPanel: (state) => {
            state.isPolygonPanelOpen = false;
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
            state.allFoundCategories = [];
            resetRouteReview(state);
        },
        setStationPlanRoutePath: (state, action: PayloadAction<Point[]>) => {
            state.stationPlanRoutePath = action.payload;
        },
        setSelectedPOIs: (state, action: PayloadAction<POI[]>) => {
            state.selectedPOIs = action.payload;
        },
        setCoverageReport: (state, action: PayloadAction<CoverageEntry[]>) => {
            state.coverageReport = action.payload;
        },
        setPriorityCategoryIds: (state, action: PayloadAction<string[]>) => {
            state.priorityCategoryIds = action.payload;
        },
        setAllFoundCategories: (state, action: PayloadAction<string[]>) => {
            state.allFoundCategories = action.payload;
        },
        /**
         * Switch to imported-route mode: the route's shape replaces the routed
         * A→B path, its endpoints become A/B, and the POI panel opens (POIs
         * come from a buffer around the shape, not a drawn polygon).
         */
        setImportedRoute: (state, action: PayloadAction<ImportedRoute>) => {
            const route = action.payload;
            state.importedRoute = route;
            state.polygonVertices = [];
            state.polygonClosed = false;
            state.isPolygonPanelOpen = true;
            state.stationPlanPointA = route.pointA;
            state.stationPlanPointB = route.pointB;
            state.stationPlanRoutePath = route.shape;
            state.plannedStations = [];
            state.selectedPOIs = [];
            state.coverageReport = [];
            state.priorityCategoryIds = [];
            state.allFoundCategories = [];
            state.mode = 'view';
            resetRouteReview(state);
        },
        /** Leave imported-route mode and go back to normal (drawn polygon) mode */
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
            state.mode = 'polygon';
            state.stationPlanRoutePath = state.routeOptions[state.selectedRouteOption]?.path ?? [];
        },
        acceptRoute: (state) => {
            if (state.stationPlanRoutePath.length < 2) return;
            state.routeReview = 'accepted';
            state.scanRoute = state.stationPlanRoutePath;
            if (state.mode === 'addVia') state.mode = 'polygon';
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
            state.selectedPOIs = [];
            state.coverageReport = [];
            state.priorityCategoryIds = [];
            state.allFoundCategories = [];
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
    closeRouteDetail,
    openCalendarDetail,
    closeCalendarDetail,
    openTripDetail,
    closeTripDetail,
    openPlanner,
    chooseCustomArea,
    chooseRouteCorridor,
    closePlanner,
    addPolygonVertex,
    closePolygon,
    clearPolygon,
    openPolygonPanel,
    closePolygonPanel,
    setStationPlanPointA,
    setStationPlanPointB,
    setStationCount,
    setPlannedStations,
    clearStationPlan,
    setStationPlanRoutePath,
    setSelectedPOIs,
    setCoverageReport,
    setPriorityCategoryIds,
    setAllFoundCategories,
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
