import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { useSelector } from 'react-redux';
import { Layer, Source, useMap } from 'react-map-gl/mapbox';
import type { RootState } from '../../store';
import { MAP_LABELS_FROM_ZOOM, mapLabelFeatures, plannedStationNames, stopDrag } from '../../services/mapLabels';
import { keepLayerOnTop } from '../../services/keepLayerOnTop';
import { TRIP_FADE_OPACITY, tripFocus } from '../../services/stopHighlight';
import type { LayerOrderMap } from '../../services/keepLayerOnTop';
import { useMapTheme } from '../../hooks/useMapTheme';

const LAYER_ID = 'map-labels';

/**
 * Names beside the saved stops and the planned stations, from zoom 14 up. One
 * symbol layer (not the DOM markers), so labels that would overlap are
 * dropped. It's kept the top layer (keepLayerOnTop): placed first, it wins
 * collisions with the POI names (and the base map's), which give way.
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
    const focus = useSyncExternalStore(tripFocus.subscribe, tripFocus.get);

    const data = useMemo(() => mapLabelFeatures({
        stops,
        selectedIndex: editingIndex ?? selectedIndex ?? null,
        drag,
        stations,
        stationNames,
        focusStopIds: focus?.stopIds ?? null,
    }), [stops, editingIndex, selectedIndex, drag, stations, stationNames, focus]);

    // Layers added later (the planner's POIs and stations, a new map style) go on top: bring the
    // labels back above them, only once the style has loaded
    const { current: mapRef } = useMap();
    useEffect(() => {
        const map = mapRef?.getMap();
        if (!map) return;
        return keepLayerOnTop(map as unknown as LayerOrderMap, LAYER_ID);
    }, [mapRef]);

    return (
        <Source id="map-labels" type="geojson" data={data}>
            <Layer
                id={LAYER_ID}
                type="symbol"
                minzoom={MAP_LABELS_FROM_ZOOM}
                layout={{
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
                    'symbol-sort-key': ['get', 'sortKey'],
                    'text-allow-overlap': false,
                    'text-ignore-placement': false,
                }}
                paint={{
                    'text-color': colors.text,
                    'text-halo-color': colors.halo,
                    'text-halo-width': 1.5,
                    'text-halo-blur': 0.5,
                    // While a trip is open, the other stops' names fade with their markers
                    'text-opacity': ['case', ['coalesce', ['get', 'faded'], false], TRIP_FADE_OPACITY, 1],
                }}
            />
        </Source>
    );
}
