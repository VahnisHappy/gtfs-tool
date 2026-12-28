import { useDispatch, useSelector } from 'react-redux';
import type { RootState } from '../../../store';
import { Source, Layer, Marker, useMap } from 'react-map-gl/mapbox';
import { setViaPoints } from '../../../store/slices/appSlice';
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { stationHighlight } from '../../../services/stopHighlight';
import { planDimmed, planReady, readyPlanOf, STATION_REVEAL, stationRevealDelayMs } from '../../../services/planner/planMethod';
import { prefersReducedMotion } from '../../../hooks/usePresence';
import { effectiveCorridorGeoJSON } from '../../../services/planner/corridorCoverage';
import { useCorridorPath } from '../../../hooks/useCorridorPath';
import { useMapTheme } from '../../../hooks/useMapTheme';
import { usePlanMethod } from '../../../hooks/usePlanMethod';
import StopShapeIcon from '../../atoms/StopShapeIcon';
import { addMissingStopIcons, stopIconId } from '../../../services/stopIcons';
import type { IconMap } from '../../../services/stopIcons';
import { roundedPath } from '../../../services/roundCorners';
import { keepLayersBelow } from '../../../services/keepLayersBelow';
import type { LayerBelowMap } from '../../../services/keepLayersBelow';
import { splitRouteAtStations } from '../../../services/planner/planSave';
import type { Point } from '../../../types';
import { ANCHOR_PIN, PLAN_LINES, REAL_STOP_ICON_SIZE, STATION_HIGHLIGHT, STATION_ICON_SIZE } from '../../../theme/mapMarkers';

/** The POI layers (AreaDisplay), kept under the stops whichever was added first */
const POI_LAYERS = ['area-dots', 'area-dot-labels'];
const STOP_LAYERS = ['route-import-real-stop-icons', 'station-plan-station-highlight'];
/** The route line's layers, kept under the A and B pins */
const ROUTE_LINE_LAYERS = ['station-plan-line-ends', 'station-plan-line-imported', 'station-plan-line-layer'];
const ANCHOR_LAYERS = ['station-plan-anchor-circles', 'station-plan-anchor-labels'];

/** A line; `round`: its corners rounded for display (roundCorners; a station on a corner keeps it) */
const lineFeature = (path: readonly Point[], round = false, stations: readonly Point[] = []) => ({
    type: 'Feature' as const,
    geometry: { type: 'LineString' as const, coordinates: (round ? roundedPath(path, stations) : path).map(p => [p.lng, p.lat]) },
    properties: {},
});

export default function StationPlanDisplay() {
    const pointA = useSelector((state: RootState) => state.appState.stationPlanPointA);
    const pointB = useSelector((state: RootState) => state.appState.stationPlanPointB);
    const plannedStations = useSelector((state: RootState) => state.appState.plannedStations);
    /** The station whose row in the results is hovered or focused */
    const highlighted = useSyncExternalStore(stationHighlight.subscribe, stationHighlight.get);
    // A new plan is running: these stations are about to be replaced
    const dimmed = useSyncExternalStore(planDimmed.subscribe, planDimmed.get) !== null;
    // A plan that just finished: its stations appear one after another (new markers for each
    // finish); a restored plan, and reduced motion, show them at once
    const ready = readyPlanOf(useSyncExternalStore(planReady.subscribe, planReady.get), plannedStations);
    const reveal = ready !== null && !prefersReducedMotion();
    const routePath = useSelector((state: RootState) => state.appState.stationPlanRoutePath);
    const importedRoute = useSelector((state: RootState) => state.appState.importedRoute);
    const corridorPath = useCorridorPath();
    const areaVertices = useSelector((state: RootState) => state.appState.areaVertices);
    const areaStep = useSelector((state: RootState) => state.appState.areaStep);
    const routeOptions = useSelector((state: RootState) => state.appState.routeOptions);
    const selectedRouteOption = useSelector((state: RootState) => state.appState.selectedRouteOption);
    const viaPoints = useSelector((state: RootState) => state.appState.viaPoints);
    const routeReview = useSelector((state: RootState) => state.appState.routeReview);
    // Adding via points edits the route: its own points then, rounded corners otherwise
    const round = useSelector((state: RootState) => state.appState.mode) !== 'addVia';
    const dispatch = useDispatch();
    const theme = useMapTheme();
    // The planned stations' look follows the method stored with their result (not the selector)
    const method = usePlanMethod();
    const station = method === 'grid-sa' ? { ...theme.grid, kind: 'grid' as const } : { ...theme.gravity, kind: 'gravity' as const };

    // Stop shapes are map images, drawn on request; the POI dots stay under the stops
    const { current: mapRef } = useMap();
    useEffect(() => {
        const map = mapRef?.getMap();
        if (!map) return;
        const stopIcons = addMissingStopIcons(map as unknown as IconMap);
        const order = keepLayersBelow(map as unknown as LayerBelowMap, POI_LAYERS, STOP_LAYERS);
        // A and B always above the route line (the stations, HTML markers, stay above both)
        const pins = keepLayersBelow(map as unknown as LayerBelowMap, ROUTE_LINE_LAYERS, ANCHOR_LAYERS);
        return () => { stopIcons(); order(); pins(); };
    }, [mapRef]);

    // Suggested-route alternatives the user hasn't picked (shown only while choosing)
    const alternativesGeoJSON = useMemo(() => {
        if (routeReview !== 'review') return null;
        const others = routeOptions.filter((_, i) => i !== selectedRouteOption);
        if (others.length === 0) return null;
        return {
            type: 'FeatureCollection' as const,
            features: others.map(option => lineFeature(option.path, round)),
        };
    }, [routeOptions, selectedRouteOption, routeReview, round]);

    // The effective zone, from the route step on (the suggestion being reviewed, then the
    // accepted route): the exact 700 m buffer (not the simplified query ring), clipped to the
    // drawn area, since places outside the area don't count
    const bufferGeoJSON = useMemo(
        () => (corridorPath ? effectiveCorridorGeoJSON(areaStep === 'drawn' ? areaVertices : null, corridorPath) : null),
        [corridorPath, areaStep, areaVertices],
    );

    // Real stops from the imported route — reference layer, not used by the optimizer
    const realStopsGeoJSON = useMemo(() => {
        if (!importedRoute || importedRoute.realStops.length === 0) return null;
        return {
            type: 'FeatureCollection' as const,
            features: importedRoute.realStops.map(p => ({
                type: 'Feature' as const,
                geometry: { type: 'Point' as const, coordinates: [p.lng, p.lat] },
                properties: {},
            })),
        };
    }, [importedRoute]);

    // Route line: imported shape or road path if available, otherwise straight A→B line. Once
    // there are stations, the solid line is what a saved route contains (first to last station,
    // planSave.stationRoutePath); A to the first station and the last station to B are `ends`
    const { lineGeoJSON, endsGeoJSON } = useMemo(() => {
        if (routePath.length >= 2) {
            const { before, saved, after } = splitRouteAtStations(plannedStations, routePath);
            const ends = [before, after].filter(part => part.length >= 2);
            const at = plannedStations.map(s => s.position);
            return {
                lineGeoJSON: saved.length >= 2 ? { type: 'FeatureCollection' as const, features: [lineFeature(saved, round, at)] } : null,
                endsGeoJSON: ends.length > 0 ? { type: 'FeatureCollection' as const, features: ends.map(part => lineFeature(part, round, at)) } : null,
            };
        }
        if (!pointA || !pointB) return { lineGeoJSON: null, endsGeoJSON: null };
        return {
            lineGeoJSON: { type: 'FeatureCollection' as const, features: [lineFeature([pointA, pointB])] },
            endsGeoJSON: null,
        };
    }, [pointA, pointB, routePath, plannedStations, round]);

    // Anchor points A and B
    const anchorGeoJSON = useMemo(() => {
        const features: any[] = [];
        if (pointA) {
            features.push({
                type: 'Feature',
                geometry: { type: 'Point', coordinates: [pointA.lng, pointA.lat] },
                properties: { label: 'A' },
            });
        }
        if (pointB) {
            features.push({
                type: 'Feature',
                geometry: { type: 'Point', coordinates: [pointB.lng, pointB.lat] },
                properties: { label: 'B' },
            });
        }
        return { type: 'FeatureCollection' as const, features };
    }, [pointA, pointB]);

    // Calculated station positions
    const stationsGeoJSON = useMemo(() => {
        if (plannedStations.length === 0) return null;
        return {
            type: 'FeatureCollection' as const,
            features: plannedStations.map(s => ({
                type: 'Feature' as const,
                geometry: {
                    type: 'Point' as const,
                    coordinates: [s.position.lng, s.position.lat],
                },
                properties: { index: s.index, label: String(s.index) },
            })),
        };
    }, [plannedStations]);

    const hasAnything = pointA || pointB || plannedStations.length > 0 || importedRoute;

    if (!hasAnything) return null;

    return (
        <>
            {/* The effective zone (corridor inside the area): a dashed outline */}
            {bufferGeoJSON && (
                <Source id="scan-corridor" type="geojson" data={bufferGeoJSON}>
                    <Layer
                        id="scan-corridor-outline"
                        type="line"
                        paint={{ 'line-color': theme.area, 'line-width': PLAN_LINES.corridor.width, 'line-dasharray': [...PLAN_LINES.corridor.dash] }}
                    />
                </Source>
            )}

            {/* Alternatives not chosen: dashed, thinner than the route, under it */}
            {alternativesGeoJSON && (
                <Source id="station-plan-alternatives" type="geojson" data={alternativesGeoJSON}>
                    <Layer
                        id="station-plan-alternative-lines"
                        type="line"
                        layout={{ 'line-join': 'round', 'line-cap': 'round' }}
                        paint={{ 'line-color': theme.routeAlt, 'line-width': PLAN_LINES.dashed.width, 'line-dasharray': [...PLAN_LINES.dashed.dash] }}
                    />
                </Source>
            )}

            {/* A to the first station and the last station to B: not saved with the route, so the
                same colour, thinner and dashed */}
            {endsGeoJSON && (
                <Source id="station-plan-line-ends" type="geojson" data={endsGeoJSON}>
                    <Layer
                        id="station-plan-line-ends"
                        type="line"
                        layout={{ 'line-join': 'round', 'line-cap': 'round' }}
                        paint={{ 'line-color': theme.route, 'line-width': PLAN_LINES.dashed.width, 'line-dasharray': [...PLAN_LINES.dashed.dash] }}
                    />
                </Source>
            )}

            {/* A-B route line (first to last station once planned) */}
            {lineGeoJSON && (
                <Source id="station-plan-line" type="geojson" data={lineGeoJSON}>
                    {importedRoute ? (
                        <Layer
                            key="imported"
                            id="station-plan-line-imported"
                            type="line"
                            layout={{ 'line-join': 'round', 'line-cap': 'round' }}
                            paint={{
                                'line-color': theme.route,
                                'line-width': PLAN_LINES.imported,
                            }}
                        />
                    ) : (
                        <Layer
                            key="routed"
                            id="station-plan-line-layer"
                            type="line"
                            layout={{ 'line-join': 'round', 'line-cap': 'round' }}
                            paint={{
                                // Solid once accepted; lighter while the user is still choosing or adjusting
                                'line-color': theme.route,
                                'line-width': routeReview === 'accepted' ? PLAN_LINES.route.accepted : PLAN_LINES.route.reviewing,
                                'line-opacity': routeReview === 'accepted' ? 1 : PLAN_LINES.route.reviewingOpacity,
                            }}
                        />
                    )}
                </Source>
            )}

            {/* Real stops of the imported GTFS route (reference): triangles */}
            {realStopsGeoJSON && (
                <Source id="route-import-real-stops" type="geojson" data={realStopsGeoJSON}>
                    <Layer
                        id="route-import-real-stop-icons"
                        type="symbol"
                        layout={{
                            'icon-image': stopIconId({ ...theme.realStop, size: REAL_STOP_ICON_SIZE }),
                            'icon-allow-overlap': true,
                            'icon-ignore-placement': true,
                        }}
                    />
                </Source>
            )}

            {/* Via points of an adjusted route: draggable while adjusting, click to remove */}
            {!importedRoute && viaPoints.map((via, i) => (
                <Marker
                    key={`via-${i}`}
                    longitude={via.lng}
                    latitude={via.lat}
                    draggable={routeReview === 'adjusting'}
                    onDragEnd={e => dispatch(setViaPoints(viaPoints.map((v, k) => (k === i ? { lat: e.lngLat.lat, lng: e.lngLat.lng } : v))))}
                    onClick={e => {
                        e.originalEvent.stopPropagation();
                        if (routeReview === 'adjusting') dispatch(setViaPoints(viaPoints.filter((_, k) => k !== i)));
                    }}
                >
                    <div
                        title={routeReview === 'adjusting' ? 'drag to move, click to remove' : `via point ${i + 1}`}
                        className={`w-5 h-5 rounded-full bg-white border-2 border-primary text-[10px] font-bold text-primary flex items-center justify-center shadow ${routeReview === 'adjusting' ? 'cursor-move' : ''}`}
                    >
                        {i + 1}
                    </div>
                </Marker>
            ))}

            {/* Anchor points A & B */}
            {anchorGeoJSON.features.length > 0 && (
                <Source id="station-plan-anchors" type="geojson" data={anchorGeoJSON}>
                    <Layer
                        id="station-plan-anchor-circles"
                        type="circle"
                        paint={{
                            'circle-radius': ANCHOR_PIN.radius,
                            'circle-color': theme.anchor.fill,
                            'circle-stroke-color': theme.anchor.outline,
                            'circle-stroke-width': ANCHOR_PIN.outline,
                        }}
                    />
                    <Layer
                        id="station-plan-anchor-labels"
                        type="symbol"
                        layout={{
                            'text-field': ['get', 'label'],
                            'text-size': ANCHOR_PIN.letterSize,
                            'text-font': [...ANCHOR_PIN.font],
                            'text-allow-overlap': true,
                        }}
                        paint={{
                            'text-color': theme.anchor.text,
                        }}
                    />
                </Source>
            )}

            {/* Calculated stations: a ring under the station whose row is hovered or focused (canvas);
                the stations themselves are HTML markers below, above the editor's stop markers */}
            {stationsGeoJSON && (
                <Source id="station-plan-stations" type="geojson" data={stationsGeoJSON}>
                    {/* A ring around the station whose row is hovered or focused */}
                    <Layer
                        id="station-plan-station-highlight"
                        type="circle"
                        filter={['==', ['get', 'index'], highlighted ?? -1]}
                        paint={{
                            'circle-radius': STATION_HIGHLIGHT.radius,
                            'circle-color': station.fill,
                            'circle-opacity': STATION_HIGHLIGHT.fillOpacity,
                            'circle-stroke-color': station.fill,
                            'circle-stroke-width': STATION_HIGHLIGHT.outline,
                        }}
                    />
                </Source>
            )}

            {/* The planned stations: HTML markers in the method's colour and shape (Gravity-SA circles,
                Grid-SA squares), z-index 2 so they sit above the editor's stops (StopMarker: z-index 1
                at most), still under the map's controls (also 2, later in the page). They have no
                click or hover of their own: pointer-events none, so the stop beneath stays usable (!important:
                Mapbox sets pointer-events: auto inline on its markers) */}
            {plannedStations.map((s, i) => (
                // The hovered or focused station (its row in the results) on top of the others
                <Marker key={`${ready?.finish ?? 0}-${s.index}`} longitude={s.position.lng} latitude={s.position.lat} anchor="center" className={`pointer-events-none! transition-opacity ${s.index === highlighted ? 'z-3' : 'z-2'} ${dimmed ? 'opacity-40' : ''}`}>
                    {/* Fading in from its starting style (shown only by the look: the stations are in
                        Redux and the results at once) */}
                    <span
                        className={reveal ? 'block transition-[opacity,scale] ease-out starting:scale-50 starting:opacity-0' : 'block'}
                        style={reveal ? { transitionDuration: `${STATION_REVEAL.FADE_MS}ms`, transitionDelay: `${stationRevealDelayMs(i, plannedStations.length)}ms` } : undefined}
                    >
                        <StopShapeIcon kind={station.kind} size={STATION_ICON_SIZE}>{s.index}</StopShapeIcon>
                    </span>
                </Marker>
            ))}
        </>
    );
}
