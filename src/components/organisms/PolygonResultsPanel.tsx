import { useSelector, useDispatch } from 'react-redux';
import RightPanel from './RightPanel';
import type { RootState } from '../../store';
import { chooseCustomArea, chooseRouteCorridor, startExplore, finishExplore, clearExplore, skipExplore, setExplorePOIs, setExploreCategories, isExploreFinished, clearPolygon, closePolygon, closePlanner, setStationCount, setPlannedStations, clearStationPlan, setMode, setStationPlanRoutePath, setSelectedPOIs, setCoverageReport, setPriorityCategoryIds, setAllFoundCategories, setRouteOptions, selectRouteOption, startAdjustRoute, setAdjustedRoutePath, resetAdjustRoute, acceptRoute, editRoute } from '../../store/slices/appSlice';
import { MapActions, StopActions, RouteActions } from '../../store/actions';
import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { POI_CATEGORIES } from '../../services/poiSearch';
import { findOptimalStationCountGridSa } from '../../services/stationPlanner';
import { haversine } from '../../factory';
import type { CandidateMethod, PlannedStation, PlanRoute, POI, RouteOption } from '../../types';
import CategoryList from '../molecules/CategoryList';
import { poisInCategories, scanPOIs, scanSourceFor, scanWithExplored } from '../../services/scanArea';
import type { ExploredArea, ScanSource } from '../../services/scanArea';
import { usePoiScan } from '../../hooks/usePoiScan';
import { plannerStepStatuses } from '../../services/plannerSteps';
import {
    UI_PULL_RADIUS,
    buildComparisonExport,
    comparisonExportFileName,
    importedPlanRoute,
    routeStatusLabel,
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
import PlannerRouteStep from '../molecules/PlannerRouteStep';
import PlannerScanStep from '../molecules/PlannerScanStep';
import PlannerExploreStep from '../molecules/PlannerExploreStep';
import { exploreCategoryCounts } from '../../services/exploreDisplay';
import { selectExploreHexagons } from '../../store/selectors/exploreHexagons';
import PlannerSettingsStep from '../molecules/PlannerSettingsStep';
import { DEFAULT_CANDIDATE_METHOD } from '../../constants/plannerMethod';
import { routeThrough, suggestRoutes } from '../../services/routeSuggestion';
import RouteReviewPanel from '../molecules/RouteReviewPanel';
import { useEditorNavigation } from '../../hooks/editorNavigation';

/** The result of the last "plan stations" click, with the inputs needed to export it */
type LastRun = {
    result: PlanRunResult,
    method: CandidateMethod,
};

/** The explore step's fetch: the drawn area's POIs, with the batch fetch rules */
const scanPOIsOf = (source: ScanSource, signal: AbortSignal) => scanPOIs(source, undefined, signal);

/** What the scan step scans: the active area, and the explored area it may reuse */
type ScanInput = { source: ScanSource, explored: ExploredArea | null };
/** The scan step's POIs: from the explored area when the rules allow, else fetched with the batch rules */
const scanAreaPOIs = ({ source, explored }: ScanInput, signal: AbortSignal) =>
    scanWithExplored(source, explored, undefined, signal);

export default function PolygonResultsPanel() {
    const dispatch = useDispatch();
    const isOpen = useSelector((state: RootState) => state.appState.isPolygonPanelOpen);
    const polygonVertices = useSelector((state: RootState) => state.appState.polygonVertices);
    const polygonClosed = useSelector((state: RootState) => state.appState.polygonClosed);
    const pointA = useSelector((state: RootState) => state.appState.stationPlanPointA);
    const pointB = useSelector((state: RootState) => state.appState.stationPlanPointB);
    const plannedStations = useSelector((state: RootState) => state.appState.plannedStations);
    const selectedPOIs = useSelector((state: RootState) => state.appState.selectedPOIs);
    const mode = useSelector((state: RootState) => state.appState.mode);
    const stationPlanRoutePath = useSelector((state: RootState) => state.appState.stationPlanRoutePath);
    const coverageReport = useSelector((state: RootState) => state.appState.coverageReport);
    const stops = useSelector((state: RootState) => state.stopState.data);
    const routes = useSelector((state: RootState) => state.routeState.data);
    const importedRoute = useSelector((state: RootState) => state.appState.importedRoute);
    const scanArea = useSelector((state: RootState) => state.appState.scanArea);
    const scanRoute = useSelector((state: RootState) => state.appState.scanRoute);
    const customAreaFrom = useSelector((state: RootState) => state.appState.customAreaFrom);
    const exploreStep = useSelector((state: RootState) => state.appState.exploreStep);
    const exploreVertices = useSelector((state: RootState) => state.appState.exploreVertices);
    const explorePOIs = useSelector((state: RootState) => state.appState.explorePOIs);
    const exploreLoaded = useSelector((state: RootState) => state.appState.exploreLoaded);
    const exploreCategories = useSelector((state: RootState) => state.appState.exploreCategories);
    const exploreFinished = useSelector((state: RootState) => isExploreFinished(state.appState));

    const [allPOIs, setAllPOIs] = useState<POI[]>([]);
    const [selectedCategories, setSelectedCategories] = useState<Set<string>>(new Set());
    const [calculating, setCalculating] = useState(false);
    const [customStationCount, setCustomStationCount] = useState<number | null>(null);
    const [candidateMethod, setCandidateMethod] = useState<CandidateMethod>(DEFAULT_CANDIDATE_METHOD);
    const [planError, setPlanError] = useState<string | null>(null);
    const [lastRun, setLastRun] = useState<LastRun | null>(null);
    const priorityCategoryIds = useSelector((state: RootState) => state.appState.priorityCategoryIds);
    const routeOptions = useSelector((state: RootState) => state.appState.routeOptions);
    const selectedRouteOption = useSelector((state: RootState) => state.appState.selectedRouteOption);
    const viaPoints = useSelector((state: RootState) => state.appState.viaPoints);
    const routeReview = useSelector((state: RootState) => state.appState.routeReview);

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
    const priorityCategorySet = useMemo(() => new Set(priorityCategoryIds), [priorityCategoryIds]);

    // Count POIs per category
    const categoryCounts = useMemo(() => {
        const counts = new Map<string, number>();
        for (const poi of allPOIs) {
            counts.set(poi.categoryLabel, (counts.get(poi.categoryLabel) || 0) + 1);
        }
        return counts;
    }, [allPOIs]);

    // Update selected POIs in Redux when categories change
    const updateSelectedPOIs = useCallback((pois: POI[], categories: Set<string>) => {
        const filtered = pois.filter(poi => categories.has(poi.categoryLabel));
        dispatch(setSelectedPOIs(filtered));
    }, [dispatch]);

    // ── Step 1, explore (optional): the drawn area's POIs, fetched once it is done ──
    // Display only (hexagon grid and summary); the scan step may take its POIs (scanWithExplored).
    const exploreSource = useMemo<ScanSource | null>(
        () => (exploreStep === 'drawn' && !exploreLoaded ? { kind: 'polygon', ring: exploreVertices } : null),
        [exploreStep, exploreLoaded, exploreVertices],
    );
    const exploreScan = usePoiScan(exploreSource, scanPOIsOf);
    const exploreLegend = useSelector((state: RootState) => selectExploreHexagons(state).classes);
    const exploreCounts = useMemo(() => exploreCategoryCounts(explorePOIs), [explorePOIs]);

    /** Step 1 boundary: the explored area's places arrived (complete; a cut fetch gives none) */
    useEffect(() => {
        if (exploreScan.result) dispatch(setExplorePOIs(exploreScan.result));
    }, [exploreScan.result, dispatch]);

    // ── Step 3, scan area: fetch the POIs of the active area (route corridor or drawn polygon) ──
    // A changed area (a newly accepted route, a switch to or from a custom area, a redrawn
    // explored area) is scanned again; the chosen categories are kept and applied to the new
    // POIs. Nothing is scanned while explore is unfinished. When the area lies inside the
    // explored area, its POIs are taken from there (scanWithExplored) instead of fetched.
    const scanSource = useMemo(
        () => scanSourceFor({ scanArea, scanRoute, polygonClosed, polygonVertices }),
        [scanArea, scanRoute, polygonClosed, polygonVertices],
    );
    const scanInput = useMemo<ScanInput | null>(() => {
        if (!exploreFinished || !scanSource) return null;
        return { source: scanSource, explored: exploreLoaded ? { ring: exploreVertices, pois: explorePOIs } : null };
    }, [exploreFinished, scanSource, exploreLoaded, exploreVertices, explorePOIs]);
    // One scan at a time, with cancel and the 3-minute limit (usePoiScan); a stopped, failed
    // or cut scan gives no POIs
    const scan = usePoiScan(scanInput, scanAreaPOIs);
    const scanStatus = scan.status;
    const selectedCategoriesRef = useRef(selectedCategories);
    useEffect(() => { selectedCategoriesRef.current = selectedCategories; }, [selectedCategories]);

    /** Step 3 boundary: the scan area's POIs arrived (or were dropped for a new scan) */
    useEffect(() => {
        const pois = scan.result?.pois ?? [];
        setAllPOIs(pois);
        dispatch(setSelectedPOIs(poisInCategories(pois, selectedCategoriesRef.current)));
        if (scan.result) dispatch(setAllFoundCategories(Array.from(new Set(pois.map(p => p.categoryLabel)))));
    }, [scan.result, dispatch]);

    /** Step 3: the user stops the running scan */
    const handleCancelScan = scan.cancel;

    // A closed planner starts the next plan with no categories chosen
    useEffect(() => {
        if (!isOpen) setSelectedCategories(new Set());
    }, [isOpen]);

    // A cleared plan (clear button, save, new import) has nothing left to export
    useEffect(() => {
        if (plannedStations.length === 0) setLastRun(null);
    }, [plannedStations]);

    const toggleCategory = (categoryId: string) => {
        setSelectedCategories(prev => {
            const next = new Set(prev);
            if (next.has(categoryId)) {
                next.delete(categoryId);
            } else {
                next.add(categoryId);
            }
            updateSelectedPOIs(allPOIs, next);
            return next;
        });
    };

    const togglePriority = (categoryId: string) => {
        const next = priorityCategoryIds.includes(categoryId)
            ? priorityCategoryIds.filter(id => id !== categoryId)
            : [...priorityCategoryIds, categoryId];
        dispatch(setPriorityCategoryIds(next));
    };

    const selectAllCategories = () => {
        const all = new Set(POI_CATEGORIES.map(c => c.id).filter(id => categoryCounts.has(id)));
        setSelectedCategories(all);
        updateSelectedPOIs(allPOIs, all);
    };

    const deselectAllCategories = () => {
        setSelectedCategories(new Set());
        dispatch(setSelectedPOIs([]));
    };

    const handleFlyTo = (lon: number, lat: number) => {
        dispatch(MapActions.flyToLocation({ lat, lng: lon, zoom: 16 }));
    };

    const handleClose = () => {
        dispatch(closePlanner());
    };

    // ── Changes to an earlier step drop the plan built on it: ask first when there is one ──
    const [pendingDiscard, setPendingDiscard] = useState<(() => void) | null>(null);
    const confirmDiscardPlan = (change: () => void) => {
        if (plannedStations.length > 0) setPendingDiscard(() => change);
        else change();
    };

    /**
     * Step 2 boundary: the route changes (new A or B, editing, adjusting, another suggestion).
     * The corridor is rebuilt and rescanned once the new route is accepted.
     */
    const handleRouteChange = (change: () => void) => confirmDiscardPlan(change);
    /**
     * Step 3 boundary: switch the scan area between the route corridor, the explored
     * area and a newly drawn area
     */
    const handleScanAreaChange = (area: 'corridor' | 'explored' | 'draw') => confirmDiscardPlan(() => {
        dispatch(area === 'corridor' ? chooseRouteCorridor() : chooseCustomArea(area === 'explored' ? 'explore' : 'draw'));
    });

    /** Step 1: start drawing the explored area */
    const handleExploreStart = () => dispatch(startExplore());
    /** Step 1 boundary: the explored area is drawn; its places are fetched next */
    const handleExploreDone = () => dispatch(finishExplore());
    /** Step 1: clear the corners and draw again (also after a failed or cut fetch) */
    const handleExploreClear = () => dispatch(clearExplore());
    /** Step 1 boundary: go straight to setting the route */
    const handleExploreSkip = () => dispatch(skipExplore());
    /**
     * Step 1 boundary: back to explore to draw the area again. The route is kept;
     * the scan-area POIs and any plan are dropped (after asking, when there is a plan).
     */
    const handleExploreRedraw = () => confirmDiscardPlan(() => dispatch(startExplore()));
    /** Step 1: categories shown on the map (display only) */
    const handleExploreCategories = (categories: string[]) => dispatch(setExploreCategories(categories));

    const handlePickA = () => handleRouteChange(() => {
        dispatch(setMode('pickA'));
    });

    const handlePickB = () => handleRouteChange(() => {
        dispatch(setMode('pickB'));
    });

    /** Per-category share of POIs within the walking radius of any planned station */
    const coverageFor = (stations: PlannedStation[], allCategories: string[], priorityCategories: string[]) =>
        allCategories.map(category => {
            const catPOIs = selectedPOIs.filter(p => p.categoryLabel === category);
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

    const handleCalculate = async () => {
        if (!pointA || !pointB || selectedPOIs.length === 0) return;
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
            dispatch(setCoverageReport(coverageFor(result.plan.stations, allCategories, priorityCategories)));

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
                    const sCoverage = POI_CATEGORIES.map(cat => {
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
    /** What the last successful save stored, for the next-step message; null once there's new work */
    const [savedNotice, setSavedNotice] = useState<'stops' | 'stops-and-route' | null>(null);
    const { switchTab } = useEditorNavigation();
    useEffect(() => {
        if (plannedStations.length > 0 || !isOpen || (!polygonClosed && !importedRoute)) setSavedNotice(null);
    }, [plannedStations, isOpen, polygonClosed, importedRoute]);
    /**
     * A save of this plan that failed part-way: the stop labels it used and how
     * many stops it saved. Saving again continues from there with the same ids,
     * so no stop is saved twice. A new or cleared plan starts over.
     */
    const [partialSave, setPartialSave] = useState<{ stations: PlannedStation[], labels: PlanStopLabel[], saved: number } | null>(null);
    useEffect(() => {
        setSaveError(null);
    }, [plannedStations]);

    const handleSaveAllStops = async () => {
        setSaving(true);
        setSaveError(null);
        const resume = partialSave?.stations === plannedStations ? partialSave : null;
        const stopLabels = resume?.labels
            ?? planStopLabels(idPrefix, namePrefix, plannedStations.length, stops.map(s => s.id.value));
        const alreadySaved = resume?.saved ?? 0;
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
            dispatch(clearStationPlan());
            setSavedNotice(saved.route ? 'stops-and-route' : 'stops');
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

    const handleClearPlan = () => {
        dispatch(clearStationPlan());
    };

    // Plan only along an accepted route (or an imported GTFS shape)
    const routeReady = importedRoute !== null || routeReview === 'accepted';
    const canCalculate = !!(pointA && pointB && routeReady && selectedPOIs.length > 0 && !calculating);

    const steps = plannerStepStatuses({
        exploreFinished,
        routeAccepted: routeReady,
        poisScanned: scanStatus === 'done' && allPOIs.length > 0,
        categoriesChosen: selectedPOIs.length > 0,
        planned: plannedStations.length > 0,
    });

    const availableCategories = POI_CATEGORIES.filter(c => categoryCounts.has(c.id));
    const elbow = lastRun?.result.count ?? null;

    return (
        <RightPanel
            isOpen={isOpen}
            titleId="planner-panel-title"
            title="plan stations"
            label="Station planner"
            onClose={handleClose}
            closeLabel="Close station planner"
        >
            <PlannerStepper statuses={steps} />

            <PlannerStep id="explore" title="explore">
                <PlannerExploreStep
                    step={exploreStep}
                    pointCount={exploreVertices.length}
                    loaded={exploreLoaded}
                    status={exploreScan.status}
                    failure={exploreScan.failure}
                    startedAt={exploreScan.startedAt}
                    counts={exploreCounts}
                    shown={exploreCategories}
                    legend={exploreLegend}
                    onStart={handleExploreStart}
                    onDone={handleExploreDone}
                    onClear={handleExploreClear}
                    onSkip={handleExploreSkip}
                    onRedraw={handleExploreRedraw}
                    onCancel={exploreScan.cancel}
                    onRetry={exploreScan.retry}
                    onShownChange={handleExploreCategories}
                />
            </PlannerStep>

            {(exploreFinished || routeReady) && (
            <PlannerStep id="route" title="set route">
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
                                    onAccept={() => dispatch(acceptRoute())}
                                    onAdjust={() => handleRouteChange(() => dispatch(startAdjustRoute()))}
                                    onResetAdjust={() => handleRouteChange(() => { setRouteError(null); dispatch(resetAdjustRoute()); })}
                                    onEdit={() => handleRouteChange(() => dispatch(editRoute()))}
                                    onRetry={() => setRouteRequest(n => n + 1)}
                                />
                            )}
                </PlannerRouteStep>
            </PlannerStep>
            )}

            {routeReady && exploreFinished && (
                <PlannerStep id="scan" title="scan area">
                    <PlannerScanStep
                        kind={scanArea}
                        customFromExplore={customAreaFrom === 'explore'}
                        status={scanStatus}
                        error={scan.failure?.message ?? null}
                        poiCount={allPOIs.length}
                        onRetry={scan.retry}
                        onCancel={handleCancelScan}
                        startedAt={scan.startedAt}
                        pointCount={polygonVertices.length}
                        polygonClosed={polygonClosed}
                        onDone={() => dispatch(closePolygon())}
                        onClear={() => confirmDiscardPlan(() => dispatch(clearPolygon()))}
                        reused={scan.result?.reused ?? false}
                        onUseExploredArea={exploreStep === 'drawn' && exploreLoaded ? () => handleScanAreaChange('explored') : undefined}
                        onDrawArea={() => handleScanAreaChange('draw')}
                        onUseCorridor={() => handleScanAreaChange('corridor')}
                    />
                </PlannerStep>
            )}

            {routeReady && scanStatus === 'done' && allPOIs.length > 0 && (
                <PlannerStep id="categories" title="POI categories">
                    <div className="mb-2 flex justify-end">
                            {availableCategories.length > 0 && (
                                <div className="flex gap-1">
                                    <button
                                        onClick={selectAllCategories}
                                        className="text-xs text-primary-ink hover:underline"
                                    >
                                        all
                                    </button>
                                    <span className="text-xs text-ink-muted">|</span>
                                    <button
                                        onClick={deselectAllCategories}
                                        className="text-xs text-ink-muted hover:underline"
                                    >
                                        none
                                    </button>
                                </div>
                            )}
                    </div>
                        {availableCategories.length > 0 && (
                            <CategoryList
                                selectedCount={selectedPOIs.length}
                                totalCount={allPOIs.length}
                                availableCategories={availableCategories}
                                selectedCategories={selectedCategories}
                                priorityCategories={priorityCategorySet}
                                toggleCategory={toggleCategory}
                                togglePriority={togglePriority}
                                categoryCounts={categoryCounts}
                            />
                        )}
                    {/* Selected POI details (collapsible list) */}
                    {selectedPOIs.length > 0 && (
                        <div className="mt-3">
                            <p className="mb-1 text-xs font-semibold text-ink-soft">Selected places ({selectedPOIs.length})</p>
                            <div className="space-y-1 max-h-[140px] overflow-y-auto">
                                {selectedPOIs.map(poi => {
                                    const cat = POI_CATEGORIES.find(c => c.id === poi.categoryLabel);
                                    return (
                                        <button
                                            key={`${poi.osmType ?? 'poi'}/${poi.id}`}
                                            onClick={() => handleFlyTo(poi.coordinates[0], poi.coordinates[1])}
                                            className="w-full text-left px-2.5 py-1.5 rounded text-xs hover:bg-panel-hover transition-colors flex items-center gap-2"
                                        >
                                            <span
                                                className="w-2 h-2 rounded-full flex-shrink-0"
                                                style={{ backgroundColor: cat?.color || '#999' }}
                                            ></span>
                                            <span className="text-ink-muted truncate">{poi.name}</span>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    )}

                </PlannerStep>
            )}

            {routeReady && (selectedPOIs.length > 0 || plannedStations.length > 0) && (<>
                <PlannerStep id="settings" title="settings">
                    <PlannerSettingsStep
                        customStationCount={customStationCount}
                        candidateMethod={candidateMethod}
                        onStationCountChange={setCustomStationCount}
                        onMethodChange={setCandidateMethod}
                    />
                </PlannerStep>

                <PlannerStep id="results" title="results">
                        {/* Calculate Button */}
                        <button
                            onClick={handleCalculate}
                            disabled={!canCalculate}
                            className={`w-full py-2.5 rounded-md text-sm font-medium transition-colors ${canCalculate
                                ? 'bg-primary text-white hover:bg-primary-hover'
                                : 'bg-panel-hover text-ink-muted cursor-not-allowed'
                                }`}
                        >
                            {calculating
                                ? (importedRoute !== null ? 'optimizing along GTFS route...' : 'fetching route & optimizing...')
                                : `plan stations (${selectedPOIs.length} POI${selectedPOIs.length !== 1 ? 's' : ''})`}
                        </button>

                        {savedNotice && (
                            <div role="status" className="mt-4 rounded border border-green-600/40 p-3">
                                <p className="text-sm font-medium text-ink">
                                    {savedNotice === 'stops-and-route' ? 'Stops and route saved.' : 'Stops saved.'} Next: set up a calendar
                                </p>
                                <button
                                    type="button"
                                    onClick={() => switchTab('calendar')}
                                    className="mt-2 rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-accent-edge"
                                >
                                    go to calendar
                                </button>
                            </div>
                        )}

                        {planError && (
                            <div className="mt-2 bg-red-500/10 border border-red-500/30 rounded p-3 text-sm text-danger-ink">
                                {planError}
                            </div>
                        )}

                        {/* Planned Stations Results */}
                        {plannedStations.length > 0 && (
                            <div className="mt-4">
                                <p className="text-xs text-ink-muted mb-2">
                                    <span className="font-semibold text-ink-soft">{plannedStations.length}</span> station{plannedStations.length !== 1 ? 's' : ''} optimized by SIC
                                </p>
                                {lastRun && (
                                    <p className="text-[11px] text-ink-muted mb-2">
                                        seed {lastRun.result.plan.diagnostics.seed} · {lastRun.result.plan.diagnostics.objective} ·{' '}
                                        {lastRun.result.plan.diagnostics.methodUsed}
                                        {lastRun.result.plan.diagnostics.methodUsed !== lastRun.method && ` (requested ${lastRun.method})`} ·{' '}
                                        {routeStatusLabel(lastRun.result.route)}
                                    </p>
                                )}
                                <div className="space-y-2 max-h-[200px] overflow-y-auto">
                                    {plannedStations.map((station) => (
                                        <div
                                            key={station.index}
                                            onClick={() => handleFlyTo(station.position.lng, station.position.lat)}
                                            className="p-2.5 rounded border border-glass-rule hover:border-primary cursor-pointer transition-all"
                                        >
                                            <div className="flex items-center gap-2">
                                                <span className="w-5 h-5 bg-primary text-white text-xs rounded-full flex items-center justify-center font-bold">
                                                    {station.index}
                                                </span>
                                                <span className="text-sm text-ink-soft">
                                                    {station.position.lat.toFixed(6)}, {station.position.lng.toFixed(6)}
                                                </span>
                                            </div>
                                            {station.nearbyPOIs.length > 0 && (
                                                <div className="mt-1 pl-7">
                                                    {station.nearbyPOIs.slice(0, 3).map((poi, j) => (
                                                        <p key={j} className="text-xs text-ink-muted truncate">
                                                            {poi.category.split(' ')[0]} {poi.name} ({poi.distance}m)
                                                        </p>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    ))}
                                </div>

                                {/* Elbow curve of the automatic station count */}
                                {elbow && (
                                    <div className="mt-3 p-3 rounded border border-glass-rule">
                                        <p className="text-[11px] font-semibold text-ink-muted mb-2">
                                            Auto count: elbow search
                                        </p>
                                        <table className="w-full text-xs">
                                            <thead>
                                                <tr className="text-ink-muted text-left">
                                                    <th className="font-medium pb-1">stations (p)</th>
                                                    <th className="font-medium pb-1 text-right">score</th>
                                                    <th className="font-medium pb-1 text-right">coverage</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {elbow.scores.map((score, i) => {
                                                    const p = i + 1;
                                                    // Share of coverable demand within walking reach, the count search's stopping rule
                                                    const coverage = elbow.coverages[i];
                                                    const chosen = p === elbow.optimalP;
                                                    return (
                                                        <tr key={p} className={chosen ? 'bg-primary/10 font-semibold text-ink' : 'text-ink-muted'}>
                                                            <td className="py-0.5">{p}{chosen && ' ← chosen'}</td>
                                                            <td className="py-0.5 text-right">{score.toFixed(2)}</td>
                                                            <td className={`py-0.5 text-right ${coverage < elbow.diagnostics.coverageTarget ? 'text-danger-ink' : ''}`}>
                                                                {`${(coverage * 100).toFixed(1)}%`}
                                                            </td>
                                                        </tr>
                                                    );
                                                })}
                                            </tbody>
                                        </table>
                                        <p className="text-[11px] text-ink-muted mt-2">
                                            {elbow.diagnostics.noCoverage
                                                ? 'no POI is reachable from any candidate — defaulted to 1 station'
                                                : elbow.diagnostics.coverageTargetReached
                                                    ? `optimalP = ${elbow.optimalP}: the first p covering ≥ ${Math.round(elbow.diagnostics.coverageTarget * 100)}% of reachable demand`
                                                    : `no p reached ${Math.round(elbow.diagnostics.coverageTarget * 100)}% coverage — optimalP = ${elbow.optimalP} has the highest`}
                                        </p>
                                    </div>
                                )}

                                {/* Coverage Report */}
                                {coverageReport.length > 0 && (
                                    <div className="mt-3 p-3 rounded border border-glass-rule">
                                        <p className="text-[11px] font-semibold text-ink-muted mb-2">POI coverage (500 m radius)</p>
                                        <div className="space-y-1.5">
                                            {coverageReport.map((entry) => {
                                                const pct = entry.coverageRate;
                                                const barColor = pct >= 75 ? '#22c55e' : pct >= 50 ? '#eab308' : '#ef4444';
                                                return (
                                                    <div key={entry.category}>
                                                        <div className="flex justify-between text-xs mb-0.5">
                                                            <span className="text-ink-muted flex items-center gap-1">
                                                                {entry.category}
                                                            </span>
                                                            <span className="text-ink-muted font-medium">{entry.covered}/{entry.total} ({pct}%)</span>
                                                        </div>
                                                        <div className="w-full h-1.5 bg-panel-hover rounded-full overflow-hidden">
                                                            <div
                                                                className="h-full rounded-full transition-all"
                                                                style={{ width: `${pct}%`, backgroundColor: barColor }}
                                                            />
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                        {(() => {
                                            const avg = coverageReport.reduce((s, c) => s + c.coverageRate, 0) / coverageReport.length;
                                            const avgPct = Math.round(avg);
                                            return (
                                                <p className="text-xs text-ink-muted mt-2 pt-2 border-t border-glass-rule">
                                                    overall coverage: <span className="font-semibold text-ink-soft">{avgPct}%</span>
                                                </p>
                                            );
                                        })()}
                                    </div>
                                )}

                                {/* Customizable Stop ID & Name Prefix */}
                                <div className="mt-3 space-y-2">
                                    <p className="text-[11px] font-semibold text-ink-muted">Stop naming</p>
                                    <div className="flex items-center gap-2">
                                        <label className="text-xs text-ink-muted w-16 flex-shrink-0">ID prefix</label>
                                        <input
                                            type="text"
                                            value={idPrefix}
                                            onChange={(e) => setIdPrefix(e.target.value)}
                                            className="flex-1 px-2 py-1.5 text-xs border border-glass-rule rounded focus:outline-none focus:border-primary bg-field text-field-ink"
                                            placeholder="station"
                                        />
                                        <span className="text-xs text-ink-muted whitespace-nowrap">→ {idPrefix}_001</span>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <label className="text-xs text-ink-muted w-16 flex-shrink-0">name</label>
                                        <input
                                            type="text"
                                            value={namePrefix}
                                            onChange={(e) => setNamePrefix(e.target.value)}
                                            className="flex-1 px-2 py-1.5 text-xs border border-glass-rule rounded focus:outline-none focus:border-primary bg-field text-field-ink"
                                            placeholder="Station"
                                        />
                                        <span className="text-xs text-ink-muted whitespace-nowrap">→ {namePrefix} 1</span>
                                    </div>
                                </div>

                                {/* Save Route Toggle + Route ID/Name */}
                                <div className="mt-3 space-y-2">
                                    <label className="flex items-center gap-2 cursor-pointer">
                                        <input
                                            type="checkbox"
                                            checked={saveRoute}
                                            onChange={(e) => setSaveRoute(e.target.checked)}
                                            className="w-3.5 h-3.5 rounded border-glass-rule text-primary-ink focus:ring-primary"
                                        />
                                        <span className="text-[11px] font-semibold text-ink-muted">Also save route</span>
                                    </label>
                                    {saveRoute && (
                                        <>
                                            <div className="flex items-center gap-2">
                                                <label className="text-xs text-ink-muted w-16 flex-shrink-0">route ID</label>
                                                <input
                                                    type="text"
                                                    value={routeId}
                                                    onChange={(e) => setRouteIdInput(e.target.value)}
                                                    className={`flex-1 px-2 py-1.5 text-xs border rounded focus:outline-none focus:border-primary bg-field text-field-ink ${routeIdTaken ? 'border-amber-400' : 'border-glass-rule'}`}
                                                    placeholder={routeDefaults.id}
                                                />
                                            </div>
                                            {routeIdTaken && (
                                                <p className="text-[11px] text-amber-700 dark:text-amber-300">
                                                    A route with this ID already exists — saving will replace it.
                                                </p>
                                            )}
                                            <div className="flex items-center gap-2">
                                                <label className="text-xs text-ink-muted w-16 flex-shrink-0">route name</label>
                                                <input
                                                    type="text"
                                                    value={routeName}
                                                    onChange={(e) => setRouteNameInput(e.target.value)}
                                                    className="flex-1 px-2 py-1.5 text-xs border border-glass-rule rounded focus:outline-none focus:border-primary bg-field text-field-ink"
                                                    placeholder={routeDefaults.name}
                                                />
                                            </div>
                                            <p className="text-[11px] text-ink-muted">
                                                The {importedRoute ? 'GTFS route shape' : 'accepted route'} between A → B will be saved as a route with {plannedStations.length} linked stop{plannedStations.length !== 1 ? 's' : ''}
                                            </p>
                                        </>
                                    )}
                                </div>

                                {/* Export for comparison with the real stops */}
                                <button
                                    onClick={handleExportComparison}
                                    disabled={!lastRun}
                                    className="mt-3 w-full py-2 text-sm rounded-md font-medium border border-primary text-primary-ink bg-panel-tint hover:bg-primary/10 transition-colors disabled:border-glass-rule disabled:text-ink-muted disabled:cursor-not-allowed"
                                >
                                    Export comparison JSON
                                </button>

                                {/* Action Buttons */}
                                <div className="flex gap-2 mt-3">
                                    <button
                                        onClick={handleSaveAllStops}
                                        disabled={saving}
                                        className={`flex-1 py-2 text-white text-sm rounded-md font-medium transition-colors ${saving ? 'bg-green-400 cursor-wait' : 'bg-green-500 hover:bg-green-600'
                                            }`}
                                    >
                                        {saving ? 'Saving...' : saveRoute ? 'Save Stops & Route' : 'Save as Stops'}
                                    </button>
                                    <button
                                        onClick={handleClearPlan}
                                        className="px-4 py-2 bg-red-500/10 text-danger-ink text-sm rounded-md font-medium hover:bg-red-100 border border-red-500/30 transition-colors"
                                    >
                                        clear
                                    </button>
                                </div>
                                <ErrorMessage message={saveError} className="mt-2" />
                            </div>
                        )}
                </PlannerStep>
            </>)}

            <ConfirmDialog
                isOpen={pendingDiscard !== null}
                title="Discard the current plan?"
                confirmLabel="discard"
                cancelLabel="keep plan"
                tone="danger"
                onConfirm={() => { const change = pendingDiscard; setPendingDiscard(null); change?.(); }}
                onCancel={() => setPendingDiscard(null)}
            >
                <p>The planned stations haven't been saved. Changing the route or scan area clears them; the chosen POI categories are kept.</p>
            </ConfirmDialog>
        </RightPanel>
    );
}
