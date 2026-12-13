import { useSelector, useDispatch } from 'react-redux';
import type { RootState } from '../../store';
import { clearPolygon, setStationCount, setPlannedStations, clearStationPlan, setMode, setStationPlanRoutePath, setSelectedPOIs, setCoverageReport, setPriorityCategoryIds, setAllFoundCategories, setRouteOptions, selectRouteOption, startAdjustRoute, setAdjustedRoutePath, resetAdjustRoute, acceptRoute, editRoute } from '../../store/slices/appSlice';
import { MapActions, StopActions, RouteActions } from '../../store/actions';
import { useState, useEffect, useMemo, useCallback } from 'react';
import { searchPOIs, POI_CATEGORIES } from '../../services/poiSearch';
import { findOptimalStationCountGridSa } from '../../services/stationPlanner';
import { haversine } from '../../factory';
import type { CandidateMethod, PlannedStation, PlanRoute, POI, RouteOption } from '../../types';
import CategoryList from '../molecules/CategoryList';
import { filterPOIsNearPath, routeBufferMeters, routeQueryRing } from '../../services/routeArea';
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
import { routeIdInUse } from '../../services/uniqueIds';
import type { Route } from '../../types';
import RouteStopBySIC from '../molecules/RouteStopBySIC';
import { routeThrough, suggestRoutes } from '../../services/routeSuggestion';
import RouteReviewPanel from '../molecules/RouteReviewPanel';

/** The result of the last "plan stations" click, with the inputs needed to export it */
type LastRun = {
    result: PlanRunResult,
    method: CandidateMethod,
};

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

    const [allPOIs, setAllPOIs] = useState<POI[]>([]);
    const [selectedCategories, setSelectedCategories] = useState<Set<string>>(new Set());
    const [loading, setLoading] = useState(false);
    const [calculating, setCalculating] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [customStationCount, setCustomStationCount] = useState<number | null>(null);
    const [candidateMethod, setCandidateMethod] = useState<CandidateMethod>('grid-sa');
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

    // Fetch POIs for the closed polygon, or for the buffer around an imported route
    useEffect(() => {
        const route = importedRoute;
        if (!route && (!polygonClosed || polygonVertices.length < 3)) {
            setAllPOIs([]);
            setSelectedCategories(new Set());
            dispatch(setSelectedPOIs([]));
            return;
        }

        let cancelled = false;
        const fetchPOIs = async () => {
            setLoading(true);
            setError(null);
            try {
                let pois: POI[];
                if (route) {
                    // Query a ≤200-vertex superset of the buffer, then keep exactly
                    // the POIs within the buffer distance of the shape
                    const meters = routeBufferMeters(UI_PULL_RADIUS);
                    const found = await searchPOIs(routeQueryRing(route.shape, meters));
                    pois = filterPOIsNearPath(found, route.shape, meters);
                } else {
                    pois = await searchPOIs(polygonVertices);
                }
                if (cancelled) return;
                setAllPOIs(pois);
                setSelectedCategories(new Set());
                dispatch(setSelectedPOIs([]));
                // Store all found categories in Redux
                const foundCategories = Array.from(new Set(pois.map(p => p.categoryLabel)));
                dispatch(setAllFoundCategories(foundCategories));
            } catch (err: any) {
                if (cancelled) return;
                console.error('Failed to fetch POIs:', err);
                setError(err.message || 'Failed to search for POIs');
            } finally {
                if (!cancelled) setLoading(false);
            }
        };

        fetchPOIs();
        return () => { cancelled = true; };
    }, [polygonClosed, polygonVertices, importedRoute, dispatch]);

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
        dispatch(clearPolygon());
    };

    const handlePickA = () => {
        dispatch(setMode('pickA'));
    };

    const handlePickB = () => {
        dispatch(setMode('pickB'));
    };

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
        const existingStopCount = stops.length;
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
                && await routeIdInUse(routeId, existingRouteIds, routesApi.getById)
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
                // Stops saved by an earlier attempt are already in the list; this attempt's were appended
                const stopIndexOf = new Map(stops.map((s, i) => [s.id.value, i]));
                const route: Route = {
                    id: { value: saved.route.route_id, error: false },
                    name: { value: saved.route.route_short_name, error: false },
                    routeType: saved.route.route_type,
                    color: PLAN_ROUTE_COLOR,
                    stopIndexes: saved.stops
                        .map((s, i) => (i < alreadySaved ? stopIndexOf.get(s.id.value) ?? -1 : existingStopCount + i - alreadySaved))
                        .filter(i => i >= 0),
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

    const availableCategories = POI_CATEGORIES.filter(c => categoryCounts.has(c.id));
    const elbow = lastRun?.result.count ?? null;

    return (
        <aside
            className={`fixed right-0 top-0 h-screen w-[380px] shadow-xl z-50 overflow-hidden transition-transform duration-300 ease-in-out ${isOpen ? 'translate-x-0' : 'translate-x-full'
                }`}
        >
            <div className="flex flex-col h-full bg-[#F5F7F9]">
                {/* Header */}
                <div className="flex justify-between items-center p-4 border-b border-gray-200">
                    <h3 className="text-lg font-semibold text-gray-800">POI</h3>
                    <button onClick={handleClose} className="p-1 rounded hover:bg-gray-200 transition-colors">
                        <svg className="w-5 h-5 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                        </svg>
                    </button>
                </div>

                <div className="flex-1 overflow-y-auto">
                    {/* Step 1: Category Selection */}
                    <div className="p-4 border-b border-gray-200">
                        <div className="flex items-center justify-between mb-3">
                            <h4 > select POI Categories </h4>
                            {availableCategories.length > 0 && (
                                <div className="flex gap-1">
                                    <button
                                        onClick={selectAllCategories}
                                        className="text-xs text-[#00A8E8] hover:underline"
                                    >
                                        all
                                    </button>
                                    <span className="text-xs text-gray-300">|</span>
                                    <button
                                        onClick={deselectAllCategories}
                                        className="text-xs text-gray-400 hover:underline"
                                    >
                                        none
                                    </button>
                                </div>
                            )}
                        </div>

                        {loading && (
                            <div className="flex items-center justify-center py-6">
                                <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-[#00A8E8]"></div>
                                <span className="ml-2 text-sm text-gray-500">searching POIs...</span>
                            </div>
                        )}

                        {error && (
                            <div className="bg-red-50 border border-red-200 rounded p-3 text-sm text-red-700 mb-2">
                                {error}
                            </div>
                        )}

                        {!loading && !error && allPOIs.length === 0 && (
                            <p className="text-sm text-gray-400 text-center py-4">no important places found in this area</p>
                        )}

                        {!loading && availableCategories.length > 0 && (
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
                    </div>

                    {/* Selected POI details (collapsible list) */}
                    {selectedPOIs.length > 0 && (
                        <div className="p-4 border-b border-gray-200">
                            <h4> selected places ({selectedPOIs.length}) </h4>
                            <div className="space-y-1 max-h-[140px] overflow-y-auto">
                                {selectedPOIs.map(poi => {
                                    const cat = POI_CATEGORIES.find(c => c.id === poi.categoryLabel);
                                    return (
                                        <button
                                            key={poi.id}
                                            onClick={() => handleFlyTo(poi.coordinates[0], poi.coordinates[1])}
                                            className="w-full text-left px-2.5 py-1.5 rounded text-xs hover:bg-white transition-colors flex items-center gap-2"
                                        >
                                            <span
                                                className="w-2 h-2 rounded-full flex-shrink-0"
                                                style={{ backgroundColor: cat?.color || '#999' }}
                                            ></span>
                                            <span className="text-gray-600 truncate">{poi.name}</span>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    )}

                    <div className="p-4">
                        <RouteStopBySIC
                            pointA={pointA}
                            pointB={pointB}
                            mode={mode}
                            calculating={calculating}
                            canCalculate={canCalculate}
                            selectedPOICount={selectedPOIs.length}
                            customStationCount={customStationCount}
                            onPickA={handlePickA}
                            onPickB={handlePickB}
                            onCalculate={handleCalculate}
                            onStationCountChange={setCustomStationCount}
                            candidateMethod={candidateMethod}
                            onMethodChange={setCandidateMethod}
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
                                    onSelect={i => dispatch(selectRouteOption(i))}
                                    onAccept={() => dispatch(acceptRoute())}
                                    onAdjust={() => dispatch(startAdjustRoute())}
                                    onResetAdjust={() => { setRouteError(null); dispatch(resetAdjustRoute()); }}
                                    onEdit={() => dispatch(editRoute())}
                                    onRetry={() => setRouteRequest(n => n + 1)}
                                />
                            )}
                        </RouteStopBySIC>

                        {planError && (
                            <div className="mt-2 bg-red-50 border border-red-200 rounded p-3 text-sm text-red-700">
                                {planError}
                            </div>
                        )}

                        {/* Planned Stations Results */}
                        {plannedStations.length > 0 && (
                            <div className="mt-4">
                                <p className="text-xs text-gray-500 mb-2">
                                    <span className="font-semibold text-gray-700">{plannedStations.length}</span> station{plannedStations.length !== 1 ? 's' : ''} optimized by SIC
                                </p>
                                {lastRun && (
                                    <p className="text-[11px] text-gray-400 mb-2">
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
                                            className="p-2.5 bg-white rounded border border-gray-100 hover:border-[#00A8E8] cursor-pointer transition-all"
                                        >
                                            <div className="flex items-center gap-2">
                                                <span className="w-5 h-5 bg-[#00A8E8] text-white text-xs rounded-full flex items-center justify-center font-bold">
                                                    {station.index}
                                                </span>
                                                <span className="text-sm text-gray-700">
                                                    {station.position.lat.toFixed(6)}, {station.position.lng.toFixed(6)}
                                                </span>
                                            </div>
                                            {station.nearbyPOIs.length > 0 && (
                                                <div className="mt-1 pl-7">
                                                    {station.nearbyPOIs.slice(0, 3).map((poi, j) => (
                                                        <p key={j} className="text-xs text-gray-400 truncate">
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
                                    <div className="mt-3 p-3 bg-white rounded border border-gray-100">
                                        <p className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider mb-2">
                                            Auto count — elbow search
                                        </p>
                                        <table className="w-full text-xs">
                                            <thead>
                                                <tr className="text-gray-400 text-left">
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
                                                        <tr key={p} className={chosen ? 'bg-[#00A8E8]/10 font-semibold text-gray-800' : 'text-gray-600'}>
                                                            <td className="py-0.5">{p}{chosen && ' ← chosen'}</td>
                                                            <td className="py-0.5 text-right">{score.toFixed(2)}</td>
                                                            <td className={`py-0.5 text-right ${coverage < elbow.diagnostics.coverageTarget ? 'text-red-500' : ''}`}>
                                                                {`${(coverage * 100).toFixed(1)}%`}
                                                            </td>
                                                        </tr>
                                                    );
                                                })}
                                            </tbody>
                                        </table>
                                        <p className="text-[11px] text-gray-400 mt-2">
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
                                    <div className="mt-3 p-3 bg-white rounded border border-gray-100">
                                        <p className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider mb-2">POI coverage (500m radius)</p>
                                        <div className="space-y-1.5">
                                            {coverageReport.map((entry) => {
                                                const pct = entry.coverageRate;
                                                const barColor = pct >= 75 ? '#22c55e' : pct >= 50 ? '#eab308' : '#ef4444';
                                                return (
                                                    <div key={entry.category}>
                                                        <div className="flex justify-between text-xs mb-0.5">
                                                            <span className="text-gray-600 flex items-center gap-1">
                                                                {entry.category}
                                                            </span>
                                                            <span className="text-gray-500 font-medium">{entry.covered}/{entry.total} ({pct}%)</span>
                                                        </div>
                                                        <div className="w-full h-1.5 bg-gray-100 rounded-full overflow-hidden">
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
                                                <p className="text-xs text-gray-500 mt-2 pt-2 border-t border-gray-100">
                                                    overall coverage: <span className="font-semibold text-gray-700">{avgPct}%</span>
                                                </p>
                                            );
                                        })()}
                                    </div>
                                )}

                                {/* Customizable Stop ID & Name Prefix */}
                                <div className="mt-3 space-y-2">
                                    <p className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider">Stop naming</p>
                                    <div className="flex items-center gap-2">
                                        <label className="text-xs text-gray-500 w-16 flex-shrink-0">ID prefix</label>
                                        <input
                                            type="text"
                                            value={idPrefix}
                                            onChange={(e) => setIdPrefix(e.target.value)}
                                            className="flex-1 px-2 py-1.5 text-xs border border-gray-200 rounded focus:outline-none focus:border-[#00A8E8] bg-white"
                                            placeholder="station"
                                        />
                                        <span className="text-xs text-gray-400 whitespace-nowrap">→ {idPrefix}_001</span>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <label className="text-xs text-gray-500 w-16 flex-shrink-0">name</label>
                                        <input
                                            type="text"
                                            value={namePrefix}
                                            onChange={(e) => setNamePrefix(e.target.value)}
                                            className="flex-1 px-2 py-1.5 text-xs border border-gray-200 rounded focus:outline-none focus:border-[#00A8E8] bg-white"
                                            placeholder="Station"
                                        />
                                        <span className="text-xs text-gray-400 whitespace-nowrap">→ {namePrefix} 1</span>
                                    </div>
                                </div>

                                {/* Save Route Toggle + Route ID/Name */}
                                <div className="mt-3 space-y-2">
                                    <label className="flex items-center gap-2 cursor-pointer">
                                        <input
                                            type="checkbox"
                                            checked={saveRoute}
                                            onChange={(e) => setSaveRoute(e.target.checked)}
                                            className="w-3.5 h-3.5 rounded border-gray-300 text-[#00A8E8] focus:ring-[#00A8E8]"
                                        />
                                        <span className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider">Also save route</span>
                                    </label>
                                    {saveRoute && (
                                        <>
                                            <div className="flex items-center gap-2">
                                                <label className="text-xs text-gray-500 w-16 flex-shrink-0">route ID</label>
                                                <input
                                                    type="text"
                                                    value={routeId}
                                                    onChange={(e) => setRouteIdInput(e.target.value)}
                                                    className={`flex-1 px-2 py-1.5 text-xs border rounded focus:outline-none focus:border-[#00A8E8] bg-white ${routeIdTaken ? 'border-amber-400' : 'border-gray-200'}`}
                                                    placeholder={routeDefaults.id}
                                                />
                                            </div>
                                            {routeIdTaken && (
                                                <p className="text-[11px] text-amber-700">
                                                    A route with this ID already exists — saving will replace it.
                                                </p>
                                            )}
                                            <div className="flex items-center gap-2">
                                                <label className="text-xs text-gray-500 w-16 flex-shrink-0">route name</label>
                                                <input
                                                    type="text"
                                                    value={routeName}
                                                    onChange={(e) => setRouteNameInput(e.target.value)}
                                                    className="flex-1 px-2 py-1.5 text-xs border border-gray-200 rounded focus:outline-none focus:border-[#00A8E8] bg-white"
                                                    placeholder={routeDefaults.name}
                                                />
                                            </div>
                                            <p className="text-[11px] text-gray-400">
                                                The {importedRoute ? 'GTFS route shape' : 'accepted route'} between A → B will be saved as a route with {plannedStations.length} linked stop{plannedStations.length !== 1 ? 's' : ''}
                                            </p>
                                        </>
                                    )}
                                </div>

                                {/* Export for comparison with the real stops */}
                                <button
                                    onClick={handleExportComparison}
                                    disabled={!lastRun}
                                    className="mt-3 w-full py-2 text-sm rounded-md font-medium border border-[#00A8E8] text-[#00A8E8] bg-white hover:bg-[#00A8E8]/10 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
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
                                        className="px-4 py-2 bg-red-50 text-red-600 text-sm rounded-md font-medium hover:bg-red-100 border border-red-200 transition-colors"
                                    >
                                        clear
                                    </button>
                                </div>
                                <ErrorMessage message={saveError} className="mt-2" />
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </aside>
    );
}
