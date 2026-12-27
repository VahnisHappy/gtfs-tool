import type { Point } from '../types';
import { createViewStore } from './viewStore';

/** Names on the map from this zoom up; none below */
export const MAP_LABELS_FROM_ZOOM = 14;

/** The stop being dragged and where it is now, so its name follows the marker */
export const stopDrag = createViewStore<{ index: number } & Point>();

/**
 * The stop under the pointer on the map, by stop_id: its name always shows (above the
 * others, at any zoom)
 */
export const stopHover = createViewStore<string>();

/** The names the planned stations get on save (from the planner's naming fields), in order */
export const plannedStationNames = createViewStore<string[]>();

/** Distance from the point to the label, in ems of the 12 px text: clear of the dot */
const OFFSET = { stop: 0.9, selected: 1.2, station: 1.2 } as const;

export type MapLabelProperties = {
    name: string,
    kind: 'stop' | 'station',
    selected: boolean,
    /**
     * Placement order, lower first (wins a collision; the rest hide until zoomed in): 0 the
     * selected or hovered stop, 1 the open or hovered route's stops, 2 the other stops and
     * the stations, 3 faded ones
     */
    sortKey: number,
    offset: number,
    /** Not one of the open trip's stops: drawn faint (set only then) */
    faded?: true,
    /** The stop hovered on the map or in a list: always shown, at any zoom (set only then) */
    hovered?: true,
};

/** The routes-list row hovered or the route or trip open (routeFocus): its stops, and whether the rest fade */
export type LabelFocus = { stopIds: ReadonlySet<string>, fadeStops: boolean };

/**
 * The labels beside the saved stops (their stop_name; the dragged one where
 * it is now, the selected one bold and first) and the planned stations (the
 * names they get on save). Stops and stations without a name get none.
 */
export function mapLabelFeatures(s: {
    stops: { id?: { value: string }, name: { value: string }, lat: number, lng: number }[],
    selectedIndex: number | null,
    drag: ({ index: number } & Point) | null,
    stations: { position: Point }[],
    stationNames: string[] | null,
    /** Its stops' names are placed first; with fadeStops every other name is faded and placed last */
    focus?: LabelFocus | null,
    /** The stop hovered, by stop_id */
    hoveredId?: string | null,
}): GeoJSON.FeatureCollection<GeoJSON.Point, MapLabelProperties> {
    const fadeOthers = !!s.focus?.fadeStops;
    const feature = (point: Point, properties: MapLabelProperties) => ({
        type: 'Feature' as const,
        geometry: { type: 'Point' as const, coordinates: [point.lng, point.lat] },
        properties,
    });
    const stops = s.stops.flatMap((stop, i) => {
        const name = stop.name.value.trim();
        if (!name) return [];
        const id = stop.id?.value ?? '';
        const selected = i === s.selectedIndex;
        const hovered = !!s.hoveredId && id === s.hoveredId;
        const onFocus = !!s.focus?.stopIds.has(id);
        const at = s.drag?.index === i ? s.drag : stop;
        const faded = fadeOthers && !onFocus && !hovered;
        const sortKey = selected || hovered ? 0 : faded ? 3 : onFocus ? 1 : 2;
        return [feature(at, {
            name, kind: 'stop', selected, sortKey, offset: selected ? OFFSET.selected : OFFSET.stop,
            ...(faded ? { faded: true as const } : {}), ...(hovered ? { hovered: true as const } : {}),
        })];
    });
    const stations = s.stations.flatMap((station, i) => {
        const name = s.stationNames?.[i]?.trim();
        const faded = fadeOthers;
        return name ? [feature(station.position, { name, kind: 'station', selected: false, sortKey: faded ? 3 : 2, offset: OFFSET.station, ...(faded ? { faded: true as const } : {}) })] : [];
    });
    return { type: 'FeatureCollection', features: [...stops, ...stations] };
}

/**
 * Where the stop and station dots are, for the names to keep clear of: invisible, but
 * placed before the names (MapLabelsDisplay), so a name never covers a dot
 */
export function labelObstacleFeatures(
    stops: readonly Point[],
    stations: readonly { position: Point }[],
): GeoJSON.FeatureCollection<GeoJSON.Point> {
    const point = (p: Point) => ({ type: 'Feature' as const, geometry: { type: 'Point' as const, coordinates: [p.lng, p.lat] }, properties: {} });
    return { type: 'FeatureCollection', features: [...stops.map(point), ...stations.map(s => point(s.position))] };
}
