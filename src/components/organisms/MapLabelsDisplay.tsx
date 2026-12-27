import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { useSelector } from 'react-redux';
import { Layer, Source, useMap } from 'react-map-gl/mapbox';
import type { ExpressionSpecification, SymbolLayerSpecification } from 'mapbox-gl';
import type { RootState } from '../../store';
import { MAP_LABELS_FROM_ZOOM, labelObstacleFeatures, mapLabelFeatures, plannedStationNames, stopDrag, stopHover } from '../../services/mapLabels';
import { keepLayerOnTop } from '../../services/keepLayerOnTop';
import { FADE_OPACITY, routeFocus, stopHighlight } from '../../services/stopHighlight';
import type { LayerOrderMap } from '../../services/keepLayerOnTop';
import { useMapTheme } from '../../hooks/useMapTheme';

/** The names; the stop and station dots they keep clear of; the hovered stop's name */
const LAYERS = { labels: 'map-labels', obstacles: 'map-label-obstacles', hover: 'map-label-hover' } as const;
/** Bottom to top: Mapbox places the top layer's symbols first, so the hovered name, then the dots, then the names */
const LAYER_ORDER = [LAYERS.labels, LAYERS.obstacles, LAYERS.hover];
/** An invisible square the size of a stop dot (px): the space a name must keep clear of */
const OBSTACLE_IMAGE = 'label-obstacle';
const OBSTACLE_PX = 14;

/** Adds the obstacle's invisible image to the map's style (again after a style change) */
function addObstacleImage(map: mapboxgl.Map) {
    if (map.hasImage(OBSTACLE_IMAGE)) return;
    map.addImage(OBSTACLE_IMAGE, { width: OBSTACLE_PX, height: OBSTACLE_PX, data: new Uint8Array(OBSTACLE_PX * OBSTACLE_PX * 4) });
}

/**
 * Names beside the saved stops and the planned stations, from zoom 14 up, as symbol layers
 * (not the DOM markers), so Mapbox keeps them apart: a name never covers another name or a
 * stop dot. When space is short the less important names hide until zoomed in: the
 * selected or hovered stop first, then the open (or hovered) route's or trip's stops, then
 * the rest (sortKey). The stop hovered on the map or in a list always shows its name, at
 * any zoom. Kept the top layers (keepLayerOnTop): placed first, they win collisions with
 * the POI names (and the base map's), which give way.
 */
export default function MapLabelsDisplay() {
    const stops = useSelector((state: RootState) => state.stopState.data);
    const selectedIndex = useSelector((state: RootState) => state.stopState.selectedIndex);
    const editingIndex = useSelector((state: RootState) =>
        state.appState.isStopDetailOpen ? state.appState.selectedStop?.stopIndex ?? null : null);
    const stations = useSelector((state: RootState) => state.appState.plannedStations);
    const colors = useMapTheme().label;
    const drag = useSyncExternalStore(stopDrag.subscribe, stopDrag.get);
    const stationNames = useSyncExternalStore(plannedStationNames.subscribe, plannedStationNames.get);
    const focus = useSyncExternalStore(routeFocus.subscribe, routeFocus.get);
    const mapHover = useSyncExternalStore(stopHover.subscribe, stopHover.get);
    const listHover = useSyncExternalStore(stopHighlight.subscribe, stopHighlight.get);
    const hoveredId = mapHover ?? listHover;

    const data = useMemo(() => mapLabelFeatures({
        stops,
        selectedIndex: editingIndex ?? selectedIndex ?? null,
        drag,
        stations,
        stationNames,
        focus,
        hoveredId,
    }), [stops, editingIndex, selectedIndex, drag, stations, stationNames, focus, hoveredId]);
    const obstacles = useMemo(() => labelObstacleFeatures(stops, stations), [stops, stations]);

    // Layers added later (the planner's POIs and stations, a new map style) go on top: bring the
    // labels back above them, only once the style has loaded. The obstacle image, again after a style change.
    const { current: mapRef } = useMap();
    useEffect(() => {
        const map = mapRef?.getMap();
        if (!map) return;
        const onMissing = (e: { id: string }) => { if (e.id === OBSTACLE_IMAGE) addObstacleImage(map); };
        map.on('styleimagemissing', onMissing);
        if (map.isStyleLoaded()) addObstacleImage(map);
        const stopKeeping = keepLayerOnTop(map as unknown as LayerOrderMap, LAYER_ORDER);
        return () => { map.off('styleimagemissing', onMissing); stopKeeping(); };
    }, [mapRef]);

    const text: SymbolLayerSpecification['layout'] = {
        'text-field': ['get', 'name'],
        // text-xs; medium, the selected stop bold
        'text-size': 12,
        'text-font': ['case', ['get', 'selected'],
            ['literal', ['DIN Pro Bold', 'Arial Unicode MS Bold']],
            ['literal', ['DIN Pro Medium', 'Arial Unicode MS Regular']]],
        // Beside the point, on whichever side is free
        'text-variable-anchor': ['left', 'right'],
        'text-radial-offset': ['get', 'offset'],
        'text-justify': 'auto',
        'text-max-width': 12,
    };
    const paint: SymbolLayerSpecification['paint'] = {
        'text-color': colors.text,
        'text-halo-color': colors.halo,
        'text-halo-width': 1.5,
        'text-halo-blur': 0.5,
        // While a trip is open, the other stops' names fade with their markers
        'text-opacity': ['case', ['coalesce', ['get', 'faded'], false], FADE_OPACITY, 1],
    };
    const hovered: ExpressionSpecification = ['coalesce', ['get', 'hovered'], false];

    return (
        <>
            <Source id="map-labels" type="geojson" data={data}>
                <Layer
                    id={LAYERS.labels}
                    type="symbol"
                    minzoom={MAP_LABELS_FROM_ZOOM}
                    filter={['!', hovered]}
                    layout={{ ...text, 'symbol-sort-key': ['get', 'sortKey'], 'text-allow-overlap': false, 'text-ignore-placement': false }}
                    paint={paint}
                />
            </Source>
            <Source id="map-label-obstacles" type="geojson" data={obstacles}>
                <Layer
                    id={LAYERS.obstacles}
                    type="symbol"
                    minzoom={MAP_LABELS_FROM_ZOOM}
                    // Always placed, and the names placed after it keep clear of it
                    layout={{ 'icon-image': OBSTACLE_IMAGE, 'icon-allow-overlap': true, 'icon-ignore-placement': false, 'icon-padding': 0 }}
                />
            </Source>
            {/* The names' own source; added after the obstacles, so above them */}
            <Layer
                id={LAYERS.hover}
                source="map-labels"
                type="symbol"
                filter={hovered}
                // Always shown; the other names keep clear of it
                layout={{ ...text, 'text-allow-overlap': true, 'text-ignore-placement': false }}
                paint={paint}
            />
        </>
    );
}
