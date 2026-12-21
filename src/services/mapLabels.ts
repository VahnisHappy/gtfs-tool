import type { Point } from '../types';
import { createViewStore } from './viewStore';

/** Names on the map from this zoom up; none below */
export const MAP_LABELS_FROM_ZOOM = 14;

/** The stop being dragged and where it is now, so its name follows the marker */
export const stopDrag = createViewStore<{ index: number } & Point>();

/** The names the planned stations get on save (from the planner's naming fields), in order */
export const plannedStationNames = createViewStore<string[]>();

/** Distance from the point to the label, in ems of the 12 px text: clear of the dot */
const OFFSET = { stop: 0.9, selected: 1.2, station: 1.2 } as const;

export type MapLabelProperties = {
    name: string,
    kind: 'stop' | 'station',
    selected: boolean,
    /** Placement order: lower is placed first (wins a collision) */
    sortKey: number,
    offset: number,
};

/**
 * The labels beside the saved stops (their stop_name; the dragged one where
 * it is now, the selected one bold and first) and the planned stations (the
 * names they get on save). Stops and stations without a name get none.
 */
export function mapLabelFeatures(s: {
    stops: { name: { value: string }, lat: number, lng: number }[],
    selectedIndex: number | null,
    drag: ({ index: number } & Point) | null,
    stations: { position: Point }[],
    stationNames: string[] | null,
}): GeoJSON.FeatureCollection<GeoJSON.Point, MapLabelProperties> {
    const feature = (point: Point, properties: MapLabelProperties) => ({
        type: 'Feature' as const,
        geometry: { type: 'Point' as const, coordinates: [point.lng, point.lat] },
        properties,
    });
    const stops = s.stops.flatMap((stop, i) => {
        const name = stop.name.value.trim();
        if (!name) return [];
        const selected = i === s.selectedIndex;
        const at = s.drag?.index === i ? s.drag : stop;
        return [feature(at, { name, kind: 'stop', selected, sortKey: selected ? 0 : 1, offset: selected ? OFFSET.selected : OFFSET.stop })];
    });
    const stations = s.stations.flatMap((station, i) => {
        const name = s.stationNames?.[i]?.trim();
        return name ? [feature(station.position, { name, kind: 'station', selected: false, sortKey: 2, offset: OFFSET.station })] : [];
    });
    return { type: 'FeatureCollection', features: [...stops, ...stations] };
}
