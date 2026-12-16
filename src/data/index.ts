export const sidebarContent = ['stops', 'routes', 'calendar', 'trips', 'exportGTFS']
export const modes = ['view', 'mark', 'draw', 'drag', 'new', 'pickA', 'pickB', 'addVia', 'area']
/**
 * GTFS route_type codes with their display labels (lowercase). Only the label is
 * shown; the numeric code is what is stored, sent to the backend and exported.
 */
export const routeTypeOptions = [
    { value: 0, label: 'tram, streetcar, light rail' },
    { value: 1, label: 'subway, metro' },
    { value: 2, label: 'rail' },
    { value: 3, label: 'bus' },
    { value: 4, label: 'ferry' },
    { value: 5, label: 'cable tram' },
    { value: 6, label: 'aerial lift' },
    { value: 7, label: 'funicular' },
];

export const days = [
    { index: 0, key: 'sun', label: 'sun' },
    { index: 1, key: 'mon', label: 'mon' },
    { index: 2, key: 'tues', label: 'tue' },
    { index: 3, key: 'wed', label: 'wed' },
    { index: 4, key: 'thurs', label: 'thu' },
    { index: 5, key: 'fri', label: 'fri' },
    { index: 6, key: 'sat', label: 'sat' }
] as const

export const exceptionDate = [
    { index: 1, label: 'added service' },
    { index: 2, label: 'removed service' }
]

export const locationTypeOption = [
    { value: `0`, label: 'stop' },
    { value: `1`, label: 'station' },
    { value: `2`, label: 'entrance/exit' },
    { value: `3`, label: 'generic node' },
    { value: `4`, label: 'boarding area' }
]

export const timezoneOptions = Intl.supportedValuesOf('timeZone').map((tz) => {
    const offset = new Intl.DateTimeFormat('en', { timeZone: tz, timeZoneName: 'shortOffset' })
        .formatToParts(new Date())
        .find((p) => p.type === 'timeZoneName')?.value ?? '';
    return { value: tz, label: `${tz} (${offset})` };
})

export const wheelchairBoardingOptions = [
    { value: '0', label: 'No information' },
    { value: '1', label: 'Some accessible' },
    { value: '2', label: 'Not possible' },
]

export const stopAccessOptions = [
    { value: '0', label: 'public access' },
    { value: '1', label: 'restricted access' },
    { value: '2', label: 'staff only' },
]

export type PoiCategory = {
    /** Stored on every POI (categoryLabel) and in the frozen batch snapshots: never rename */
    id: string,
    label: string,
    /** At least 3:1 contrast on white (tested) */
    color: string,
    /** Color in the dark theme, only where it differs from `color` */
    darkColor?: string,
};

/**
 * POI categories: the amenity groups of the OSM wiki's Map features page
 * (https://wiki.openstreetmap.org/wiki/Map_features#Amenity). Which OSM tags
 * belong to each is in OSM_TAG_TO_CATEGORY (services/poiSearch.ts).
 *
 * The only place for a category's label and colors: the map dots, chips and
 * lists read them through services/poiCategories.ts.
 *
 * Categories have no weight here: the planner's priority factor φ(c) for starred
 * categories is applied in services/stationPlannerCore.ts (priorityPhi).
 */
export const poi_categories: PoiCategory[] = [
    { id: 'sustenance', label: 'sustenance', color: '#e76f51' },
    { id: 'education', label: 'education', color: '#219ebc' },
    { id: 'transportation', label: 'transportation', color: '#b07d00', darkColor: '#ffd60a' },
    { id: 'financial', label: 'financial', color: '#2a9d8f' },
    { id: 'healthcare', label: 'healthcare', color: '#5f8f0f', darkColor: '#80b918' },
    { id: 'entertainment', label: 'entertainment, arts & culture', color: '#6d28d9', darkColor: '#a78bfa' },
    { id: 'public service', label: 'public service', color: '#607D8B' },
];

/** Color of a POI whose category is not in poi_categories */
export const UNKNOWN_POI_COLOR = '#999999';

/** The dark map style: choosing it switches the UI theme to dark (the `dark` class, App.tsx) */
export const DARK_MAP_STYLE = 'mapbox://styles/mapbox/dark-v11';

/** Map styles of the style switcher (MapDisplay) */
export const MAP_STYLES = [
    { id: 'mapbox://styles/mapbox/streets-v12', label: 'streets' },
    { id: 'mapbox://styles/mapbox/light-v11', label: 'light', },
    { id: DARK_MAP_STYLE, label: 'dark' },
] as const;

// mode mark will map to new stop in stop state

/** Stop and station names on the map: dark text on a light halo, or the reverse on the dark style */
export const MAP_LABEL_STYLE = {
    light: { text: '#111827', halo: '#ffffff' },
    dark: { text: '#f3f4f6', halo: '#111827' },
} as const;

/** Colors of the station-plan map layers, shared by StationPlanDisplay and RouteLegend */
export const ROUTE_LAYER_STYLE = {
    importedLine: '#374151',
    buffer: '#00A8E8',
    realStopStroke: '#111827',
    modelStop: '#00A8E8',
} as const;
