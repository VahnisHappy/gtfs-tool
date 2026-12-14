import type { Stop, Content, Route, Mode, Field, Bounds, Calendar, Trip, Point, PlannedStation, POI, ImportedRoute, RouteOption, RouteReview } from "../../types";
import type { ViewState } from "react-map-gl/mapbox";
import type { ScanAreaKind } from "../../services/scanArea";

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
    polygonVertices: Point[];
    polygonClosed: boolean;
    isPolygonPanelOpen: boolean;
    stationPlanPointA: Point | null;
    stationPlanPointB: Point | null;
    stationCount: number;
    plannedStations: PlannedStation[];
    stationPlanRoutePath: Point[];
    selectedPOIs: POI[];
    coverageReport: CoverageEntry[];
    priorityCategoryIds: string[];
    allFoundCategories: string[];
    /** Real route the planner follows instead of a routed A→B path */
    importedRoute: ImportedRoute | null;
    /** A→B route suggestions (OSRM main route + alternatives) */
    routeOptions: RouteOption[];
    selectedRouteOption: number;
    /** Via points of an adjusted route, in travel order */
    viaPoints: Point[];
    /** Planning is allowed only once the route is 'accepted' */
    routeReview: RouteReview;
    /** Where the planner's POIs come from: the corridor around the route, or a drawn polygon */
    scanArea: ScanAreaKind;
    /**
     * The route the corridor is built around: the accepted route (or an
     * imported shape), set on acceptance and cleared when the route changes.
     * Re-setting the drawn path (after planning) doesn't touch it.
     */
    scanRoute: Point[] | null;
    /** A custom scan area copied from the explored area, or drawn for the scan */
    customAreaFrom: 'explore' | 'draw' | null;
    /**
     * The optional explore step: 'pending' (not started), 'drawing', 'drawn'
     * (area finished; its POIs load), 'skipped'
     */
    exploreStep: ExploreStep;
    exploreVertices: Point[];
    /** The complete POIs of the explored area (display, and reuse by the scan rules) */
    explorePOIs: POI[];
    /** explorePOIs is the complete, untruncated result for the current explored area */
    exploreLoaded: boolean;
    /** Categories shown on the explore map (hexagon grid and dots) */
    exploreCategories: string[];
}

export type ExploreStep = 'pending' | 'drawing' | 'drawn' | 'skipped';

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

