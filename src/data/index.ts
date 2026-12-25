export const sidebarContent = ['stops', 'routes', 'calendar', 'trips', 'exportGTFS']
export const modes = ['view', 'mark', 'draw', 'drag', 'new', 'pickA', 'pickB', 'addVia', 'area']
/**
 * The planner's drawing modes (scan area vertices, point A, point B, a via point): a click on
 * the map places one there, a click on a stop too (the stop isn't selected), and stops can't be dragged
 */
export const PLANNER_DRAWING_MODES: readonly string[] = ['area', 'pickA', 'pickB', 'addVia'];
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

export const poi_categories: PoiCategory[] = [
    { id: 'sustenance', label: 'sustenance', color: '#e76f51' },
    { id: 'education', label: 'education', color: '#b07d00', darkColor: '#ffd60a' },
    { id: 'transportation', label: 'transportation', color: '#219ebc' },
    { id: 'financial', label: 'financial', color: '#2a9d8f' },
    { id: 'healthcare', label: 'healthcare', color: '#5f8f0f', darkColor: '#80b918' },
    { id: 'entertainment', label: 'entertainment, arts & culture', color: '#BE185D', darkColor: '#f472b6' },
    { id: 'public service', label: 'public service', color: '#607D8B' },
];

export const UNKNOWN_POI_COLOR = '#999999';


export const MAP_STYLES = [
    { id: 'mapbox://styles/mapbox/streets-v12', label: 'streets' },
    { id: 'mapbox://styles/mapbox/light-v11', label: 'light', },
    { id: 'mapbox://styles/mapbox/dark-v11', label: 'dark' },
] as const;
