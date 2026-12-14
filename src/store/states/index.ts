import type { Stop, Content, Route, Mode, Field, Bounds, Calendar, Trip, Point, PlannedStation, POI, ImportedRoute, RouteOption, RouteReview } from "../../types";
import type { ViewState } from "react-map-gl/mapbox";

export type CoverageEntry = {
    category: string;
    total: number;
    covered: number;
    coverageRate: number;
    isPriority: boolean;
};

export type AppState = {
    content: Content
    isStopDetailOpen: boolean;
    isRouteDetailOpen?: boolean;
    isCalendarDetailOpen?: boolean;
    isTripDetailOpen?: boolean;
    selectedStop: (Stop & { mode: 'new' | 'edit'; stopIndex?: number }) | null;
    selectedRoute: (Route & { mode: 'new' | 'edit'; routeIndex?: number }) | null;
    selectedCalendar: (Calendar & { mode: 'new' | 'edit'; calendarIndex?: number }) | null;
    selectedTrip: (Trip & { mode: 'new' | 'edit'; tripIndex?: number }) | null;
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
}

export type AreaStep = 'pending' | 'drawing' | 'drawn';

export type StopState = {
    data: Stop[],
    selectedIndex: number | null,
    /** The project whose stops have been loaded (until then an empty list means "not loaded yet") */
    loadedAgencyId?: string | null
}

export type RouteState = {
    data: Route[],
    currentRoute: Route | null;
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

