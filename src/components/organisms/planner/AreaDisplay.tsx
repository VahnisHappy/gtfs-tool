import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import { Source, Layer } from 'react-map-gl/mapbox';
import type { ExpressionSpecification } from 'mapbox-gl';
import type { RootState } from '../../../store';
import { poiColorExpression } from '../../../services/planner/poiCategories';
import AreaDrawLayer from './AreaDrawLayer';
import { areaDotsVisible } from '../../../services/planner/areaDisplay';
import { filterPOIsNearPath } from '../../../services/routeArea';
import { poiKey } from '../../../factory';
import { SCAN_CORRIDOR_METERS } from '../../../services/planner/scanArea';
import { useCorridorPath } from '../../../hooks/useCorridorPath';
import { useIsDarkMap, useMapTheme } from '../../../hooks/useMapTheme';
import { PALETTE } from '../../../theme/colors';

/** From this zoom on, each dot gets its place's name beside it */
const NAMES_FROM_ZOOM = 16;
/** Dot opacity inside the corridor (or before there is one), and outside it */
const DOT_OPACITY = { full: 0.9, light: 0.3 } as const;

/**
 * The planner's area (step 1) on the map: its outline and its POIs as dots
 * in their category colours, only the chosen categories. From the route step
 * on, the dots outside the effective zone (the 700 m corridor inside the
 * area) are lighter: they don't count.
 */
export default function AreaDisplay() {
    const isOpen = useSelector((state: RootState) => state.appState.isPolygonPanelOpen);
    const areaStep = useSelector((state: RootState) => state.appState.areaStep);
    const vertices = useSelector((state: RootState) => state.appState.areaVertices);
    const pois = useSelector((state: RootState) => state.appState.areaPOIs);
    const categories = useSelector((state: RootState) => state.appState.areaCategories);
    const dark = useIsDarkMap();
    const { label } = useMapTheme();
    const corridorPath = useCorridorPath();

    const poiGeoJSON = useMemo(() => {
        const inCorridor = corridorPath ? new Set(filterPOIsNearPath(pois, corridorPath, SCAN_CORRIDOR_METERS).map(poiKey)) : null;
        return {
            type: 'FeatureCollection' as const,
            features: pois.map(poi => ({
                type: 'Feature' as const,
                geometry: { type: 'Point' as const, coordinates: poi.coordinates },
                properties: {
                    name: poi.name,
                    category: poi.categoryLabel,
                    inCorridor: inCorridor ? inCorridor.has(poiKey(poi)) : true,
                },
            })),
        };
    }, [pois, corridorPath]);

    if (!areaDotsVisible({ isOpen, areaStep })) return null;

    const drawing = areaStep === 'drawing';
    const categoryFilter = ['in', ['get', 'category'], ['literal', categories]];
    const opacity: ExpressionSpecification = ['case', ['get', 'inCorridor'], DOT_OPACITY.full, DOT_OPACITY.light];

    return (
        <>
            <AreaDrawLayer
                id="planner-area"
                vertices={vertices}
                closed={!drawing}
                dashed
                fillOpacity={{ closed: 0, open: 0.1 }}
                showVerticesWhenClosed={false}
            />

            {!drawing && pois.length > 0 && (
                <Source id="area-pois" type="geojson" data={poiGeoJSON}>
                    <Layer
                        id="area-dots"
                        type="circle"
                        filter={categoryFilter}
                        paint={{
                            // ~3 px at zoom 12 up to ~7 px at zoom 17
                            'circle-radius': ['interpolate', ['linear'], ['zoom'], 12, 3, 17, 7],
                            'circle-color': poiColorExpression(dark),
                            'circle-opacity': opacity,
                            // A thin white rim keeps overlapping dots apart
                            'circle-stroke-color': PALETTE.white,
                            'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 12, 0.5, 17, 1.5],
                            'circle-stroke-opacity': opacity,
                        }}
                    />
                    {/* Names close up, beside the dot (a free side when one is taken); unnamed places get none */}
                    <Layer
                        id="area-dot-labels"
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
                            'text-color': label.text,
                            'text-halo-color': label.halo,
                            'text-halo-width': 1.2,
                            'text-opacity': ['case', ['get', 'inCorridor'], 1, 0.5],
                        }}
                    />
                </Source>
            )}
        </>
    );
}
