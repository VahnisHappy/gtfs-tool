import { useEffect, useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import { Source, Layer, Popup, useMap } from 'react-map-gl/mapbox';
import type { MapMouseEvent } from 'mapbox-gl';
import type { RootState } from '../../store';
import { DARK_MAP_STYLE } from '../../data';
import { POI_CATEGORIES } from '../../services/poiSearch';
import AreaDrawLayer from './AreaDrawLayer';
import { exploreDisplayLevel } from '../../services/exploreDisplay';
import { selectExploreHexagons } from '../../store/selectors/exploreHexagons';

/** From this zoom on, the hexagons give way to one coloured dot per place, with its name */
const DOTS_FROM_ZOOM = 16;
const HEX_FILL_LAYER = 'explore-hex-fill';
const HEX_FILL_OPACITY = { full: 0.6, light: 0.3 } as const;

/** A hexagon under the pointer, or clicked (pinned until the next click) */
type HexPick = { id: string, lng: number, lat: number };

/**
 * The explored area (planner step "explore"): its dashed outline and the places
 * of the chosen categories, as a hexagon grid coloured by places per hexagon
 * or, close up, as named dots. Display only: it never feeds the optimizer.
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
    const hexagons = useSelector(selectExploreHexagons);

    const level = exploreDisplayLevel({
        isOpen, exploreStep,
        pickingRoute: pointA !== null || pointB !== null || mode === 'pickA' || mode === 'pickB',
        routeReady: importedRoute !== null || routeReview === 'accepted',
    });
    const showGrid = level !== 'hidden' && exploreStep === 'drawn' && pois.length > 0;

    const dotGeoJSON = useMemo(() => ({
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

    // ── Hover or click a hexagon: its places, in total and per category ──
    const { current: map } = useMap();
    const [hovered, setHovered] = useState<HexPick | null>(null);
    const [pinned, setPinned] = useState<HexPick | null>(null);
    useEffect(() => {
        if (!map || !showGrid) return;
        const pick = (e: MapMouseEvent): HexPick | null => {
            const id = e.features?.[0]?.properties?.id;
            return typeof id === 'string' ? { id, lng: e.lngLat.lng, lat: e.lngLat.lat } : null;
        };
        const onMove = (e: MapMouseEvent) => {
            map.getCanvas().style.cursor = 'pointer';
            setHovered(pick(e));
        };
        const onLeave = () => {
            map.getCanvas().style.cursor = '';
            setHovered(null);
        };
        const onHexClick = (e: MapMouseEvent) => setPinned(pick(e));
        // A click off the grid unpins (the hexagon click itself pins again)
        const onAnyClick = (e: MapMouseEvent) => {
            if (map.queryRenderedFeatures(e.point, { layers: [HEX_FILL_LAYER] }).length === 0) setPinned(null);
        };
        map.on('mousemove', HEX_FILL_LAYER, onMove);
        map.on('mouseleave', HEX_FILL_LAYER, onLeave);
        map.on('click', HEX_FILL_LAYER, onHexClick);
        map.on('click', onAnyClick);
        return () => {
            map.off('mousemove', HEX_FILL_LAYER, onMove);
            map.off('mouseleave', HEX_FILL_LAYER, onLeave);
            map.off('click', HEX_FILL_LAYER, onHexClick);
            map.off('click', onAnyClick);
            map.getCanvas().style.cursor = '';
        };
    }, [map, showGrid]);

    const shownPick = showGrid ? pinned ?? hovered : null;
    const shownCell = shownPick ? hexagons.cells.get(shownPick.id) : undefined;

    if (level === 'hidden') return null;

    const drawing = exploreStep === 'drawing';
    const categoryFilter = ['in', ['get', 'category'], ['literal', categories]];
    const fillOpacity = level === 'light' ? HEX_FILL_OPACITY.light : HEX_FILL_OPACITY.full;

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

            {showGrid && (
                <Source id="explore-hexagons" type="geojson" data={hexagons.geojson}>
                    <Layer
                        id={HEX_FILL_LAYER}
                        type="fill"
                        maxzoom={DOTS_FROM_ZOOM}
                        paint={{ 'fill-color': ['get', 'color'], 'fill-opacity': fillOpacity }}
                    />
                    <Layer
                        id="explore-hex-outline"
                        type="line"
                        maxzoom={DOTS_FROM_ZOOM}
                        paint={{
                            'line-color': '#ffffff',
                            'line-width': 0.5,
                            'line-opacity': dark ? 0.35 : 0.8,
                        }}
                    />
                </Source>
            )}

            {showGrid && (
                <Source id="explore-pois" type="geojson" data={dotGeoJSON}>
                    <Layer
                        id="explore-dots"
                        type="circle"
                        minzoom={DOTS_FROM_ZOOM}
                        filter={categoryFilter}
                        paint={{
                            'circle-radius': 5,
                            'circle-color': ['get', 'color'],
                            'circle-stroke-color': dark ? '#111827' : '#ffffff',
                            'circle-stroke-width': 1.5,
                            'circle-opacity': level === 'light' ? 0.6 : 0.9,
                        }}
                    />
                    {/* Names: unnamed places have none; a label that would cover another moves
                        to a free side of its dot, or is left out */}
                    <Layer
                        id="explore-dot-labels"
                        type="symbol"
                        minzoom={DOTS_FROM_ZOOM}
                        filter={['all', categoryFilter, ['!=', ['get', 'name'], '']]}
                        layout={{
                            'text-field': ['get', 'name'],
                            'text-size': 11,
                            'text-font': ['DIN Pro Medium', 'Arial Unicode MS Regular'],
                            'text-variable-anchor': ['top', 'bottom', 'left', 'right'],
                            'text-radial-offset': 0.8,
                            'text-justify': 'auto',
                            'text-max-width': 10,
                        }}
                        paint={{
                            'text-color': dark ? '#e5e7eb' : '#374151',
                            'text-halo-color': dark ? '#111827' : '#ffffff',
                            'text-halo-width': 1.2,
                            'text-opacity': level === 'light' ? 0.7 : 1,
                        }}
                    />
                </Source>
            )}

            {shownPick && shownCell && (
                <Popup
                    longitude={shownPick.lng}
                    latitude={shownPick.lat}
                    closeButton={false}
                    closeOnClick={false}
                    anchor="bottom"
                    offset={8}
                    maxWidth="220px"
                >
                    <div className="ink-popup text-xs">
                        <p className="mb-1 font-semibold">
                            {shownCell.total} place{shownCell.total !== 1 ? 's' : ''} in this hexagon
                        </p>
                        <ul className="space-y-0.5">
                            {Object.entries(shownCell.byCategory)
                                .sort((a, b) => b[1] - a[1])
                                .map(([category, count]) => {
                                    const cat = POI_CATEGORIES.find(c => c.id === category);
                                    return (
                                        <li key={category} className="flex items-center gap-1.5">
                                            <svg aria-hidden="true" viewBox="0 0 10 10" className="size-2 shrink-0">
                                                <circle cx="5" cy="5" r="5" fill={cat?.color ?? '#999999'} />
                                            </svg>
                                            <span className="flex-1">{cat?.label ?? category}</span>
                                            <span className="tabular-nums">{count}</span>
                                        </li>
                                    );
                                })}
                        </ul>
                    </div>
                </Popup>
            )}
        </>
    );
}
