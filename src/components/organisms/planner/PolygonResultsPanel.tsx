import { useSelector, useDispatch } from 'react-redux';
import RightPanel from '../RightPanel';
import type { RootState } from '../../../store';
import {
    startArea, finishArea, clearAreaDrawing, planSaved, setAreaPOIs, setAreaCategories, discardPlan, closePlanner,
    setStationCount, setPlannedStations, clearStationPlan, setMode, setStationPlanRoutePath, setCoverageReport,
    setPriorityCategoryIds, setRouteOptions, selectRouteOption, startAdjustRoute, setAdjustedRoutePath, resetAdjustRoute,
    acceptRoute, editRoute,
} from '../../../store/slices/appSlice';
import { MapActions, StopActions, RouteActions } from '../../../store/actions';
import { useState, useEffect, useMemo, useCallback, useSyncExternalStore } from 'react';
import { usePlanMethod } from '../../../hooks/usePlanMethod';
import { methodLabel } from '../../../constants/methods';
import { MAP_STYLES, poi_categories } from '../../../data';
import { findOptimalStationCountGridSa } from '../../../services/stationPlanner';
import { haversine } from '../../../factory';
import type { CandidateMethod, PlannedStation, PlanRoute, RouteOption } from '../../../types';
import { poisInCategories, scanPOIs } from '../../../services/planner/scanArea';
import type { ScanSource } from '../../../services/planner/scanArea';
import { corridorLeavesArea, corridorPOIs } from '../../../services/planner/corridorCoverage';
import type { ScannedArea } from '../../../services/planner/corridorCoverage';
import { usePoiScan } from '../../../hooks/usePoiScan';
import { useCorridorPath } from '../../../hooks/useCorridorPath';
import { usePlanRun } from '../../../hooks/usePlanRun';
import type { PlanRequest } from '../../../hooks/usePlanRun';
import { plannerStepStatuses } from '../../../services/planner/plannerSteps';
import {
    UI_PULL_RADIUS,
    buildComparisonExport,
    comparisonExportFileName,
    importedPlanRoute,
} from '../../../services/stationPlanRunner';
import type { PlanRunResult } from '../../../services/stationPlanRunner';
import { errorReason, stopsApi, routesApi } from '../../../services/api';
import { planHasRoute, planRouteDefaults, planStopLabels, savePlan } from '../../../services/planner/planSave';
import type { PlanStopLabel } from '../../../services/planner/planSave';
import Notice from '../../molecules/Notice';
import ConfirmDialog from '../../molecules/ConfirmDialog';
import { idInUse } from '../../../services/uniqueIds';
import type { Route } from '../../../types';
import PlannerStepper from './PlannerStepper';
import PlannerStep from './PlannerStep';
import PlannerSavedNotice from './PlannerSavedNotice';
import { stationHighlight } from '../../../services/stopHighlight';
import { plannedStationNames } from '../../../services/mapLabels';
import type { SavedNotice } from '../../../services/planner/plannerSavedNotice';
import PlannerRouteStep from './PlannerRouteStep';
import PlannerAreaPoisStep from './PlannerAreaPoisStep';
import PlannerSettingsStep from './PlannerSettingsStep';
import PlanProgressRow from './PlanProgressRow';
import PlannerWhySection from './PlannerWhySection';
import { areaCategoryCounts, categoryCoverage } from '../../../services/planner/areaDisplay';
import { SCAN_CORRIDOR_METERS } from '../../../services/planner/scanArea';
import { APP_PLAN_SETTINGS, DEFAULT_CANDIDATE_METHOD } from '../../../constants/plannerMethod';
import { routeThrough, suggestRoutes } from '../../../services/planner/routeSuggestion';
import RouteReviewPanel from './RouteReviewPanel';
import { planDimmed, planMethod } from '../../../services/planner/planMethod';
import { loadLoaderDrawings } from '../../../services/planner/loaderDrawings';
import { LOADING_SHOW_DELAY_MS, useShownAfter } from '../../../hooks/useElapsed';
import StopShapeIcon from '../../atoms/StopShapeIcon';
import { FOCUS_RING, SECONDARY_ACTION, fieldClass } from '../../../theme/styles';
import { usePlanReady } from '../../../hooks/usePlanReady';
import { boundsOf, userMovedMapAt } from '../../../services/mapFocus';
import { newRouteColor } from '../../../theme/colors';
import { keepOldStopsNote, stopChangeImpact, withoutDirectionStops } from '../../../services/routeStopChange';
import { gtfsApi } from '../../../services/gtfsApi';
import { offerTripsUpdate } from '../../../store/slices/appSlice';
import RouteTripsUpdate from '../RouteTripsUpdate';

/** The result of the last "plan" click, with the inputs needed to export it */
type LastRun = {
    result: PlanRunResult,
    method: CandidateMethod,
};

/** A change that drops later work, waiting for "discard the current plan?" */
type PendingDiscard = { change: () => void, message: string };

/** The stop naming and route fields: a field filling the row beside its label */
const namingField = (invalid = false) => `min-w-0 flex-1 ${fieldClass({ invalid })}`;

/**
 * Sensitivity analysis (thesis experiment, dev only), logged to the console. It runs on the
 * page, not in the worker. The candidate grid doesn't depend on the radius, so after the
 * first combination every OSRM matrix comes from the cache (walkingDistanceMatrix.ts).
 */
async function logSensitivityAnalysis({ input: { pois }, route: { path } }: PlanRunResult) {
    const sensitivityResults = [];
    for (const radius of [400, 500, 600]) {
        for (const target of [0.85, 0.90, 0.95]) {
            // The count search's own best selection for its optimalP (as the plan button uses)
            const sResult = await findOptimalStationCountGridSa({
                pointA: path[0], pointB: path[path.length - 1], pois, routePath: path,
                pullRadius: radius,
                maxStations: 50,
                minStopSpacing: APP_PLAN_SETTINGS.minStopSpacing,
                coverageTarget: target,
            });
            const sCount = sResult.optimalP;
            const sStations = sResult.placement.stations;

            // Per-category coverage for this combination
            const sCoverage = poi_categories.map(cat => {
                const catPOIs = pois.filter(p => p.categoryLabel === cat.id);
                const covered = catPOIs.filter(poi =>
                    sStations.some(s => {
                        const poiPoint = { lat: poi.coordinates[1], lng: poi.coordinates[0] };
                        return haversine(s.position, poiPoint) <= radius;
                    })
                );
                return {
                    category: cat.label,
                    total: catPOIs.length,
                    covered: covered.length,
                    rate: catPOIs.length > 0 ? Math.round(covered.length / catPOIs.length * 100) : 0,
                };
            }).filter(c => c.total > 0);

            const avgCoverage = sCoverage.length > 0
                ? Math.round(sCoverage.reduce((s, c) => s + c.rate, 0) / sCoverage.length)
                : 0;

            sensitivityResults.push({
                pullRadius: radius,
                coverageTarget: target,
                stationCount: sCount,
                avgCoverage: `${avgCoverage}%`,
                perCategory: sCoverage.map(c => `${c.category}:${c.rate}%`).join(', '),
            });
        }
    }
    console.log('%c── SIC Sensitivity Analysis ──', 'font-weight:bold; color:#00A8E8');
    console.table(sensitivityResults);
}

/**
 * The station planner, four steps:
 *   1. area & POIs: draw an area, scan its POIs once, choose the categories;
 *   2. route: A and B, a suggested route, adjust, accept. Planning uses the
 *      chosen POIs within 700 m of it, taken from the scan (never a second
 *      fetch; places outside the drawn area don't count);
 *   3. settings: station count (auto by default) and method, then "plan";
 *   4. results: summary, stations, naming and saving; details collapsed.
 * Each step boundary is a named handler (for study logging).
 */
/** "1 station ready", "8 stations ready": the results heading, its announcement and the hidden tab's title */
const readyText = (count: number) => `${count} station${count !== 1 ? 's' : ''} ready`;

export default function PolygonResultsPanel() {
    const dispatch = useDispatch();
    const isOpen = useSelector((state: RootState) => state.appState.isPolygonPanelOpen);
    const pointA = useSelector((state: RootState) => state.appState.stationPlanPointA);
    const pointB = useSelector((state: RootState) => state.appState.stationPlanPointB);
    const plannedStations = useSelector((state: RootState) => state.appState.plannedStations);
    const mode = useSelector((state: RootState) => state.appState.mode);
    const stationPlanRoutePath = useSelector((state: RootState) => state.appState.stationPlanRoutePath);
    const coverageReport = useSelector((state: RootState) => state.appState.coverageReport);
    const stops = useSelector((state: RootState) => state.stopState.data);
    const routes = useSelector((state: RootState) => state.routeState.data);
    const trips = useSelector((state: RootState) => state.tripState.data);
    const importedRoute = useSelector((state: RootState) => state.appState.importedRoute);
    const areaStep = useSelector((state: RootState) => state.appState.areaStep);
    const areaVertices = useSelector((state: RootState) => state.appState.areaVertices);
    const areaPOIs = useSelector((state: RootState) => state.appState.areaPOIs);
    const areaLoaded = useSelector((state: RootState) => state.appState.areaLoaded);
    const areaCategories = useSelector((state: RootState) => state.appState.areaCategories);
    const dark = useSelector((state: RootState) => state.mapState.mapStyle === MAP_STYLES.find(({ label }) => label === 'dark')?.id);
    const priorityCategoryIds = useSelector((state: RootState) => state.appState.priorityCategoryIds);
    const routeOptions = useSelector((state: RootState) => state.appState.routeOptions);
    const selectedRouteOption = useSelector((state: RootState) => state.appState.selectedRouteOption);
    const viaPoints = useSelector((state: RootState) => state.appState.viaPoints);
    const routeReview = useSelector((state: RootState) => state.appState.routeReview);
    const corridorPath = useCorridorPath();

    const [customStationCount, setCustomStationCount] = useState<number | null>(null);
    const [candidateMethod, setCandidateMethod] = useState<CandidateMethod>(DEFAULT_CANDIDATE_METHOD);
    const [lastRun, setLastRun] = useState<LastRun | null>(null);
    /** The method stored with the plan shown (set with its stations): the badges match the map */
    const shownMethod = usePlanMethod();
    /** The station ringed on the map: its row is shown as selected */
    const highlightedStation = useSyncExternalStore(stationHighlight.subscribe, stationHighlight.get);

    // ── Suggested route: A and B set → OSRM suggestions → accept, or adjust with via points ──
    const [routeLoading, setRouteLoading] = useState(false);
    const [routeError, setRouteError] = useState<string | null>(null);
    const [routeRequest, setRouteRequest] = useState(0); // bump to retry a failed suggestion
    const [adjustedRoute, setAdjustedRoute] = useState<RouteOption | null>(null);

    useEffect(() => {
        if (importedRoute || !pointA || !pointB || routeReview !== 'none') return;
        let cancelled = false;
        setRouteLoading(true);
        setRouteError(null);
        suggestRoutes(pointA, pointB)
            .then(options => { if (!cancelled) dispatch(setRouteOptions(options)); })
            .catch(err => { if (!cancelled) setRouteError(err instanceof Error ? err.message : 'Routing failed'); })
            .finally(() => { if (!cancelled) setRouteLoading(false); });
        return () => { cancelled = true; };
    }, [pointA, pointB, importedRoute, routeReview, routeRequest, dispatch]);

    // Re-route A → via… → B whenever the via points change while adjusting
    useEffect(() => {
        if (routeReview !== 'adjusting' || !pointA || !pointB) return;
        setRouteError(null);
        if (viaPoints.length === 0) {
            setAdjustedRoute(null);
            dispatch(setAdjustedRoutePath(routeOptions[selectedRouteOption]?.path ?? []));
            return;
        }
        let cancelled = false;
        setRouteLoading(true);
        routeThrough(pointA, viaPoints, pointB)
            .then(option => {
                if (cancelled) return;
                setAdjustedRoute(option);
                dispatch(setAdjustedRoutePath(option.path));
            })
            .catch(err => { if (!cancelled) setRouteError(err instanceof Error ? err.message : 'Routing failed'); })
            .finally(() => { if (!cancelled) setRouteLoading(false); });
        return () => { cancelled = true; };
    }, [viaPoints, routeReview, pointA, pointB, routeOptions, selectedRouteOption, dispatch]);

    // ── Step 1, area & POIs: one scan of the drawn area (batch fetch rules, cancel, 3-minute limit) ──
    const areaSource = useMemo<ScanSource | null>(
        () => (areaStep === 'drawn' && !areaLoaded ? { kind: 'polygon', ring: areaVertices } : null),
        [areaStep, areaLoaded, areaVertices],
    );
    /** Step 1 boundary: the area's places arrived (complete; a stopped, failed or cut scan gives none) */
    const areaScan = usePoiScan(areaSource, async (source: ScanSource, signal: AbortSignal) => {
        const pois = await scanPOIs(source, undefined, signal);
        dispatch(setAreaPOIs(pois));
        return pois;
    });
    const areaCounts = useMemo(() => areaCategoryCounts(areaPOIs), [areaPOIs]);

    /** What step 1 scanned, limited to the categories that count */
    const scanned = useMemo<ScannedArea | null>(() => {
        if (!areaLoaded) return null;
        return { ring: areaVertices, pois: poisInCategories(areaPOIs, new Set(areaCategories)) };
    }, [areaLoaded, areaVertices, areaPOIs, areaCategories]);
    const areaReady = (scanned?.pois.length ?? 0) > 0;

    // ── Step 2: planning uses the chosen POIs inside the area and within 700 m of the route ──
    /** The corridor reaches outside the drawn area: places there aren't counted */
    const leavesArea = useMemo(
        () => (scanned && corridorPath ? corridorLeavesArea(scanned.ring, corridorPath) : false),
        [scanned, corridorPath],
    );
    const routeAccepted = importedRoute !== null || routeReview === 'accepted';
    /** The planning POIs (taken from the scan, never fetched); null until the route is accepted */
    const planPOIs = useMemo(
        () => (scanned && routeAccepted && corridorPath ? corridorPOIs(scanned, corridorPath) : null),
        [scanned, routeAccepted, corridorPath],
    );
    const routeReady = planPOIs !== null;

    // A cleared plan (clear button, save, new import) has nothing left to export
    useEffect(() => {
        if (plannedStations.length === 0) setLastRun(null);
    }, [plannedStations]);

    const handleFlyTo = (lon: number, lat: number) => {
        dispatch(MapActions.flyToLocation({ lat, lng: lon, zoom: 16 }));
    };

    const handleClose = () => {
        dispatch(closePlanner());
    };

    // ── Changes to an earlier step drop the later work that no longer fits: ask first ──
    const [pendingDiscard, setPendingDiscard] = useState<PendingDiscard | null>(null);
    const confirmDiscard = (needed: boolean, message: string, change: () => void) => {
        if (needed) setPendingDiscard({ change, message });
        else change();
    };
    const hasPlan = plannedStations.length > 0;
    /** A change that only the plan depends on (categories, priority, the route) */
    const confirmDiscardPlan = (change: () => void) => confirmDiscard(hasPlan,
        'The planned stations haven\'t been saved. This change clears them.', change);

    /** Step 1: start drawing the area (the first time) */
    const handleDrawArea = () => dispatch(startArea());
    /** Step 1 boundary: the area is finished; its places are scanned next */
    const handleScanArea = () => dispatch(finishArea());
    /** Step 1: clear the corners while drawing */
    const handleClearCorners = () => dispatch(clearAreaDrawing());
    /**
     * Step 1 boundary: draw the area again. Its places, the route and any plan
     * are cleared (after asking, when there is a route or a plan).
     */
    const handleRedrawArea = () => confirmDiscard(
        hasPlan || (!importedRoute && (pointA !== null || pointB !== null)),
        'Redrawing the area clears its places, the route and any planned stations.',
        () => dispatch(startArea()),
    );
    /** Step 1: the categories that count (the plan built on others is dropped, after asking) */
    const handleCategoriesChange = (categories: string[]) => confirmDiscardPlan(() => {
        dispatch(discardPlan());
        dispatch(setAreaCategories(categories));
    });
    /** Step 1: mark a category as priority, or not (the plan is dropped, after asking) */
    const handleTogglePriority = (categoryId: string) => confirmDiscardPlan(() => {
        dispatch(discardPlan());
        dispatch(setPriorityCategoryIds(priorityCategoryIds.includes(categoryId)
            ? priorityCategoryIds.filter(id => id !== categoryId)
            : [...priorityCategoryIds, categoryId]));
    });

    /** Step 2 boundary: the route changes (new A or B, editing, adjusting, another suggestion) */
    const handleRouteChange = (change: () => void) => confirmDiscardPlan(change);
    const handlePickA = () => handleRouteChange(() => dispatch(setMode('pickA')));
    const handlePickB = () => handleRouteChange(() => dispatch(setMode('pickB')));
    /** Step 2 boundary: the route is accepted */
    const handleAcceptRoute = () => dispatch(acceptRoute());

    /**
     * What "plan" would run: the planning POIs (the chosen categories within 700 m of the
     * route) with the current settings; null while there is nothing to plan. A running plan
     * belongs to this request: any change to it stops that plan (usePlanRun).
     */
    const planRequest = useMemo<PlanRequest | null>(() => {
        if (!isOpen || !pointA || !pointB || !planPOIs || planPOIs.length === 0) return null;
        const allCategories = Array.from(new Set(planPOIs.map(p => p.categoryLabel)));
        // Always an explicit route: the accepted A→B route (or an imported GTFS shape)
        const route: PlanRoute = importedRoute
            ? importedPlanRoute(importedRoute)
            : { path: stationPlanRoutePath, source: viaPoints.length > 0 ? 'adjusted' : 'suggested', viaPoints, imported: null };
        return {
            route,
            pois: planPOIs,
            method: candidateMethod,
            // The starred categories; none = every category counts the same (φ = 1)
            priorityCategories: priorityCategoryIds.filter(c => allCategories.includes(c)),
            allCategories,
            customStationCount,
            ...APP_PLAN_SETTINGS,
        };
    }, [isOpen, pointA, pointB, planPOIs, importedRoute, stationPlanRoutePath, viaPoints, candidateMethod, priorityCategoryIds, customStationCount]);
    const planRun = usePlanRun(planRequest);
    // A finished plan is noticed: scroll (or "view results"), focus, announcement, tab title
    const planReady = usePlanReady(plannedStations);

    // The scan's loading drawings come with the planner, not with the app
    useEffect(() => { if (isOpen) void loadLoaderDrawings(); }, [isOpen]);

    // While a new plan runs, the stations and results it will replace are dimmed after a moment
    // (here and on the map); they come back at once when it is cancelled or fails
    const dimReplaced = useShownAfter(planRun.running !== null && hasPlan, LOADING_SHOW_DELAY_MS);
    useEffect(() => {
        planDimmed.set(dimReplaced ? true : null);
        return () => planDimmed.set(null);
    }, [dimReplaced]);

    /** Step 3 → 4 boundary: "plan", in a worker */
    const handlePlan = () => {
        // One seed for the count search and the placement, reported so the run can be replayed
        const seed = crypto.getRandomValues(new Uint32Array(1))[0];
        const startedAt = Date.now();
        planReady.started();
        planRun.start(seed, result => {
            const { pois, method, priorityCategories } = result.input;
            dispatch(setStationPlanRoutePath(result.route.path));
            dispatch(setStationCount(result.stationCount));
            console.log('[StationPlanner] diagnostics', result.plan.diagnostics, 'elbow scores', result.count?.scores);
            // The map draws these stations in the colour and shape of the method stored with the result
            planMethod.set({ stations: result.plan.stations, method });
            dispatch(setPlannedStations(result.plan.stations));
            setLastRun({ result, method });
            dispatch(setCoverageReport(categoryCoverage(pois, result.plan.stations, priorityCategories, UI_PULL_RADIUS)));
            // The route and its stations in view, clear of both side panels; not when the user
            // moved the map while it planned (they are looking somewhere on purpose)
            const planBounds = boundsOf([...result.route.path, ...result.plan.stations.map(s => s.position)]);
            if (planBounds && (userMovedMapAt.get() ?? -Infinity) < startedAt) dispatch(MapActions.setBound(planBounds));
            planReady.finished(result.plan.stations, readyText(result.plan.stations.length));
            // Thesis experiment, dev only: off unless VITE_ENABLE_SENSITIVITY=true
            if (import.meta.env.VITE_ENABLE_SENSITIVITY === 'true') {
                logSensitivityAnalysis(result).catch(err => console.error('Sensitivity analysis failed:', err));
            }
        });
    };
    /** Step 3: stop the running plan */
    const handleCancelPlan = () => planRun.cancel();

    const handleExportComparison = () => {
        if (!lastRun) return;
        const data = buildComparisonExport(lastRun.result, lastRun.method, { withInputs: true });
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = comparisonExportFileName(data);
        link.click();
        URL.revokeObjectURL(url);
    };

    const [saving, setSaving] = useState(false);
    const [idPrefix, setIdPrefix] = useState('station');
    const [namePrefix, setNamePrefix] = useState('station');
    const [saveRoute, setSaveRoute] = useState(true);
    // Route id and name: null = the suggested defaults (the first free route_NNN), until the user types
    const [routeIdInput, setRouteIdInput] = useState<string | null>(null);
    const [routeNameInput, setRouteNameInput] = useState<string | null>(null);
    const existingRouteIds = useMemo(() => routes.map(r => r.id.value), [routes]);
    const routeDefaults = useMemo(() => planRouteDefaults(existingRouteIds), [existingRouteIds]);
    const routeId = routeIdInput ?? routeDefaults.id;
    const routeName = routeNameInput ?? routeDefaults.name;
    const routeIdTaken = existingRouteIds.includes(routeId);

    const [saveError, setSaveError] = useState<string | null>(null);
    /** What the last successful save stored, shown briefly; null once there's new work */
    const [savedNotice, setSavedNotice] = useState<SavedNotice | null>(null);
    const dismissSavedNotice = useCallback(() => setSavedNotice(null), []);
    useEffect(() => {
        if (plannedStations.length > 0 || !isOpen || !areaLoaded) setSavedNotice(null);
    }, [plannedStations, isOpen, areaLoaded]);
    /**
     * A save of this plan that failed part-way: the stop labels it used and how
     * many stops it saved. Saving again continues from there with the same ids,
     * so no stop is saved twice. A new or cleared plan starts over.
     */
    const [partialSave, setPartialSave] = useState<{ stations: PlannedStation[], labels: PlanStopLabel[], saved: number } | null>(null);
    useEffect(() => {
        setSaveError(null);
    }, [plannedStations]);
    // A highlighted station goes with its plan (and with the panel)
    useEffect(() => () => stationHighlight.set(null), [plannedStations]);

    /** The id and name each planned stop gets on save (a resumed save keeps the ones it used) */
    const resumable = partialSave?.stations === plannedStations ? partialSave : null;
    const existingStopIds = useMemo(() => stops.map(s => s.id.value), [stops]);
    const stopLabels = useMemo(
        () => resumable?.labels ?? planStopLabels(idPrefix, namePrefix, plannedStations.length, existingStopIds),
        [resumable, idPrefix, namePrefix, plannedStations.length, existingStopIds],
    );
    // The planned stations' map labels show these names, live as the naming fields change
    useEffect(() => {
        plannedStationNames.set(stopLabels.map(label => label.name));
    }, [stopLabels]);
    useEffect(() => () => plannedStationNames.set(null), []);

    /** Replacing a route: the trips that keep its old stops (said before saving, offered an update after) */
    const replacedRoute = saveRoute && routeIdTaken ? routes.find(r => r.id.value === routeId) : undefined;
    const replaceImpact = replacedRoute
        ? stopChangeImpact(
            replacedRoute,
            withoutDirectionStops({ stopIds: stopLabels.map(label => label.id), variants: replacedRoute.variants }),
            trips.filter(t => t.routeId === routeId),
        )
        : null;
    const replaceNote = replaceImpact && replaceImpact.affected.length > 0 ? keepOldStopsNote(replaceImpact.affected.length) : null;

    /** Step 4 boundary: save the planned stops (and the route) */
    const handleSaveAllStops = async () => {
        setSaving(true);
        setSaveError(null);
        const alreadySaved = resumable?.saved ?? 0;
        let savedNow = 0;
        // A replaced route keeps its colour; a new one gets the first colour no other route uses
        const replaced = routes.find(r => r.id.value === routeId);
        const color = replaced?.color ?? newRouteColor(routes.map(r => r.color));
        const route = saveRoute ? { id: routeId, name: routeName, color } : null;
        const withRoute = planHasRoute({ stations: plannedStations, routePath: stationPlanRoutePath, route });

        try {
            // Saving under an existing route id replaces that route: ask first, before anything is saved
            const replaceRoute = withRoute && await idInUse(routeId, existingRouteIds, routesApi.getById);
            if (replaceRoute
                && !window.confirm(`A route with ID "${routeId}" already exists in this project. Saving will replace it.${replaceNote ? ` ${replaceNote}` : ''} Continue?`)) {
                return;
            }

            // Stops first (each added to Redux as it is saved), then the route linking them
            const saved = await savePlan(
                {
                    stations: plannedStations,
                    routePath: stationPlanRoutePath,
                    stopLabels,
                    route,
                    replaceRoute,
                    alreadySaved,
                },
                { createStop: stopsApi.create, createRoute: routesApi.create, updateRoute: routesApi.update },
                stop => {
                    dispatch(StopActions.addStop(stop));
                    savedNow++;
                },
            );

            if (saved.route) {
                const route: Route = {
                    id: { value: saved.route.route_id, error: false },
                    name: { value: saved.route.route_short_name, error: false },
                    routeType: saved.route.route_type,
                    color,
                    stopIds: saved.route.route_stop_ids ?? [],
                    path: saved.route.route_path ?? [],
                    // The server keeps an imported route's direction lines, not their stop lists
                    ...(replaced?.variants ? { variants: withoutDirectionStops(replaced).variants } : {}),
                    // and its optional fields (the plan doesn't send them)
                    ...(replaced?.fields ? { fields: replaced.fields } : {}),
                    edit: false,
                    isNew: false,
                };
                // A replaced route takes the old one's place in the list
                const replacedIndex = routes.findIndex(r => r.id.value === route.id.value);
                if (replacedIndex >= 0) dispatch(RouteActions.updateRoute({ index: replacedIndex, route }));
                else dispatch(RouteActions.addRoute(route));
                if (replaceRoute && replaced) {
                    // The server marked the trips the new stops affect: reload them, and offer the update
                    dispatch(gtfsApi.util.invalidateTags(['Trips']));
                    const impact = stopChangeImpact(replaced, route, trips.filter(t => t.routeId === route.id.value));
                    if (impact.affected.length > 0) {
                        dispatch(offerTripsUpdate({
                            routeId: route.id.value,
                            tripIds: impact.updatable.map(t => t.id.value),
                            ownStops: impact.affected.length - impact.updatable.length - impact.otherDirection.length,
                            otherDirection: impact.otherDirection.length,
                        }));
                    }
                }
            }

            // The next plan gets fresh defaults
            setRouteIdInput(null);
            setRouteNameInput(null);
            setPartialSave(null);
            // Back to the route step: the area and its POIs stay, A/B and the results go
            dispatch(planSaved());
            setSavedNotice({ kind: saved.route ? 'stops-and-route' : 'stops', stations: plannedStations.length });
        } catch (err) {
            console.error('Failed to save stations:', err);
            // Keep the plan (it is only cleared on success) and remember what was saved
            const total = plannedStations.length;
            const savedStops = alreadySaved + savedNow;
            setPartialSave(savedStops > 0 ? { stations: plannedStations, labels: stopLabels, saved: savedStops } : null);
            const reason = errorReason(err);
            setSaveError(
                savedStops === total && withRoute
                    ? `All ${total} stops were saved, but the route couldn't be saved: ${reason}. The plan is kept — save again to retry the route.`
                    : savedStops > 0
                        ? `Saved ${savedStops} of ${total} stops, then saving failed: ${reason}. The plan is kept — save again to continue where it stopped.`
                        : `Couldn't save the plan: ${reason}. The plan is kept — try saving again.`,
            );
        } finally {
            setSaving(false);
        }
    };

    /** Step 4 boundary: drop the plan and the route (the area and its POIs stay) */
    const handleClearPlan = () => {
        dispatch(clearStationPlan());
    };


    const canCalculate = planRequest !== null && !planRun.running && !saving;
    const steps = plannerStepStatuses({ areaReady, routeReady, planned: hasPlan });

    // The summary, a line each: "N stations ready" (the heading), the share of the planning
    // places within walking reach, the method stored with the result
    const coveredTotal = coverageReport.reduce((sum, c) => sum + c.covered, 0);
    const placesTotal = coverageReport.reduce((sum, c) => sum + c.total, 0);
    const coverageLine = placesTotal > 0 ? `${Math.round((coveredTotal / placesTotal) * 100)}% of places within ${UI_PULL_RADIUS} m` : null;

    return (
        <RightPanel
            isOpen={isOpen}
            titleId="planner-panel-title"
            title="plan stations"
            label="Station planner"
            onClose={handleClose}
            closeLabel="Close station planner"
            fullHeight
            footer={planReady.showViewResults ? (
                // The plan finished while the user was scrolling or typing: no jump, an offer instead
                <div className="border-t border-line p-3">
                    <button type="button" onClick={planReady.viewResults} className={`${SECONDARY_ACTION} w-full justify-center`}>
                        view results
                    </button>
                </div>
            ) : undefined}
        >
            <div {...planReady.bodyProps}>
            {/* Stays mounted, so "N stations ready" is announced when a plan finishes */}
            <p role="status" className="sr-only">{planReady.announcement}</p>
            <PlannerSavedNotice notice={savedNotice} onDismiss={dismissSavedNotice} />
            <RouteTripsUpdate className="px-4 pt-3" contained />
            <PlannerStepper statuses={steps} />

            <PlannerStep id="area" title="area & POIs">
                <PlannerAreaPoisStep
                    step={areaStep}
                    pointCount={areaVertices.length}
                    loaded={areaLoaded}
                    status={areaScan.status}
                    failure={areaScan.failure}
                    counts={areaCounts}
                    selected={areaCategories}
                    priority={priorityCategoryIds}
                    dark={dark}
                    onDraw={handleDrawArea}
                    onScan={handleScanArea}
                    onClearCorners={handleClearCorners}
                    onRedraw={handleRedrawArea}
                    onCancel={areaScan.cancel}
                    onRetry={areaScan.retry}
                    onSelectedChange={handleCategoriesChange}
                    onTogglePriority={handleTogglePriority}
                />
            </PlannerStep>

            {(areaReady || routeAccepted || pointA || pointB) && (
                <PlannerStep id="route" title="route">
                    <PlannerRouteStep
                        pointA={pointA}
                        pointB={pointB}
                        mode={mode}
                        onPickA={handlePickA}
                        onPickB={handlePickB}
                        routeLocked={importedRoute !== null}
                    >
                        {!importedRoute && (
                            <RouteReviewPanel
                                review={routeReview}
                                ready={!!(pointA && pointB)}
                                options={routeOptions}
                                selected={selectedRouteOption}
                                viaCount={viaPoints.length}
                                adjusted={adjustedRoute}
                                loading={routeLoading}
                                error={routeError}
                                onSelect={i => handleRouteChange(() => dispatch(selectRouteOption(i)))}
                                onAccept={handleAcceptRoute}
                                onAdjust={() => handleRouteChange(() => dispatch(startAdjustRoute()))}
                                onResetAdjust={() => handleRouteChange(() => { setRouteError(null); dispatch(resetAdjustRoute()); })}
                                onEdit={() => handleRouteChange(() => dispatch(editRoute()))}
                                onRetry={() => setRouteRequest(n => n + 1)}
                            />
                        )}
                    </PlannerRouteStep>

                    {leavesArea && (
                        <p className="mt-2 text-xs text-ink-muted">places outside the drawn area aren't counted</p>
                    )}

                    {routeReady && planPOIs && (
                        <p aria-live="polite" className="mt-2 text-xs text-ink-muted">
                            {planPOIs.length} place{planPOIs.length !== 1 ? 's' : ''} within {SCAN_CORRIDOR_METERS} m of the route count
                        </p>
                    )}
                </PlannerStep>
            )}

            {(routeReady || hasPlan) && (
                <PlannerStep id="settings" title="settings">
                    <PlannerSettingsStep
                        customStationCount={customStationCount}
                        candidateMethod={candidateMethod}
                        onStationCountChange={setCustomStationCount}
                        onMethodChange={setCandidateMethod}
                    />
                    <div {...planReady.planControlsProps}>
                    <button
                        type="button"
                        onClick={handlePlan}
                        disabled={!canCalculate}
                        className={`mt-2 h-9 w-full rounded-md text-sm font-medium transition-colors ${FOCUS_RING} ${canCalculate
                            ? 'bg-primary text-white hover:bg-primary-hover'
                            : 'cursor-not-allowed bg-panel-hover text-ink-muted'}`}
                    >
                        {planRun.running
                            ? (importedRoute !== null ? 'planning along GTFS route...' : 'planning...')
                            : `plan (${planPOIs?.length ?? 0} POI${planPOIs?.length !== 1 ? 's' : ''})`}
                    </button>
                    {planRun.running && (
                        <PlanProgressRow
                            progress={planRun.running.progress}
                            startedAt={planRun.running.startedAt}
                            onCancel={handleCancelPlan}
                        />
                    )}
                    </div>
                    <Notice className="mt-2">{planRun.error}</Notice>
                </PlannerStep>
            )}

            {hasPlan && (
                <PlannerStep id="results" title="results">
                    {/* While a new plan runs, the results it will replace are dimmed */}
                    <div className={`transition-opacity ${dimReplaced ? 'opacity-40' : ''}`}>
                        {/* The heading a finished plan scrolls to (and focuses, from "plan" or "cancel");
                            the announcement is the status above, so this isn't a live region */}
                        <h5 ref={planReady.headingRef} tabIndex={-1} className={`scroll-mt-3 rounded text-lg font-semibold text-ink ${FOCUS_RING}`}>
                            {readyText(plannedStations.length)}
                        </h5>
                        {coverageLine && <p className="text-sm text-ink">{coverageLine}</p>}
                        {shownMethod && <p className="text-xs text-ink-muted">method: {methodLabel(shownMethod)}</p>}
                        {/* Stop ID and name prefix */}
                        <div className="mt-3 space-y-2">
                            <p className="text-xs font-semibold text-ink-muted">stop naming</p>
                            <div className="flex items-center gap-2">
                                <label htmlFor="planner-id-prefix" className="w-16 shrink-0">ID prefix</label>
                                <input id="planner-id-prefix" type="text" value={idPrefix} onChange={e => setIdPrefix(e.target.value)} className={namingField()} placeholder="station" />
                                <span className="whitespace-nowrap text-xs text-ink-muted">e.g. {idPrefix}_001</span>
                            </div>
                            <div className="flex items-center gap-2">
                                <label htmlFor="planner-name-prefix" className="w-16 shrink-0">name</label>
                                <input id="planner-name-prefix" type="text" value={namePrefix} onChange={e => setNamePrefix(e.target.value)} className={namingField()} placeholder="Station" />
                                <span className="whitespace-nowrap text-xs text-ink-muted">e.g. {namePrefix} 1</span>
                            </div>
                        </div>

                        {/* Save the route too: checkbox and label on one row; then its ID and name */}
                        <div className="mt-3 space-y-2">
                            <label className="flex w-fit cursor-pointer items-center gap-2 whitespace-nowrap text-sm text-ink">
                                <input
                                    type="checkbox"
                                    checked={saveRoute}
                                    onChange={e => setSaveRoute(e.target.checked)}
                                    className="size-4 shrink-0 accent-primary"
                                />
                                also save route
                            </label>
                            {saveRoute && (
                                <>
                                    <div className="flex items-center gap-2">
                                        <label htmlFor="planner-route-id" className="w-16 shrink-0">route ID</label>
                                        <input
                                            id="planner-route-id"
                                            type="text"
                                            value={routeId}
                                            onChange={e => setRouteIdInput(e.target.value)}
                                            aria-describedby={routeIdTaken ? 'planner-route-id-taken' : undefined}
                                            className={namingField(routeIdTaken)}
                                            placeholder={routeDefaults.id}
                                        />
                                    </div>
                                    {routeIdTaken && (
                                        <p id="planner-route-id-taken" className="text-xs text-ink">
                                            A route with this ID already exists — saving will replace it.
                                            {replaceNote && ` ${replaceNote}`}
                                        </p>
                                    )}
                                    <div className="flex items-center gap-2">
                                        <label htmlFor="planner-route-name" className="w-16 shrink-0">route name</label>
                                        <input
                                            id="planner-route-name"
                                            type="text"
                                            value={routeName}
                                            onChange={e => setRouteNameInput(e.target.value)}
                                            className={namingField()}
                                            placeholder={routeDefaults.name}
                                        />
                                    </div>
                                </>
                            )}
                        </div>

                        {/* Save and clear, after what decides what is saved; then the stations */}
                        <div className="mt-3 flex gap-2">
                            <button
                                type="button"
                                onClick={handleSaveAllStops}
                                // While a new plan runs, the shown one is about to be replaced
                                disabled={saving || planRun.running !== null}
                                className={`h-9 flex-1 rounded-md bg-primary text-sm font-medium text-white transition-colors hover:bg-primary-hover disabled:cursor-wait disabled:bg-primary-hover ${FOCUS_RING}`}
                            >
                                {saving ? 'saving...' : saveRoute ? 'save stops & route' : 'save as stops'}
                            </button>
                            <button
                                type="button"
                                onClick={handleClearPlan}
                                className={`h-9 rounded-md border border-line px-4 text-sm font-medium text-ink transition-colors hover:bg-glass-hover hover:text-ink ${FOCUS_RING}`}
                            >
                                clear
                            </button>
                        </div>
                        <Notice className="mt-2">{saveError}</Notice>

                        {/* Each station under the id and name it gets on save; hover or focus rings it on the map */}
                        <ul aria-label="planned stations" className="mt-2 space-y-1" onMouseLeave={() => stationHighlight.set(null)}>
                            {plannedStations.map((station, i) => {
                                const label = stopLabels[i];
                                return (
                                    <li key={station.index}>
                                        <button
                                            type="button"
                                            onClick={() => handleFlyTo(station.position.lng, station.position.lat)}
                                            onMouseEnter={() => stationHighlight.set(station.index)}
                                            onFocus={() => stationHighlight.set(station.index)}
                                            onBlur={() => stationHighlight.set(null)}
                                            aria-label={`zoom to station ${station.index}${label ? `, ${label.id} ${label.name}` : ''}`}
                                            className={`flex w-full items-center gap-2 rounded border border-line p-2 text-left transition-colors hover:border-primary ${station.index === highlightedStation ? 'bg-primary-soft' : ''} ${FOCUS_RING}`}
                                        >
                                            {/* The station's marker as on the map: its method's colour and shape */}
                                            <StopShapeIcon kind={shownMethod === 'grid-sa' ? 'grid' : 'gravity'} size={20}>
                                                {station.index}
                                            </StopShapeIcon>
                                            <span className="min-w-0">
                                                <span className="block truncate text-sm text-ink">
                                                    {label ? `${label.name} (${label.id})` : `station ${station.index}`}
                                                </span>
                                                <span className="block text-xs text-ink-muted">
                                                    {station.position.lat.toFixed(6)}, {station.position.lng.toFixed(6)}
                                                </span>
                                            </span>
                                        </button>
                                    </li>
                                );
                            })}
                        </ul>

                        <PlannerWhySection
                            stations={plannedStations}
                            run={lastRun}
                            coverage={coverageReport}
                            radius={UI_PULL_RADIUS}
                            onExport={handleExportComparison}
                        />

                    </div>
                </PlannerStep>
            )}

            </div>

            <ConfirmDialog
                isOpen={pendingDiscard !== null}
                title="discard the current plan?"
                confirmLabel="discard"
                cancelLabel="keep plan"
                tone="danger"
                onConfirm={() => { const pending = pendingDiscard; setPendingDiscard(null); pending?.change(); }}
                onCancel={() => setPendingDiscard(null)}
            >
                <p>{pendingDiscard?.message}</p>
            </ConfirmDialog>
        </RightPanel>
    );
}
