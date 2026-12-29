import type { Stop, Content, Route, Mode, Field, Bounds, Calendar, Trip, Point, PlannedStation, POI, ImportedRoute, RouteOption, RouteReview } from "../../types";
import type { ViewState } from "react-map-gl/mapbox";

export type CoverageEntry = {
    category: string;
    total: number;
    covered: number;
    coverageRate: number;
    isPriority: boolean;
};

/**
 * An item open in its panel. Editing, it's the full item; new, it holds only
 * what's known so far (a new stop its free id and, once placed, its position;
 * a new route its index; a new calendar or trip nothing), so every field must
 * be read null-safe.
 */
export type OpenedItem<T, Index extends string> =
    | (T & { mode: 'edit' } & { [K in Index]?: number })
    | (Partial<T> & { mode: 'new' } & { [K in Index]?: number });

/** A new stop has no position until it's placed on the map */
export type OpenedStop =
    | (Stop & { mode: 'edit', stopIndex?: number })
    | (Partial<Omit<Stop, 'lat' | 'lng'>> & { mode: 'new', stopIndex?: number, lat?: number | null, lng?: number | null });

export type AppState = {
    content: Content
    isStopDetailOpen: boolean;
    isRouteDetailOpen?: boolean;
    isCalendarDetailOpen?: boolean;
    isTripDetailOpen?: boolean;
    selectedStop: OpenedStop | null;
    selectedRoute: OpenedItem<Route, 'routeIndex'> | null;
    selectedCalendar: OpenedItem<Calendar, 'calendarIndex'> | null;
    selectedTrip: OpenedItem<Trip, 'tripIndex'> | null;
    mode: Mode;
    isPolygonPanelOpen: boolean;
    stationPlanPointA: Point | null;
    stationPlanPointB: Point | null;
    stationCount: number;
    plannedStations: PlannedStation[];
    stationPlanRoutePath: Point[];
    coverageReport: CoverageEntry[];
    priorityCategoryIds: string[];
    /** Real route the planner follows instead of a routed A→B path */
    importedRoute: ImportedRoute | null;
    /** A→B route suggestions (OSRM main route + alternatives) */
    routeOptions: RouteOption[];
    selectedRouteOption: number;
    /** Via points of an adjusted route, in travel order */
    viaPoints: Point[];
    /** Planning is allowed only once the route is 'accepted' */
    routeReview: RouteReview;
    /**
     * The accepted route (or an imported shape) the 700 m corridor is built
     * around: set on acceptance, cleared when the route changes. Re-setting the
     * drawn path (after planning) doesn't touch it.
     */
    scanRoute: Point[] | null;
    /**
     * Step 1, the planner's area: 'pending' (not drawn), 'drawing', 'drawn'
     * (finished; its POIs are scanned once)
     */
    areaStep: AreaStep;
    areaVertices: Point[];
    /** The area's complete (never truncated) POIs, de-duplicated by (OSM type, id) */
    areaPOIs: POI[];
    /** areaPOIs holds the complete scan of the current area */
    areaLoaded: boolean;
    /** The POI categories that count (selected chips; also the dots shown on the map) */
    areaCategories: string[];
    /** A saved route change left trips on its old stops: what "update trips" offers (RouteTripsUpdate) */
    tripsUpdateOffer: TripsUpdateOffer | null;
}

export type TripsUpdateOffer = {
    routeId: string;
    /** The trips that had exactly the old stops: "update trips" gives them the route's new ones */
    tripIds: string[];
    /** The affected trips with their own stops (a short run, a loop): marked, to check one by one */
    ownStops: number;
    /** The affected trips that run the other way: never updated together (the route's order would turn them around); marked, to check one by one */
    otherDirection?: number;
    /** Set once the update is done (how many trips it updated) */
    updated?: number;
};

export type AreaStep = 'pending' | 'drawing' | 'drawn';

export type StopState = {
    data: Stop[],
    selectedIndex: number | null
}

export type LoadKind = 'stops' | 'routes' | 'calendars' | 'trips';

/** How loading each kind of a project's data went (until 'loaded', an empty list doesn't mean there is none) */
export type LoadState = Record<LoadKind, {
    /** The project the rest is about */
    agencyId: string | null,
    status: 'idle' | 'loading' | 'loaded' | 'failed',
    /** Why the last load failed; kept while retrying */
    error: string | null,
    /** Goes up with each retry */
    request: number,
}>

export type RouteState = {
    /** Saved routes only (the lists and their counts) */
    data: Route[],
    currentRoute: Route | null;
    /** A new route being created: kept apart from data until it's saved */
    draft?: Route | null;
}

export type CalendarState = {
    data: Calendar[]
}

export type TripState = {
    data: Trip[],
}

export type MapState = {
    accessToken: string,
    mapStyle: string,
    location: Field<string>,
    bounds?: Bounds,
    viewState?: Partial<ViewState>,
    flyTo?: { lat: number, lng: number, zoom?: number } | null
}

export type LocationState = {
    location: Field<string>
}

