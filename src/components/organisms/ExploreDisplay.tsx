import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import { Source, Layer } from 'react-map-gl/mapbox';
import type { RootState } from '../../store';
import { DARK_MAP_STYLE } from '../../data';
import { POI_CATEGORIES } from '../../services/poiSearch';
import AreaDrawLayer from './AreaDrawLayer';
import { exploreDisplayLevel } from '../../services/exploreDisplay';

/** From this zoom on, each dot gets its place's name beside it */
const NAMES_FROM_ZOOM = 16;
/** Dot opacity while exploring / while the route is set */
const DOT_OPACITY = { full: 0.9, light: 0.45 } as const;

/**
 * The explored area (planner step "explore"): its dashed outline and one dot
 * per place of the chosen categories, in its category colour; names close up.
 * The layers have no click handlers, so map clicks (corners, A, B, via points)
 * always reach the map. Display only: it never feeds the optimizer.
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
    const opacity = level === 'light' ? DOT_OPACITY.light : DOT_OPACITY.full;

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
                        id="explore-dots"
                        type="circle"
                        filter={categoryFilter}
                        paint={{
                            // ~3 px at zoom 12 up to ~7 px at zoom 17
                            'circle-radius': ['interpolate', ['linear'], ['zoom'], 12, 3, 17, 7],
                            'circle-color': ['get', 'color'],
                            'circle-opacity': opacity,
                            // A thin white rim keeps overlapping dots apart
                            'circle-stroke-color': '#ffffff',
                            'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 12, 0.5, 17, 1.5],
                            'circle-stroke-opacity': opacity,
                        }}
                    />
                    {/* Names close up, beside the dot (a free side when one is taken); unnamed places get none */}
                    <Layer
                        id="explore-dot-labels"
                        type="symbol"
                        minzoom={NAMES_FROM_ZOOM}
                        filter={['all', categoryFilter, ['!=', ['get', 'name'], '']]}
                        layout={{
                            'text-field': ['get', 'name'],
                            'text-size': 11,
                            'text-font': ['DIN Pro Medium', 'Arial Unicode MS Regular'],
                            'text-variable-anchor': ['left', 'right', 'top', 'bottom'],
                            'text-radial-offset': 0.9,
                            'text-justify': 'auto',
                            'text-max-width': 10,
                        }}
                        paint={{
                            'text-color': dark ? '#e5e7eb' : '#374151',
                            'text-halo-color': dark ? '#111827' : '#ffffff',
                            'text-halo-width': 1.2,
                            'text-opacity': level === 'light' ? 0.6 : 1,
                        }}
                    />
                </Source>
            )}
        </>
    );
}
