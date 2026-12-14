import { useDispatch, useSelector } from 'react-redux';
import type { RootState } from '../../store';
import { Source, Layer, Marker } from 'react-map-gl/mapbox';
import { setViaPoints } from '../../store/slices/appSlice';
import { useMemo } from 'react';
import { POI_CATEGORIES } from '../../services/poiSearch';
import { corridorGeoJSON } from '../../services/scanArea';
import { ROUTE_LAYER_STYLE } from '../../data';

export default function StationPlanDisplay() {
    const pointA = useSelector((state: RootState) => state.appState.stationPlanPointA);
    const pointB = useSelector((state: RootState) => state.appState.stationPlanPointB);
    const plannedStations = useSelector((state: RootState) => state.appState.plannedStations);
    const routePath = useSelector((state: RootState) => state.appState.stationPlanRoutePath);
    const selectedPOIs = useSelector((state: RootState) => state.appState.selectedPOIs);
    const importedRoute = useSelector((state: RootState) => state.appState.importedRoute);
    const scanArea = useSelector((state: RootState) => state.appState.scanArea);
    const scanRoute = useSelector((state: RootState) => state.appState.scanRoute);
    const routeOptions = useSelector((state: RootState) => state.appState.routeOptions);
    const selectedRouteOption = useSelector((state: RootState) => state.appState.selectedRouteOption);
    const viaPoints = useSelector((state: RootState) => state.appState.viaPoints);
    const routeReview = useSelector((state: RootState) => state.appState.routeReview);
    const dispatch = useDispatch();

    // Suggested-route alternatives the user hasn't picked (shown only while choosing)
    const alternativesGeoJSON = useMemo(() => {
        if (routeReview !== 'review') return null;
        const others = routeOptions.filter((_, i) => i !== selectedRouteOption);
        if (others.length === 0) return null;
        return {
            type: 'FeatureCollection' as const,
            features: others.map(option => ({
                type: 'Feature' as const,
                geometry: { type: 'LineString' as const, coordinates: option.path.map(p => [p.lng, p.lat]) },
                properties: {},
            })),
        };
    }, [routeOptions, selectedRouteOption, routeReview]);

    // The scan corridor around the accepted (or imported) route: the exact buffer, not the
    // simplified query ring. Only while it is the active scan area (a custom area replaces it)
    const bufferGeoJSON = useMemo(() => {
        if (scanArea !== 'corridor' || !scanRoute) return null;
        return corridorGeoJSON(scanRoute);
    }, [scanArea, scanRoute]);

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

    // Selected POIs as colored markers
    const poiGeoJSON = useMemo(() => {
        if (selectedPOIs.length === 0) return null;
        return {
            type: 'FeatureCollection' as const,
            features: selectedPOIs.map(poi => {
                const cat = POI_CATEGORIES.find(c => c.id === poi.categoryLabel);
                return {
                    type: 'Feature' as const,
                    geometry: {
                        type: 'Point' as const,
                        coordinates: poi.coordinates,
                    },
                    properties: {
                        name: poi.name,
                        category: poi.categoryLabel,
                        color: cat?.color || '#999999',
                    },
                };
            }),
        };
    }, [selectedPOIs]);

    // Route line: imported shape or road path if available, otherwise straight A→B line
    const lineGeoJSON = useMemo(() => {
        if (routePath.length >= 2) {
            return {
                type: 'FeatureCollection' as const,
                features: [{
                    type: 'Feature' as const,
                    geometry: {
                        type: 'LineString' as const,
                        coordinates: routePath.map(p => [p.lng, p.lat]),
                    },
                    properties: {},
                }],
            };
        }
        if (!pointA || !pointB) return null;
        return {
            type: 'FeatureCollection' as const,
            features: [{
                type: 'Feature' as const,
                geometry: {
                    type: 'LineString' as const,
                    coordinates: [[pointA.lng, pointA.lat], [pointB.lng, pointB.lat]],
                },
                properties: {},
            }],
        };
    }, [pointA, pointB, routePath]);

    // Anchor points A and B
    const anchorGeoJSON = useMemo(() => {
        const features: any[] = [];
        if (pointA) {
            features.push({
                type: 'Feature',
                geometry: { type: 'Point', coordinates: [pointA.lng, pointA.lat] },
                properties: { label: 'A', color: '#c86bfa' },
            });
        }
        if (pointB) {
            features.push({
                type: 'Feature',
                geometry: { type: 'Point', coordinates: [pointB.lng, pointB.lat] },
                properties: { label: 'B', color: '#ffd500' },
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

    const hasAnything = pointA || pointB || plannedStations.length > 0 || selectedPOIs.length > 0 || importedRoute;

    if (!hasAnything) return null;

    return (
        <>
            {/* Scan corridor: light translucent fill, dashed outline (the same blue reads on light and dark maps) */}
            {bufferGeoJSON && (
                <Source id="scan-corridor" type="geojson" data={bufferGeoJSON}>
                    <Layer
                        id="scan-corridor-fill"
                        type="fill"
                        paint={{ 'fill-color': ROUTE_LAYER_STYLE.buffer, 'fill-opacity': 0.1 }}
                    />
                    <Layer
                        id="scan-corridor-outline"
                        type="line"
                        paint={{ 'line-color': ROUTE_LAYER_STYLE.buffer, 'line-width': 1.5, 'line-dasharray': [3, 2] }}
                    />
                </Source>
            )}

            {/* Selected POI markers */}
            {poiGeoJSON && (
                <Source id="poi-markers" type="geojson" data={poiGeoJSON}>
                    <Layer
                        id="poi-marker-circles"
                        type="circle"
                        paint={{
                            'circle-radius': 6,
                            'circle-color': ['get', 'color'],
                            'circle-stroke-color': '#ffffff',
                            'circle-stroke-width': 2,
                            'circle-opacity': 0.9,
                        }}
                    />
                    <Layer
                        id="poi-marker-labels"
                        type="symbol"
                        layout={{
                            'text-field': ['get', 'name'],
                            'text-size': 10,
                            'text-font': ['DIN Pro Medium', 'Arial Unicode MS Regular'],
                            'text-offset': [0, 1.5],
                            'text-anchor': 'top',
                            'text-max-width': 10,
                        }}
                        paint={{
                            'text-color': '#374151',
                            'text-halo-color': '#ffffff',
                            'text-halo-width': 1,
                        }}
                    />
                </Source>
            )}

            {/* Alternatives not chosen (grey, under the selected route) */}
            {alternativesGeoJSON && (
                <Source id="station-plan-alternatives" type="geojson" data={alternativesGeoJSON}>
                    <Layer
                        id="station-plan-alternative-lines"
                        type="line"
                        layout={{ 'line-join': 'round', 'line-cap': 'round' }}
                        paint={{ 'line-color': '#9CA3AF', 'line-width': 3, 'line-opacity': 0.8 }}
                    />
                </Source>
            )}

            {/* A-B route line */}
            {lineGeoJSON && (
                <Source id="station-plan-line" type="geojson" data={lineGeoJSON}>
                    {importedRoute ? (
                        <Layer
                            key="imported"
                            id="station-plan-line-imported"
                            type="line"
                            layout={{ 'line-join': 'round', 'line-cap': 'round' }}
                            paint={{
                                'line-color': ROUTE_LAYER_STYLE.importedLine,
                                'line-width': 3,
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
                                'line-color': '#00A8E8',
                                'line-width': routeReview === 'accepted' ? 4 : 3,
                                'line-opacity': routeReview === 'accepted' ? 1 : 0.6,
                            }}
                        />
                    )}
                </Source>
            )}

            {/* Real stops (reference) — small hollow circles */}
            {realStopsGeoJSON && (
                <Source id="route-import-real-stops" type="geojson" data={realStopsGeoJSON}>
                    <Layer
                        id="route-import-real-stop-circles"
                        type="circle"
                        paint={{
                            'circle-radius': 5,
                            'circle-color': '#ffffff',
                            'circle-opacity': 0,
                            'circle-stroke-color': ROUTE_LAYER_STYLE.realStopStroke,
                            'circle-stroke-width': 2,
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
                        title={routeReview === 'adjusting' ? 'drag to move · click to remove' : `via point ${i + 1}`}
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
                            'circle-radius': 10,
                            'circle-color': ['get', 'color'],
                            'circle-stroke-color': '#ffffff',
                            'circle-stroke-width': 3,
                        }}
                    />
                    <Layer
                        id="station-plan-anchor-labels"
                        type="symbol"
                        layout={{
                            'text-field': ['get', 'label'],
                            'text-size': 12,
                            'text-font': ['DIN Pro Bold', 'Arial Unicode MS Bold'],
                            'text-allow-overlap': true,
                        }}
                        paint={{
                            'text-color': '#ffffff',
                        }}
                    />
                </Source>
            )}

            {/* Calculated stations */}
            {stationsGeoJSON && (
                <Source id="station-plan-stations" type="geojson" data={stationsGeoJSON}>
                    <Layer
                        id="station-plan-station-circles"
                        type="circle"
                        paint={{
                            'circle-radius': 8,
                            'circle-color': ROUTE_LAYER_STYLE.modelStop,
                            'circle-stroke-color': '#ffffff',
                            'circle-stroke-width': 2,
                        }}
                    />
                    <Layer
                        id="station-plan-station-labels"
                        type="symbol"
                        layout={{
                            'text-field': ['get', 'label'],
                            'text-size': 10,
                            'text-font': ['DIN Pro Bold', 'Arial Unicode MS Bold'],
                            'text-allow-overlap': true,
                        }}
                        paint={{
                            'text-color': '#ffffff',
                        }}
                    />
                </Source>
            )}
        </>
    );
}
