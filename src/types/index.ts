import type { Field, UnwrapType } from "./Field";
import { sidebarContent, modes } from "../data";
import type { RouteField, StopField, TripField } from "../services/optionalFields";

export type Content = typeof sidebarContent[number]

export type MapData = {
    routes: Route[],
}

export type Mode = typeof modes[number]

export type Point = {
    lat: number,
    lng: number,
};

export type Stop = {
    id: Field<string>,
    name: Field<string>,
    lat: number,
    lng: number,
    /** Its optional stops.txt fields that are set, as text by GTFS name (services/optionalFields) */
    fields?: Partial<Record<StopField, string>>,
    /** Created in the app and not saved yet (its id is already a free stop_id, so routes can use it) */
    isNew?: boolean,
}

export type StopFormState = {
    [K in keyof Stop]-?: UnwrapType<Stop[K]> extends number
    ? number | undefined
    : string
}

export type StopIndex = number

/**
 * One direction of a GTFS route (from the backend's GTFS import). path and
 * stopIds come from the same representative trip, so they always match.
 */
export type RouteVariant = {
    directionId: number | null,
    shapeId: string | null,
    tripId: string,
    tripCount: number, // trips in this direction using the same shape
    headsign: string | null,
    path: Point[],
    stopIds: string[],
}

export type Route = {
    id: Field<string>,
    name: Field<string>,
    routeType: number,
    /** The stops the route serves, in order, by stop_id (route_stop_ids in the backend) */
    stopIds: string[],
    path: Point[],
    color: string,
    edit: boolean,
    isNew?: boolean,
    variants?: RouteVariant[], // per direction, from GTFS import
    /** Its optional routes.txt fields that are set, as text by GTFS name (services/optionalFields) */
    fields?: Partial<Record<RouteField, string>>,
}

export type RouteFormData = {
    id: Field<string>,
    routeName: Field<string>,
    routeType: number,
    routeLongName?: Field<string>,
    routeDesc?: Field<string>,
    routeUrl?: Field<string>,
    routeColor?: Field<string>,
    routeTextColor?: Field<string>,
    routeSortOrder?: number,
    continuousPickup?: Field<string>,
    continuousDropOff?: Field<string>,
    networkId?: Field<string>,
    cemvSupport?: Field<string>,
}

export type BooleanDays = [boolean, boolean, boolean, boolean, boolean, boolean, boolean];

export type ADate = {
    date: number,
    month: number,
    year: number,
}

export type Calendar = {
    id: Field<string>,
    startDate: Field<string | null>,
    endDate: Field<string | null>,
    days: BooleanDays,
    exception: number,
    exceptions?: ExceptionDate[]
}

export type ExceptionDate = {
    id: Field<string>,
    date: Field<string | null>,
    type: Field<string>,
}

export type CalendarIndex = number;

export type RouteIndex = number

export type Bounds = [number, number, number, number]

export type Time = {
    hour: number,
    minute: number,
    second: number
}

/** Optional stop_times fields, as form values ('' or missing = not set) */
export type StopTimeOptions = {
    stopHeadsign?: string,
    pickupType?: string,
    dropOffType?: string,
    shapeDistTraveled?: string,
    timepoint?: string,
}

export type StopTime = {
    arrivalTime: Field<Time | null>,
    departureTime: Field<Time | null>,
    stopId: string,
} & StopTimeOptions

export type Trip = {
    id: Field<string>,
    /** route_id of the trip's route, null if none chosen */
    routeId: string | null,
    /** service_id of the trip's calendar, null if none chosen */
    serviceId: string | null,
    stopTimes: StopTime[],
    /** GTFS trip_short_name (the panel's "trip name"), optional */
    shortName?: string,
    /** GTFS direction_id, when the trip has one */
    directionId?: number | null,
    /** Its route's stops changed in the app and it still has the old ones (services/routeStopChange) */
    routeStopsChanged?: boolean,
    /** Its optional trips.txt fields that are set, as text by GTFS name (services/optionalFields) */
    fields?: Partial<Record<TripField, string>>,
}

export type TripIndex = number

export type StopTimeIndex = number

export type Agency = {
    id: Field<string>,
    name: Field<string>,
    url: Field<string>,
    timezone: Field<string>,
    lang?: Field<string>,
    phone?: Field<string>,
    fareUrl?: Field<string>,
    email?: Field<string>,
    /** Only used in this app (the cards, the editor header), not exported; when empty, the agency name is shown */
    projectName?: Field<string>,
}

export type AgencyFormData = {
    project_name: string,
    agency_id: string,
    agency_name: string,
    agency_url: string,
    agency_timezone: string,
    agency_lang?: string,
    agency_phone?: string,
    agency_fare_url?: string,
    agency_email?: string,
}

export type Category = { id: string; label: string; color: string; icon?: string }

export type PlannedStation = {
    position: Point,
    index: number, // 1-based station number
    nearbyPOIs: { name: string; category: string; distance: number }[],
    /** Distance along the route (m) of the candidate this station was placed at */
    chainage?: number,
}

export type { CandidateMethod } from '../constants/methods'

/** One routed path between A and B (a suggestion, or the route through via points) */
export type RouteOption = {
    path: Point[], // travel order
    distanceM: number,
    durationS: number, // OSRM driving profile
}

/**
 * Where the planner's route came from:
 *   - 'suggested': an OSRM A→B route (or one of its alternatives) the user accepted
 *   - 'adjusted': A → via points → B, re-routed after the user added/moved via points
 *   - 'imported': an existing GTFS route's shape (batch/headless use)
 */
export type RouteSource = 'suggested' | 'adjusted' | 'imported'

/** The explicit route a plan runs on */
export type PlanRoute = {
    path: Point[],
    source: RouteSource,
    viaPoints: Point[],
    /** Set when source is 'imported' (shape metadata and real stops) */
    imported: ImportedRoute | null,
}

/** Review state of the A→B route in the plan panel */
export type RouteReview = 'none' | 'review' | 'adjusting' | 'accepted'

/**
 * A real transit route taken from the project's GTFS data (one direction of
 * a Route), followed instead of routing A→B (see gtfsRouteReference.ts). The
 * planner runs along `shape` exactly; `realStops` is a reference layer only
 * and is never passed to the optimizer.
 */
export type ImportedRoute = {
    shape: Point[], // travel order
    realStops: Point[], // reference layer only, in stop_sequence order, each stop_id once — not used by the optimizer
    realStopIds: string[], // stop_id of each realStops entry
    pointA: Point, // first shape point
    pointB: Point, // last shape point
    city: string | null,
    routeId: string | null,
    shortName: string | null, // route_short_name, for the status line
    directionId: string | null,
    shapeId: string | null, // null when the stored route_path doesn't match a GTFS shape
    shapeSource: 'route_path' | 'shapes',
    sourceName: string, // human-readable label of the route + direction used
}

export type POI = {
    id: string,
    name: string,
    categoryLabel: string, // poi_categories id (data/index.ts)
    coordinates: [number, number], // [lon, lat]
    weight: number, // demand weight (SIC αi) and input to stop attractiveness
    osmType?: 'node' | 'way' | 'relation', // set by the batch fetch (searchPOIsComplete)
}

// export type StopGeoJSON = GeoJSON.Feature<GeoJSON.Point, {
//     id: string
//     name?: string
// }>

// export type StopsGeoJSONCollection = GeoJSON.FeatureCollection<GeoJSON.Point>

export type { Field } from "./Field"