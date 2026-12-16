import { useSelector, useDispatch } from 'react-redux';
import RightPanel from './RightPanel';
import type { RootState } from '../../store';
import {
    startArea, finishArea, clearAreaDrawing, planSaved, setAreaPOIs, setAreaCategories, discardPlan, closePlanner,
    setStationCount, setPlannedStations, clearStationPlan, setMode, setStationPlanRoutePath, setCoverageReport,
    setPriorityCategoryIds, setRouteOptions, selectRouteOption, startAdjustRoute, setAdjustedRoutePath, resetAdjustRoute,
    acceptRoute, editRoute,
} from '../../store/slices/appSlice';
import { MapActions, StopActions, RouteActions } from '../../store/actions';
import { useState, useEffect, useMemo, useCallback } from 'react';
import { DARK_MAP_STYLE, poi_categories } from '../../data';
import { findOptimalStationCountGridSa } from '../../services/stationPlanner';
import { haversine } from '../../factory';
import type { CandidateMethod, PlannedStation, PlanRoute, POI, RouteOption } from '../../types';
import { poisInCategories, scanPOIs } from '../../services/scanArea';
import type { ScanSource } from '../../services/scanArea';
import { corridorLeavesArea, corridorPOIs } from '../../services/corridorCoverage';
import type { ScannedArea } from '../../services/corridorCoverage';
import { usePoiScan } from '../../hooks/usePoiScan';
import { useCorridorPath } from '../../hooks/useCorridorPath';
import { plannerStepStatuses } from '../../services/plannerSteps';
import {
    UI_PULL_RADIUS,
    buildComparisonExport,
    comparisonExportFileName,
    importedPlanRoute,
    runStationPlan,
} from '../../services/stationPlanRunner';
import type { PlanRunResult } from '../../services/stationPlanRunner';
import { errorReason, stopsApi, routesApi } from '../../services/api';
import { PLAN_ROUTE_COLOR, planHasRoute, planRouteDefaults, planStopLabels, savePlan } from '../../services/planSave';
import type { PlanStopLabel } from '../../services/planSave';
import ErrorMessage from '../molecules/ErrorMessage';
import ConfirmDialog from '../molecules/ConfirmDialog';
import { idInUse } from '../../services/uniqueIds';
import type { Route } from '../../types';
import PlannerStepper from '../molecules/PlannerStepper';
import PlannerStep from '../molecules/PlannerStep';
import PlannerSavedNotice from '../molecules/PlannerSavedNotice';
import { stationHighlight } from '../../services/stopHighlight';
import { plannedStationNames } from '../../services/mapLabels';
import type { SavedNotice } from '../../services/plannerSavedNotice';
import PlannerRouteStep from '../molecules/PlannerRouteStep';
import PlannerAreaPoisStep from '../molecules/PlannerAreaPoisStep';
import PlannerSettingsStep from '../molecules/PlannerSettingsStep';
import PlannerWhySection from '../molecules/PlannerWhySection';
import { areaCategoryCounts } from '../../services/areaDisplay';
import { SCAN_CORRIDOR_METERS } from '../../services/scanArea';
import { DEFAULT_CANDIDATE_METHOD } from '../../constants/plannerMethod';
import { routeThrough, suggestRoutes } from '../../services/routeSuggestion';
import RouteReviewPanel from '../molecules/RouteReviewPanel';

/** The result of the last "plan" click, with the inputs needed to export it */
type LastRun = {
    result: PlanRunResult,
    method: CandidateMethod,
};

/** A change that drops later work, waiting for "Discard the current plan?" */
type PendingDiscard = { change: () => void, message: string };

const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-accent-edge';
const fieldClass = 'min-w-0 flex-1 rounded border border-glass-rule bg-field px-2 py-1.5 text-xs text-field-ink placeholder:text-placeholder focus:border-primary focus:outline-none';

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
    const importedRoute = useSelector((state: RootState) => state.appState.importedRoute);
    const areaStep = useSelector((state: RootState) => state.appState.areaStep);
    const areaVertices = useSelector((state: RootState) => state.appState.areaVertices);
    const areaPOIs = useSelector((state: RootState) => state.appState.areaPOIs);
    const areaLoaded = useSelector((state: RootState) => state.appState.areaLoaded);
    const areaCategories = useSelector((state: RootState) => state.appState.areaCategories);
    const dark = useSelector((state: RootState) => state.mapState.mapStyle === DARK_MAP_STYLE);
    const priorityCategoryIds = useSelector((state: RootState) => state.appState.priorityCategoryIds);
    const routeOptions = useSelector((state: RootState) => state.appState.routeOptions);
    const selectedRouteOption = useSelector((state: RootState) => state.appState.selectedRouteOption);
    const viaPoints = useSelector((state: RootState) => state.appState.viaPoints);
    const routeReview = useSelector((state: RootState) => state.appState.routeReview);
    const corridorPath = useCorridorPath();

    const [calculating, setCalculating] = useState(false);
    const [customStationCount, setCustomStationCount] = useState<number | null>(null);
    const [candidateMethod, setCandidateMethod] = useState<CandidateMethod>(DEFAULT_CANDIDATE_METHOD);
    const [planError, setPlanError] = useState<string | null>(null);
    const [lastRun, setLastRun] = useState<LastRun | null>(null);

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

    /** Per-category share of POIs within the walking radius of any planned station */
    const coverageFor = (pois: POI[], stations: PlannedStation[], allCategories: string[], priorityCategories: string[]) =>
        allCategories.map(category => {
            const catPOIs = pois.filter(p => p.categoryLabel === category);
            const covered = catPOIs.filter(poi =>
                stations.some(s => {
                    const poiPoint = { lat: poi.coordinates[1], lng: poi.coordinates[0] };
                    return haversine(s.position, poiPoint) <= UI_PULL_RADIUS;
                })
            );
            return {
                category,
                total: catPOIs.length,
                covered: covered.length,
                coverageRate: catPOIs.length > 0 ? Math.round((covered.length / catPOIs.length) * 100) : 0,
                isPriority: priorityCategories.includes(category),
            };
        }).filter(c => c.total > 0);

    /** Step 3 → 4 boundary: "plan" with the planning POIs (the chosen categories within 700 m of the route) */
    const handlePlan = async () => {
        const selectedPOIs = planPOIs;
        if (!pointA || !pointB || !selectedPOIs || selectedPOIs.length === 0) return;
        setCalculating(true);
        setPlanError(null);

        // Derive category arrays
        const allCategories = Array.from(new Set(selectedPOIs.map(p => p.categoryLabel)));
        if (allCategories.length === 0) {
            console.warn('No POIs found in area');
            setCalculating(false);
            return;
        }
        const validPriorityCategories = priorityCategoryIds.filter(c => allCategories.includes(c));
        const priorityCategories = validPriorityCategories.length > 0
            ? validPriorityCategories
            : allCategories; // fallback: treat all as equal

        // One seed for the count search and the placement, reported so the run can be replayed
        const seed = crypto.getRandomValues(new Uint32Array(1))[0];

        try {
            // Always an explicit route: the accepted A→B route (or an imported GTFS shape)
            const route: PlanRoute = importedRoute
                ? importedPlanRoute(importedRoute)
                : { path: stationPlanRoutePath, source: viaPoints.length > 0 ? 'adjusted' : 'suggested', viaPoints, imported: null };
            const result = await runStationPlan({
                route, pois: selectedPOIs,
                method: candidateMethod, priorityCategories, allCategories,
                seed, customStationCount,
            });
            dispatch(setStationPlanRoutePath(result.route.path));
            dispatch(setStationCount(result.stationCount));
            console.log('[StationPlanner] diagnostics', result.plan.diagnostics, 'elbow scores', result.count?.scores);
            dispatch(setPlannedStations(result.plan.stations));
            setLastRun({ result, method: candidateMethod });
            dispatch(setCoverageReport(coverageFor(selectedPOIs, result.plan.stations, allCategories, priorityCategories)));

            // ── Sensitivity Analysis (thesis experiment, dev only) ──
            // Off unless VITE_ENABLE_SENSITIVITY=true. The candidate grid doesn't depend
            // on the radius, so after the first combination every OSRM matrix comes from
            // the in-memory cache (walkingDistanceMatrix.ts) — no new requests.
            if (import.meta.env.VITE_ENABLE_SENSITIVITY !== 'true') return;
            const path = result.route.path;
            const sensitivityResults = [];
            for (const radius of [400, 500, 600]) {
                for (const target of [0.85, 0.90, 0.95]) {
                    // The count search's own best selection for its optimalP (as the plan button uses)
                    const sResult = await findOptimalStationCountGridSa({
                        pointA, pointB, pois: selectedPOIs, routePath: path,
                        pullRadius: radius,
                        maxStations: 50,
                        coverageTarget: target,
                    });
                    const sCount = sResult.optimalP;
                    const sStations = sResult.placement.stations;

                    // Per-category coverage for this combination
                    const sCoverage = poi_categories.map(cat => {
                        const catPOIs = selectedPOIs.filter(p => p.categoryLabel === cat.id);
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
            // ── End Sensitivity Analysis ──
        } catch (err) {
            console.error('Failed to calculate stations:', err);
            setPlanError(err instanceof Error ? err.message : 'Station planning failed');
        } finally {
            setCalculating(false);
        }
    };

    const handleExportComparison = () => {
        if (!lastRun) return;
        const data = buildComparisonExport(lastRun.result, lastRun.method);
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

    /** Step 4 boundary: save the planned stops (and the route) */
    const handleSaveAllStops = async () => {
        setSaving(true);
        setSaveError(null);
        const alreadySaved = resumable?.saved ?? 0;
        let savedNow = 0;
        const route = saveRoute ? { id: routeId, name: routeName } : null;
        const withRoute = planHasRoute({ stations: plannedStations, routePath: stationPlanRoutePath, route });

        try {
            // Saving under an existing route id replaces that route: ask first, before anything is saved
            if (withRoute
                && await idInUse(routeId, existingRouteIds, routesApi.getById)
                && !window.confirm(`A route with ID "${routeId}" already exists in this project. Saving will replace it. Continue?`)) {
                return;
            }

            // Stops first (each added to Redux as it is saved), then the route linking them
            const saved = await savePlan(
                {
                    stations: plannedStations,
                    routePath: stationPlanRoutePath,
                    stopLabels,
                    route,
                    alreadySaved,
                },
                { createStop: stopsApi.create, createRoute: routesApi.create },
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
                    color: PLAN_ROUTE_COLOR,
                    stopIds: saved.route.route_stop_ids ?? [],
                    path: saved.route.route_path ?? [],
                    edit: false,
                    isNew: false,
                };
                // A replaced route takes the old one's place in the list
                const replacedIndex = routes.findIndex(r => r.id.value === route.id.value);
                if (replacedIndex >= 0) dispatch(RouteActions.updateRoute({ index: replacedIndex, route }));
                else dispatch(RouteActions.addRoute(route));
            }

            // The next plan gets fresh defaults
            setRouteIdInput(null);
            setRouteNameInput(null);
            setPartialSave(null);
            // Back to the route step: the area and its POIs stay, A/B and the results go
            dispatch(planSaved());
            setSavedNotice({ kind: saved.route ? 'stops-and-route' : 'stops' });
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


    const canCalculate = !!(pointA && pointB && routeReady && planPOIs && planPOIs.length > 0 && !calculating);
    const steps = plannerStepStatuses({ areaReady, routeReady, planned: hasPlan });

    // One summary line: stations, and the share of the planning places within walking reach
    const coveredTotal = coverageReport.reduce((sum, c) => sum + c.covered, 0);
    const placesTotal = coverageReport.reduce((sum, c) => sum + c.total, 0);
    const summary = `${plannedStations.length} station${plannedStations.length !== 1 ? 's' : ''}`
        + (placesTotal > 0 ? ` · ${Math.round((coveredTotal / placesTotal) * 100)}% of places within ${UI_PULL_RADIUS} m` : '');

    return (
        <RightPanel
            isOpen={isOpen}
            titleId="planner-panel-title"
            title="plan stations"
            label="Station planner"
            onClose={handleClose}
            closeLabel="Close station planner"
            fullHeight
        >
            <PlannerSavedNotice notice={savedNotice} onDismiss={dismissSavedNotice} />
            <PlannerStepper statuses={steps} />

            <PlannerStep id="area" title="area & POIs">
                <PlannerAreaPoisStep
                    step={areaStep}
                    pointCount={areaVertices.length}
                    loaded={areaLoaded}
                    status={areaScan.status}
                    failure={areaScan.failure}
                    startedAt={areaScan.startedAt}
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
                    <button
                        type="button"
                        onClick={handlePlan}
                        disabled={!canCalculate}
                        className={`mt-2 h-9 w-full rounded-md text-sm font-medium transition-colors ${focusRing} ${canCalculate
                            ? 'bg-primary text-white hover:bg-primary-hover'
                            : 'cursor-not-allowed bg-panel-hover text-ink-muted'}`}
                    >
                        {calculating
                            ? (importedRoute !== null ? 'optimizing along GTFS route...' : 'optimizing...')
                            : `plan (${planPOIs?.length ?? 0} POI${planPOIs?.length !== 1 ? 's' : ''})`}
                    </button>
                    {planError && (
                        <div role="alert" className="mt-2 rounded border border-red-500/30 bg-red-500/10 p-3 text-sm text-danger-ink">
                            {planError}
                        </div>
                    )}
                </PlannerStep>
            )}

            {hasPlan && (
                <PlannerStep id="results" title="results">
                    <p aria-live="polite" className="text-sm font-medium text-ink">{summary}</p>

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
                                        className={`flex w-full items-center gap-2 rounded border border-glass-rule p-2 text-left transition-colors hover:border-primary hover:bg-glass-hover ${focusRing}`}
                                    >
                                        <span aria-hidden="true" className="flex size-5 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-white">
                                            {station.index}
                                        </span>
                                        <span className="min-w-0">
                                            <span className="block truncate text-sm text-ink">
                                                {label ? `${label.id} · ${label.name}` : `station ${station.index}`}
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

                    {/* Stop ID and name prefix */}
                    <div className="mt-3 space-y-2">
                        <p className="text-xs font-semibold text-ink-muted">stop naming</p>
                        <div className="flex items-center gap-2">
                            <label htmlFor="planner-id-prefix" className="w-16 shrink-0">ID prefix</label>
                            <input id="planner-id-prefix" type="text" value={idPrefix} onChange={e => setIdPrefix(e.target.value)} className={fieldClass} placeholder="station" />
                            <span className="whitespace-nowrap text-xs text-ink-muted">→ {idPrefix}_001</span>
                        </div>
                        <div className="flex items-center gap-2">
                            <label htmlFor="planner-name-prefix" className="w-16 shrink-0">name</label>
                            <input id="planner-name-prefix" type="text" value={namePrefix} onChange={e => setNamePrefix(e.target.value)} className={fieldClass} placeholder="Station" />
                            <span className="whitespace-nowrap text-xs text-ink-muted">→ {namePrefix} 1</span>
                        </div>
                    </div>

                    {/* Save the route too: checkbox and label on one row; then its ID and name */}
                    <div className="mt-3 space-y-2">
                        <label className="flex w-fit cursor-pointer items-center gap-2 whitespace-nowrap text-sm text-ink-soft">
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
                                        className={`${fieldClass} ${routeIdTaken ? 'border-plan-accent' : ''}`}
                                        placeholder={routeDefaults.id}
                                    />
                                </div>
                                {routeIdTaken && (
                                    <p id="planner-route-id-taken" className="text-xs text-ink-soft">
                                        A route with this ID already exists — saving will replace it.
                                    </p>
                                )}
                                <div className="flex items-center gap-2">
                                    <label htmlFor="planner-route-name" className="w-16 shrink-0">route name</label>
                                    <input
                                        id="planner-route-name"
                                        type="text"
                                        value={routeName}
                                        onChange={e => setRouteNameInput(e.target.value)}
                                        className={fieldClass}
                                        placeholder={routeDefaults.name}
                                    />
                                </div>
                            </>
                        )}
                    </div>

                    <div className="mt-3 flex gap-2">
                        <button
                            type="button"
                            onClick={handleSaveAllStops}
                            disabled={saving}
                            className={`h-9 flex-1 rounded-md bg-primary text-sm font-medium text-white transition-colors hover:bg-primary-hover disabled:cursor-wait disabled:bg-primary-hover ${focusRing}`}
                        >
                            {saving ? 'saving...' : saveRoute ? 'save stops & route' : 'save as stops'}
                        </button>
                        <button
                            type="button"
                            onClick={handleClearPlan}
                            className={`h-9 rounded-md border border-glass-rule px-4 text-sm font-medium text-ink-soft transition-colors hover:bg-glass-hover hover:text-ink ${focusRing}`}
                        >
                            clear
                        </button>
                    </div>
                    <ErrorMessage message={saveError} className="mt-2" />
                </PlannerStep>
            )}

            <ConfirmDialog
                isOpen={pendingDiscard !== null}
                title="Discard the current plan?"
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
