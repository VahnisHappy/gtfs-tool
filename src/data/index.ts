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
    { index: 2, key: 'tues', label: 'tues' },
    { index: 3, key: 'wed', label: 'wed' },
    { index: 4, key: 'thurs', label: 'thurs' },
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

/**
 * POI categories: the amenity groups of the OSM wiki's Map features page
 * (https://wiki.openstreetmap.org/wiki/Map_features#Amenity). Which OSM tags
 * belong to each is in OSM_TAG_TO_CATEGORY (services/poiSearch.ts).
 */
export const poi_categories = [
    {
        id: 'sustenance', label: 'sustenance', color: '#e76f51', weight: 1.0,
        icon: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" viewBox="0 0 256 256"><path d="M72,88V40a8,8,0,0,1,16,0V88a8,8,0,0,1-16,0Zm48-8V40a8,8,0,0,0-16,0V80a8,8,0,0,0,16,0Zm80-40a8,8,0,0,0-8,8v60.69A32,32,0,0,0,168,140v76a8,8,0,0,0,16,0V140a16,16,0,0,1,12-15.49V48A8,8,0,0,0,200,40ZM148.05,104H40a8,8,0,0,0-8,8,60.07,60.07,0,0,0,52,59.47V216a8,8,0,0,0,16,0V171.47A60.07,60.07,0,0,0,152.06,112,8,8,0,0,0,148.05,104Z"/></svg>',
    },
    {
        id: 'education', label: 'education', color: '#219ebc', weight: 1.0,
        icon: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" viewBox="0 0 256 256"><path d="M248,208h-8V128a16,16,0,0,0-16-16H168V48a16,16,0,0,0-16-16H56A16,16,0,0,0,40,48V208H32a8,8,0,0,0,0,16H248a8,8,0,0,0,0-16Zm-24-80v80H168V128ZM56,48h96V208H136V160a8,8,0,0,0-8-8H80a8,8,0,0,0-8,8v48H56Zm64,160H88V168h32ZM72,96a8,8,0,0,1,8-8H96V72a8,8,0,0,1,16,0V88h16a8,8,0,0,1,0,16H112v16a8,8,0,0,1-16,0V104H80A8,8,0,0,1,72,96Z"/></svg>',
    },
    {
        id: 'transportation', label: 'transportation', color: '#ffd60a', weight: 1.0,
        icon: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" viewBox="0 0 256 256"><path d="M184,48H72A32,32,0,0,0,40,80v96a32,32,0,0,0,32,32H80L64,224a8,8,0,0,0,16,0l18.67-16h58.66L176,224a8,8,0,0,0,16,0l-16-16h8a32,32,0,0,0,32-32V80A32,32,0,0,0,184,48Zm16,128a16,16,0,0,1-16,16H72a16,16,0,0,1-16-16V80A16,16,0,0,1,72,64H184a16,16,0,0,1,16,16Zm-16-48a8,8,0,0,1-8,8H80a8,8,0,0,1,0-16h96A8,8,0,0,1,184,128ZM80,160a12,12,0,1,1,12,12A12,12,0,0,1,80,160Zm72,0a12,12,0,1,1,12,12A12,12,0,0,1,152,160Z"/></svg>',
    },
    {
        id: 'financial', label: 'financial', color: '#2a9d8f', weight: 1.0,
        icon: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" viewBox="0 0 256 256"><path d="M128,24,24,80V96H232V80ZM40,112H64v80H40Zm48,0h24v80H88Zm56,0h24v80H144Zm48,0h24v80H192ZM24,208H232v24H24Z"/></svg>',
    },
    {
        id: 'healthcare', label: 'healthcare', color: '#80b918', weight: 1.0,
        icon: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" viewBox="0 0 256 256"><path d="M216,64H176V56a24,24,0,0,0-24-24H104A24,24,0,0,0,80,56v8H40A16,16,0,0,0,24,80V208a16,16,0,0,0,16,16H216a16,16,0,0,0,16-16V80A16,16,0,0,0,216,64ZM96,56a8,8,0,0,1,8-8h48a8,8,0,0,1,8,8v8H96ZM216,208H40V80H216V208Zm-72-64H152V136a8,8,0,0,0-16,0v8H128V136a8,8,0,0,0-16,0v8H104a8,8,0,0,0,0,16h8v8a8,8,0,0,0,16,0V160h8v8a8,8,0,0,0,16,0V160h8a8,8,0,0,0,0-16Z"/></svg>',
    },
    {
        id: 'entertainment', label: 'entertainment, arts & culture', color: '#6d28d9', weight: 1.0,
        icon: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" viewBox="0 0 256 256"><path d="M128,24l31,67,73,8-55,49,16,72-65-37-65,37,16-72L24,99l73-8Z"/></svg>',
    },
    {
        id: 'public service', label: 'public service', color: '#607D8B', weight: 1.0,
        icon: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" viewBox="0 0 256 256"><path d="M248,208H232V96a8,8,0,0,0-8-8H160V40a8,8,0,0,0-8-8H32a8,8,0,0,0-8,8V208H8a8,8,0,0,0,0,16H248a8,8,0,0,0,0-16ZM40,48H144V208H120V160a8,8,0,0,0-8-8H72a8,8,0,0,0-8,8v48H40Zm80,160H80V168h40Zm96,0H160V104h56ZM72,80a8,8,0,0,1,8-8H96a8,8,0,0,1,0,16H80A8,8,0,0,1,72,80Zm48,0a8,8,0,0,1,8-8h16a8,8,0,0,1,0,16H128A8,8,0,0,1,120,80ZM72,120a8,8,0,0,1,8-8H96a8,8,0,0,1,0,16H80A8,8,0,0,1,72,120Zm48,0a8,8,0,0,1,8-8h16a8,8,0,0,1,0,16H128A8,8,0,0,1,120,120Z"/></svg>',
    },
];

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
