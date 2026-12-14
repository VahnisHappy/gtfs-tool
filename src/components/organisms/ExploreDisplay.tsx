import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import { Source, Layer } from 'react-map-gl/mapbox';
import type { RootState } from '../../store';
import { DARK_MAP_STYLE } from '../../data';
import { POI_CATEGORIES } from '../../services/poiSearch';
import AreaDrawLayer from './AreaDrawLayer';
import { exploreDisplayLevel } from '../../services/exploreDisplay';

/** From this zoom on, the heatmap gives way to one coloured dot per place, with its name */
const DOTS_FROM_ZOOM = 16;
const HEATMAP_OPACITY = { full: 0.8, light: 0.35 } as const;

/**
 * The explored area (planner step "explore"): its dashed outline and the demand
 * of the chosen categories, as a heatmap (weight 1 per place) or, close up, as
 * dots. Display only: it never feeds the optimizer.
 */
export default function ExploreDisplay() {
    const isOpen = useSelector((state: RootState) => state.appState.isPolygonPanelOpen);
    const exploreStep = useSelector((state: RootState) => state.appState.exploreStep);
    const vertices = useSelector((state: RootState) => state.appState.exploreVertices);
    const pois = useSelector((state: RootState) => state.appState.explorePOIs);
    const categories = useSelector((state: RootState) => state.appState.exploreCategories);
    const pointA = useSelector((state: RootState) => state.appState.stationPlanPointA);
    const pointB = useSelector((state: RootState) => state.appState.stationPlanPointB);
    const mode = useSelector((state: RootState) => state.appState.mode);
    const routeReview = useSelector((state: RootState) => state.appState.routeReview);
    const importedRoute = useSelector((state: RootState) => state.appState.importedRoute);
    const dark = useSelector((state: RootState) => state.mapState.mapStyle === DARK_MAP_STYLE);

    const level = exploreDisplayLevel({
        isOpen, exploreStep,
        pickingRoute: pointA !== null || pointB !== null || mode === 'pickA' || mode === 'pickB',
        routeReady: importedRoute !== null || routeReview === 'accepted',
    });

    const poiGeoJSON = useMemo(() => ({
        type: 'FeatureCollection' as const,
        features: pois.map(poi => ({
            type: 'Feature' as const,
            geometry: { type: 'Point' as const, coordinates: poi.coordinates },
            properties: {
                name: poi.name,
                category: poi.categoryLabel,
                color: POI_CATEGORIES.find(c => c.id === poi.categoryLabel)?.color ?? '#999999',
            },
        })),
    }), [pois]);

    if (level === 'hidden') return null;

    const drawing = exploreStep === 'drawing';
    const categoryFilter = ['in', ['get', 'category'], ['literal', categories]];
    const heatmapOpacity = level === 'light' ? HEATMAP_OPACITY.light : HEATMAP_OPACITY.full;

    return (
        <>
            <AreaDrawLayer
                id="explore-area"
                vertices={vertices}
                closed={!drawing}
                dashed
                fillOpacity={{ closed: 0, open: 0.1 }}
                showVerticesWhenClosed={false}
            />

            {!drawing && pois.length > 0 && (
                <Source id="explore-pois" type="geojson" data={poiGeoJSON}>
                    <Layer
                        id="explore-heatmap"
                        type="heatmap"
                        maxzoom={DOTS_FROM_ZOOM}
                        filter={categoryFilter}
                        paint={{
                            'heatmap-weight': 1,
                            'heatmap-intensity': ['interpolate', ['linear'], ['zoom'], 10, 0.6, 15, 1.5],
                            'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 10, 8, 15, 24],
                            // Transparent where there is no demand, so the map shows through in both themes
                            'heatmap-color': [
                                'interpolate', ['linear'], ['heatmap-density'],
                                0, 'rgba(33, 102, 172, 0)',
                                0.2, 'rgba(103, 169, 207, 0.6)',
                                0.4, 'rgba(209, 229, 240, 0.7)',
                                0.6, 'rgba(253, 219, 199, 0.8)',
                                0.8, 'rgba(239, 138, 98, 0.9)',
                                1, 'rgba(178, 24, 43, 1)',
                            ],
                            'heatmap-opacity': ['interpolate', ['linear'], ['zoom'], DOTS_FROM_ZOOM - 1, heatmapOpacity, DOTS_FROM_ZOOM, 0],
                        }}
                    />
                    <Layer
                        id="explore-dots"
                        type="circle"
                        minzoom={DOTS_FROM_ZOOM - 1}
                        filter={categoryFilter}
                        paint={{
                            'circle-radius': 5,
                            'circle-color': ['get', 'color'],
                            'circle-stroke-color': dark ? '#111827' : '#ffffff',
                            'circle-stroke-width': 1.5,
                            'circle-opacity': ['interpolate', ['linear'], ['zoom'], DOTS_FROM_ZOOM - 1, 0, DOTS_FROM_ZOOM, level === 'light' ? 0.6 : 0.9],
                            'circle-stroke-opacity': ['interpolate', ['linear'], ['zoom'], DOTS_FROM_ZOOM - 1, 0, DOTS_FROM_ZOOM, 1],
                        }}
                    />
                    <Layer
                        id="explore-dot-labels"
                        type="symbol"
                        minzoom={DOTS_FROM_ZOOM}
                        filter={categoryFilter}
                        layout={{
                            'text-field': ['get', 'name'],
                            'text-size': 10,
                            'text-font': ['DIN Pro Medium', 'Arial Unicode MS Regular'],
                            'text-offset': [0, 1.2],
                            'text-anchor': 'top',
                            'text-max-width': 10,
                        }}
                        paint={{
                            'text-color': dark ? '#e5e7eb' : '#374151',
                            'text-halo-color': dark ? '#111827' : '#ffffff',
                            'text-halo-width': 1,
                        }}
                    />
                </Source>
            )}
        </>
    );
}
