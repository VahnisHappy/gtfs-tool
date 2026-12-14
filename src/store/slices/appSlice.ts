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
    customAreaFrom: null,
    exploreStep: 'pending',
    exploreVertices: [],
    explorePOIs: [],
    exploreLoaded: false,
    exploreCategories: [],
}

/** Forget the explored area and its POIs (the step itself is set by the caller) */
function resetExplore(state: AppState) {
    state.exploreVertices = [];
    state.explorePOIs = [];
    state.exploreLoaded = false;
    state.exploreCategories = [];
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
    state.customAreaFrom = null;
    resetExplore(state);
    state.exploreStep = 'pending';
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
        /** Open the station planner (at its first unfinished step; a route or plan in progress is kept) */
        openPlanner: (state) => {
            state.isPolygonPanelOpen = true;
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
        /** Drop the drawn custom area and the plan made in it; while it is the scan area, draw again */
        clearPolygon: (state) => {
            state.polygonVertices = [];
            state.polygonClosed = false;
            state.plannedStations = [];
            state.coverageReport = [];
            state.mode = state.isPolygonPanelOpen && state.scanArea === 'custom' ? 'polygon' : 'view';
        },
        /** Close the planner and clear its area, plan and map layers */
        closePlanner: (state) => {
            clearPlanner(state);
            state.isPolygonPanelOpen = false;
            state.mode = 'view';
        },
        /**
         * Scan a custom area instead of the route corridor; the plan is dropped.
         * 'explore': the explored area as it is; 'draw' (default): draw a new one.
         */
        chooseCustomArea: (state, action: PayloadAction<'explore' | 'draw' | undefined>) => {
            const fromExplore = action.payload === 'explore' && state.exploreStep === 'drawn' && state.exploreVertices.length >= 3;
            state.scanArea = 'custom';
            state.customAreaFrom = fromExplore ? 'explore' : 'draw';
            state.polygonVertices = fromExplore ? state.exploreVertices.slice() : [];
            state.polygonClosed = fromExplore;
            state.plannedStations = [];
            state.coverageReport = [];
            state.mode = fromExplore ? 'view' : 'polygon';
        },
        // ── Explore (optional first step): a drawn area whose POIs show demand ──
        /**
         * Draw the explored area (again). The route is kept; the scan-area POIs
         * and any plan are cleared, and a custom area copied from the old
         * explored area falls back to the corridor.
         */
        startExplore: (state) => {
            state.exploreStep = 'drawing';
            resetExplore(state);
            state.mode = 'explore';
            state.selectedPOIs = [];
            state.plannedStations = [];
            state.coverageReport = [];
            if (state.scanArea === 'custom' && state.customAreaFrom === 'explore') {
                state.scanArea = 'corridor';
                state.customAreaFrom = null;
                state.polygonVertices = [];
                state.polygonClosed = false;
            }
        },
        addExploreVertex: (state, action: PayloadAction<Point>) => {
            if (state.exploreStep === 'drawing') state.exploreVertices.push(action.payload);
        },
        /** Explored area done: its POIs are fetched next */
        finishExplore: (state) => {
            if (state.exploreStep !== 'drawing' || state.exploreVertices.length < 3) return;
            state.exploreStep = 'drawn';
            if (state.mode === 'explore') state.mode = 'view';
        },
        /** Clear the explored area and draw it again */
        clearExplore: (state) => {
            resetExplore(state);
            state.exploreStep = 'drawing';
            state.mode = 'explore';
        },
        skipExplore: (state) => {
            resetExplore(state);
            state.exploreStep = 'skipped';
            if (state.mode === 'explore') state.mode = 'view';
        },
        /** The complete POIs of the explored area; every category is shown at first */
        setExplorePOIs: (state, action: PayloadAction<POI[]>) => {
            state.explorePOIs = action.payload;
            state.exploreLoaded = true;
            state.exploreCategories = Array.from(new Set(action.payload.map(p => p.categoryLabel)));
        },
        setExploreCategories: (state, action: PayloadAction<string[]>) => {
            state.exploreCategories = action.payload;
        },
        /** Back to the route corridor: the drawn polygon and the plan are dropped */
        chooseRouteCorridor: (state) => {
            state.scanArea = 'corridor';
            state.customAreaFrom = null;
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
    startExplore,
    addExploreVertex,
    finishExplore,
    clearExplore,
    skipExplore,
    setExplorePOIs,
    setExploreCategories,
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

/** The explore step is finished: skipped, or an area whose POIs loaded completely */
export const isExploreFinished = (state: AppState): boolean =>
    state.exploreStep === 'skipped' || (state.exploreStep === 'drawn' && state.exploreLoaded);
