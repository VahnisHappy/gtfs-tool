import { getToken } from './authService';
import type { Point } from '../types';
import { projectDeleteFailure } from './projectDeleteFailure';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000';
const OSRM_BASE_URL = import.meta.env.VITE_OSRM_BASE_URL || 'http://localhost:5000';

let apiAgencyId: string | null = null;

export const setApiAgencyId = (id: string | null) => {
  apiAgencyId = id;
};

// Generic API error handler
export class ApiError extends Error {
  status: number;
  /**
   * How long the server asked to wait before retrying (its Retry-After
   * header, see parseRetryAfter), when the error carries it. The OSRM retry
   * loop (walkingDistanceMatrix.ts) waits this long for a 429 instead of its
   * backoff. Set by osrmApi.table for a 429.
   */
  retryAfterMs?: number;
  /** The server's parsed JSON error body, when it sent one (e.g. a 409's tripIds) */
  details?: unknown;

  constructor(status: number, message: string, retryAfterMs?: number, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.retryAfterMs = retryAfterMs;
    this.details = details;
  }
}

/** A delete the backend refused (409) because trips depend on the item */
export type DeleteConflict = {
  message: string;
  /** Trips that use the item */
  tripIds: string[];
  /** Stops only: routes the delete would have removed (left with < 2 stops) */
  routesToDelete: string[];
};

const stringList = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];

/** The trips (and routes) that blocked a delete, when `err` is the backend's 409; else null */
export function deleteConflict(err: unknown): DeleteConflict | null {
  if (!(err instanceof ApiError) || err.status !== 409) return null;
  const body = (typeof err.details === 'object' && err.details !== null ? err.details : {}) as Record<string, unknown>;
  return { message: err.message, tripIds: stringList(body.tripIds), routesToDelete: stringList(body.routesToDelete) };
}

/**
 * A Retry-After header value in milliseconds from `now`: delta-seconds ("7")
 * or an HTTP date (0 when already past). undefined when the header is missing
 * or invalid (including negative or fractional seconds).
 */
export function parseRetryAfter(value: string | null, now: number = Date.now()): number | undefined {
  if (value === null) return undefined;
  const trimmed = value.trim();
  if (/^\d+$/.test(trimmed)) return Number(trimmed) * 1000;
  if (/^[-+]?\d*\.?\d+$/.test(trimmed)) return undefined; // a number, but not valid delta-seconds
  const date = Date.parse(trimmed);
  if (Number.isNaN(date)) return undefined;
  return Math.max(0, date - now);
}

/**
 * A short, user-facing reason for a failed request: the server's message for
 * an API error, "network error" when the server could not be reached.
 */
export function errorReason(err: unknown): string {
  if (err instanceof ApiError) return err.message || `HTTP ${err.status}`;
  // fetch rejects with a TypeError when the server can't be reached ("Failed to fetch" / "Load failed" / "NetworkError…")
  if (err instanceof TypeError && /fetch|network|load failed/i.test(err.message)) {
    return 'network error — check the connection and that the server is running';
  }
  if (err instanceof Error && err.message) return err.message;
  return 'unknown error';
}

/**
 * Wrapper around fetch that automatically attaches JWT Authorization header.
 */
async function authFetch(url: string, init?: RequestInit): Promise<Response> {
  const token = getToken();
  const headers = new Headers(init?.headers);
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (apiAgencyId) {
    headers.set('x-agency-id', apiAgencyId);
  }
  return fetch(url, { ...init, headers });
}

async function handleResponse<T>(response: Response): Promise<T> {
  if (!response.ok) {
    let errorMessage = `HTTP ${response.status}`;
    let errorData: unknown;
    try {
      errorData = await response.json();
      const body = errorData as { message?: unknown };
      errorMessage = typeof body.message === 'string' ? body.message
        : Array.isArray(body.message) ? body.message.join(', ') // validation errors
        : JSON.stringify(errorData);
      console.error('API Error Details:', errorData);
    } catch (e) {
      errorMessage = await response.text();
    }
    throw new ApiError(response.status, errorMessage, undefined, errorData);
  }

  // Handle empty responses (e.g., 204 No Content)
  if (response.status === 204) {
    return undefined as T;
  }

  const contentLength = response.headers?.get?.('content-length');
  if (contentLength === '0') {
    return undefined as T;
  }

  return response.json();
}

// Stop API functions
export const stopsApi = {
  /**
   * Get all stops as GeoJSON
   */
  async getAll() {
    const response = await authFetch(`${API_BASE_URL}/stops`);
    return handleResponse(response);
  },

  /**
   * Get stop by ID
   */
  async getById(id: string) {
    const response = await authFetch(`${API_BASE_URL}/stops/${id}`);
    return handleResponse(response);
  },

  /**
   * Create a new stop
   */
  async create(stopData: CreateStopPayload) {
    const response = await authFetch(`${API_BASE_URL}/stops`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(stopData),
    });
    return handleResponse(response);
  },

  /**
   * Update an existing stop
   */
  async update(id: string, stopData: UpdateStopPayload) {
    const response = await authFetch(`${API_BASE_URL}/stops/${id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(stopData),
    });
    return handleResponse(response);
  },

  /**
   * Delete a stop
   */
  async delete(id: string) {
    const response = await authFetch(`${API_BASE_URL}/stops/${id}`, {
      method: 'DELETE',
    });
    return handleResponse(response);
  },

  /**
   * Search stops by name
   */
  async searchByName(query: string) {
    const response = await authFetch(`${API_BASE_URL}/stops/search/name?q=${encodeURIComponent(query)}`);
    return handleResponse(response);
  },

  /**
   * Find nearby stops
   */
  async findNearby(lat: number, lon: number, radius: number = 1000) {
    const response = await authFetch(
      `${API_BASE_URL}/stops/nearby?lat=${lat}&lon=${lon}&radius=${radius}`
    );
    return handleResponse(response);
  },

  /**
   * Find stops within a polygon
   * @param polygon Array of [longitude, latitude] pairs
   */
  async findWithinPolygon(polygon: [number, number][]) {
    const response = await authFetch(`${API_BASE_URL}/stops/within-polygon`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ polygon }),
    });
    return handleResponse(response);
  },
};

export const routesApi = {
  async getAll() {
    const response = await authFetch(`${API_BASE_URL}/routes`);
    return handleResponse(response);
  },

  async getById(id: string) {
    const response = await authFetch(`${API_BASE_URL}/routes/${id}`);
    return handleResponse(response);
  },

  async create(routeData: CreateRoutePayload) {
    const response = await authFetch(`${API_BASE_URL}/routes`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(routeData),
    });
    return handleResponse(response);
  },

  async update(id: string, routeData: UpdateRoutePayload) {
    const response = await authFetch(`${API_BASE_URL}/routes/${id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(routeData),
    });
    return handleResponse(response);
  },

  async delete(id: string) {
    const response = await authFetch(`${API_BASE_URL}/routes/${id}`, {
      method: 'DELETE',
    });
    return handleResponse(response);
  }
}

// POI API functions (Overpass-backed, no agency scoping)
export const poiApi = {
  /**
   * Search for POIs within a polygon via the backend Overpass service.
   * All filters are combined into a SINGLE Overpass query to avoid rate-limiting.
   * @param polygon Array of [longitude, latitude] pairs (GeoJSON order) — closed ring
   * @param filters Array of { key, values } OSM tag filters
   * @param options endpoint: pin the Overpass endpoint; fresh: bypass the
   * server caches; limit: result limit (backend default 1000). Omitted keys are
   * not sent, so the UI's request body is unchanged.
   * @param init signal: cancels the request (it is not part of the body)
   */
  async search(
    polygon: [number, number][],
    filters: { key: string; values: string[] }[],
    options: { endpoint?: string; fresh?: boolean; limit?: number } = {},
    init: { signal?: AbortSignal } = {},
  ): Promise<SearchPoisResponse> {
    const response = await authFetch(`${API_BASE_URL}/poi/search`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ polygon, filters, ...options }),
      signal: init.signal,
    });
    return handleResponse<SearchPoisResponse>(response);
  },
};

export type OsmElementType = 'node' | 'way' | 'relation';

/** Response from POST /poi/search */
export interface SearchPoisResponse {
  areaKm2: number;
  count: number;
  truncated: boolean;
  items: OverpassPOI[];
  /** Which Overpass instance answered and the OSM data version it served */
  source?: {
    endpoint: string;
    fetchedAt: string;
    timestampOsmBase: string | null;
    fromCache: boolean;
  };
  /** Result limit the backend used (Overpass was asked for limit+1) */
  limit?: number;
  /** Elements Overpass returned before cutting to `limit` */
  rawCount?: number;
  /** Raw elements by OSM type, before cutting to `limit` */
  rawTypeCounts?: Record<OsmElementType, number>;
}

/** Single POI returned by the backend Overpass service */
export interface OverpassPOI {
  /** OSM id — unique only together with `type` (node and way ids can collide) */
  id: number;
  type?: OsmElementType;
  lat: number;
  lon: number;
  name: string;
  tags: Record<string, string>;
}

// Geo API functions (Nominatim + OSRM, no agency scoping)
export const geoApi = {
  /**
   * Geocode a search query via the backend Nominatim proxy.
   * Only call on Enter/button click — NOT on every keystroke (Nominatim ToS).
   */
  async geocode(q: string): Promise<GeocodingResult[]> {
    const response = await authFetch(
      `${API_BASE_URL}/geo/geocode?q=${encodeURIComponent(q)}`,
    );
    return handleResponse<GeocodingResult[]>(response);
  },

  /**
   * Get a driving route via the backend OSRM proxy: from → via… → to.
   * @param from [lon, lat]
   * @param to [lon, lat]
   * @param options.via [lon, lat] points the route passes through, in order
   * (the backend accepts up to 10)
   * @param options.alternatives routes to ask for in total (0–3); OSRM only
   * returns alternatives when there are no via points
   */
  async route(
    from: [number, number],
    to: [number, number],
    options: { via?: [number, number][]; alternatives?: number } = {},
  ): Promise<OsrmRouteResponse> {
    const lonLat = ([lon, lat]: [number, number]) => `${lon},${lat}`;
    let url = `${API_BASE_URL}/geo/route?from=${lonLat(from)}&to=${lonLat(to)}`;
    if (options.via && options.via.length > 0) url += `&via=${options.via.map(lonLat).join(';')}`;
    if (options.alternatives) url += `&alternatives=${options.alternatives}`;
    const response = await authFetch(url);
    return handleResponse<OsrmRouteResponse>(response);
  },
};

export interface GeocodingResult {
  place_id: number;
  display_name: string;
  lat: number;
  lon: number;
  type: string;
  category: string;
  importance: number;
  boundingbox?: number[];
}

export interface OsrmRouteResponse {
  code: string;
  routes: OsrmRoute[];
}

export interface OsrmRoute {
  geometry: {
    type: 'LineString';
    coordinates: [number, number][];
  };
  legs: OsrmLeg[];
  distance: number; // meters
  duration: number; // seconds
}

export interface OsrmLeg {
  distance: number;
  duration: number;
  steps: OsrmStep[];
}

export interface OsrmStep {
  distance: number;
  duration: number;
  geometry: {
    type: 'LineString';
    coordinates: [number, number][];
  };
  name: string;
  maneuver: {
    type: string;
    modifier?: string;
    location: [number, number];
  };
}

// OSRM foot-profile table service, called directly — not proxied through the backend.
// The base URL comes from VITE_OSRM_BASE_URL (currently the public FOSSGIS foot
// server, https://routing.openstreetmap.de/routed-foot); localhost:5000 if unset.
export const osrmApi = {
  /** OSRM server the table requests go to (VITE_OSRM_BASE_URL) */
  baseUrl: OSRM_BASE_URL,

  /**
   * URL for GET /table/v1/foot. Coordinates are "{lng},{lat}" pairs, sources
   * first, then destinations; `sources`/`destinations` index into that list.
   */
  tableUrl(sources: Point[], destinations: Point[]): string {
    const coords = [...sources, ...destinations].map(p => `${p.lng},${p.lat}`).join(';');
    const sourceIndices = sources.map((_, i) => i).join(';');
    const destIndices = destinations.map((_, i) => sources.length + i).join(';');
    return (
      `${OSRM_BASE_URL}/table/v1/foot/${coords}` +
      `?sources=${sourceIndices}` +
      `&destinations=${destIndices}` +
      `&annotations=distance`
    );
  },

  /**
   * Walking distance table between sources and destinations.
   * Rejects with ApiError on an HTTP error. Network failures and timeouts
   * reject with fetch's own TypeError / DOMException.
   */
  async table(sources: Point[], destinations: Point[], timeoutMs = 15000): Promise<OsrmTableResponse> {
    const response = await fetch(osrmApi.tableUrl(sources, destinations), {
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) {
      // A 429 may say how long to wait (the retry loop caps it, see walkingDistanceMatrix.ts).
      // In a browser the header is only readable if the server exposes it (CORS); otherwise
      // get() returns null and the normal backoff applies.
      const retryAfterMs = response.status === 429 ? parseRetryAfter(response.headers.get('Retry-After')) : undefined;
      throw new ApiError(response.status, `OSRM returned HTTP ${response.status}: ${response.statusText}`, retryAfterMs);
    }
    return response.json();
  },
};

/**
 * Response from OSRM /table with annotations=distance.
 * distances[i][j] is meters from source i to destination j, null if unreachable.
 */
export interface OsrmTableResponse {
  code: string;
  message?: string;
  distances?: (number | null)[][];
  sources?: OsrmWaypoint[];
  destinations?: OsrmWaypoint[];
}

export interface OsrmWaypoint {
  location: [number, number]; // [lon, lat] snapped onto the network
  distance: number; // meters from the input coordinate to the snapped location
  name?: string;
}

// Type definitions for API payloads (an optional field sent as null is cleared: services/optionalFields)
export interface CreateStopPayload {
  stop_id: string;
  stop_name: string;
  stop_lat: number;
  stop_lon: number;
  tts_stop_name?: string | null;
  stop_code?: string | null;
  stop_desc?: string | null;
  zone_id?: string | null;
  stop_url?: string | null;
  location_type?: number | null;
  parent_station?: string | null;
  stop_timezone?: string | null;
  wheelchair_boarding?: number | null;
  level_id?: string | null;
  platform_code?: string | null;
  stop_access?: number | null;
}

export interface CreateRoutePayload {
  route_id: string;
  route_short_name: string;
  route_type: number;
  route_long_name?: string | null;
  route_desc?: string | null;
  route_url?: string | null;
  route_color?: string | null;
  route_text_color?: string | null;
  route_sort_order?: number | null;
  continuous_pickup?: string | null;
  continuous_drop_off?: string | null;
  network_id?: string | null;
  cemv_support?: string | null;
  route_path?: { lat: number; lng: number }[];
  /** The stops the route serves, in order (rebuilds the route's stop sequence on load) */
  route_stop_ids?: string[];
}

export interface UpdateStopPayload extends Partial<CreateStopPayload> { }
export interface UpdateRoutePayload extends Partial<CreateRoutePayload> {
  /** The planner replacing the route: its stop list holds for every direction (the imported directions' lists are emptied, their lines stay) */
  drop_direction_stops?: boolean;
}

// Calendar API payloads
export interface CreateCalendarPayload {
  service_id: string;
  monday: number;
  tuesday: number;
  wednesday: number;
  thursday: number;
  friday: number;
  saturday: number;
  sunday: number;
  start_date: string; // Format: YYYYMMDD
  end_date: string; // Format: YYYYMMDD
}

export interface UpdateCalendarPayload extends Partial<CreateCalendarPayload> { }

// Calendar Dates API payloads (exceptions)
export interface CreateCalendarDatePayload {
  service_id: string;
  date: string; // Format: YYYYMMDD
  exception_type: number; // 1 = Service Added, 2 = Service Removed
}

export interface UpdateCalendarDatePayload extends Partial<CreateCalendarDatePayload> { }

// Calendar API functions
export const calendarsApi = {
  async getAll() {
    const response = await authFetch(`${API_BASE_URL}/calendars`);
    return handleResponse(response);
  },

  async getById(id: string) {
    const response = await authFetch(`${API_BASE_URL}/calendars/${id}`);
    return handleResponse(response);
  },

  async create(calendarData: CreateCalendarPayload) {
    const response = await authFetch(`${API_BASE_URL}/calendars`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(calendarData),
    });
    return handleResponse(response);
  },

  async update(id: string, calendarData: UpdateCalendarPayload) {
    const response = await authFetch(`${API_BASE_URL}/calendars/${id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(calendarData),
    });
    return handleResponse(response);
  },

  async delete(id: string) {
    const response = await authFetch(`${API_BASE_URL}/calendars/${id}`, {
      method: 'DELETE',
    });
    return handleResponse(response);
  }
};

// Calendar Dates API functions (exceptions)
export const calendarDatesApi = {
  async getAll() {
    const response = await authFetch(`${API_BASE_URL}/calendar-dates`);
    return handleResponse(response);
  },

  async getByServiceId(serviceId: string) {
    const response = await authFetch(`${API_BASE_URL}/calendar-dates/service/${serviceId}`);
    return handleResponse(response);
  },

  async create(calendarDateData: CreateCalendarDatePayload) {
    const response = await authFetch(`${API_BASE_URL}/calendar-dates`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(calendarDateData),
    });
    return handleResponse(response);
  },

  async update(serviceId: string, date: string, calendarDateData: UpdateCalendarDatePayload) {
    const response = await authFetch(`${API_BASE_URL}/calendar-dates/${serviceId}/${date}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(calendarDateData),
    });
    return handleResponse(response);
  },

  async delete(serviceId: string, date: string) {
    const response = await authFetch(`${API_BASE_URL}/calendar-dates/${serviceId}/${date}`, {
      method: 'DELETE',
    });
    return handleResponse(response);
  },

  async deleteByServiceId(serviceId: string) {
    const response = await authFetch(`${API_BASE_URL}/calendar-dates/service/${serviceId}`, {
      method: 'DELETE',
    });
    return handleResponse(response);
  }
};

// Agency API payloads
export interface CreateAgencyPayload {
  agency_id: string;
  agency_name: string;
  agency_url: string;
  agency_timezone: string;
  agency_lang?: string;
  agency_phone?: string;
  agency_fare_url?: string;
  agency_email?: string;
  /** Only used in this app, not exported; null clears it */
  project_name?: string | null;
}

export interface UpdateAgencyPayload extends Partial<CreateAgencyPayload> { }

/** [lng, lat] */
export type PreviewPoint = [number, number];

/** A project's preview for the projects page (GET /agencies/previews) */
export interface AgencyPreviewPayload {
  agency_id: string;
  /** Every route of the project, with or without a line */
  route_count: number;
  stop_count: number;
  /** Every trip of the project (counted on the server) */
  trip_count: number;
  /** A few routes with a line (2 or more points), simplified; color is #RRGGBB or null */
  routes: { route_id: string; color: string | null; path: PreviewPoint[] }[];
  /** The stops, only for small projects */
  stops?: PreviewPoint[];
}

// Agency API functions
export const agencyApi = {
  async getAll() {
    const response = await authFetch(`${API_BASE_URL}/agencies`);
    return handleResponse<CreateAgencyPayload[]>(response);
  },

  /** The projects' route maps and counts, in getAll's order */
  async getPreviews() {
    const response = await authFetch(`${API_BASE_URL}/agencies/previews`);
    return handleResponse<AgencyPreviewPayload[]>(response);
  },

  async getById(id: string) {
    const response = await authFetch(`${API_BASE_URL}/agencies/${encodeURIComponent(id)}`);
    return handleResponse<CreateAgencyPayload>(response);
  },

  async create(data: CreateAgencyPayload) {
    const response = await authFetch(`${API_BASE_URL}/agencies`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    return handleResponse<CreateAgencyPayload>(response);
  },

  async update(id: string, data: UpdateAgencyPayload) {
    const response = await authFetch(`${API_BASE_URL}/agencies/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    return handleResponse<CreateAgencyPayload>(response);
  },

  /** A failure is also kept for the dashboard to show (projectDeleteFailure) */
  async delete(id: string) {
    projectDeleteFailure.set(null);
    try {
      const response = await authFetch(`${API_BASE_URL}/agencies/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      return await handleResponse<void>(response);
    } catch (err) {
      projectDeleteFailure.set({ agencyId: id, reason: errorReason(err) });
      throw err;
    }
  },
};

// GTFS Export & Import API
export const gtfsApi = {
  async exportZip() {
    const token = getToken();
    const headers: HeadersInit = {};
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    if (apiAgencyId) {
      headers['x-agency-id'] = apiAgencyId;
    }

    const response = await fetch(`${API_BASE_URL}/gtfs/export`, { headers });

    if (!response.ok) {
      let errorMessage = `HTTP ${response.status}`;
      try {
        const errorData = await response.json();
        errorMessage = errorData.message || JSON.stringify(errorData);
      } catch {
        errorMessage = await response.text();
      }
      throw new ApiError(response.status, errorMessage);
    }

    const blob = await response.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'simple_gtfs.zip';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);
  },

  async importZip(file: File, agencyId: string): Promise<{
    message: string;
    imported: {
      stops: number;
      routes: number;
      calendars: number;
      calendarDates: number;
      trips: number;
      stopTimes: number;
      shapes: number;
      /** What else the import did: rows it skipped and why, agencies merged, files not used */
      notes: string[];
    };
  }> {
    const token = getToken();
    const headers: HeadersInit = {};
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    headers['x-agency-id'] = agencyId;

    const formData = new FormData();
    formData.append('file', file);

    const response = await fetch(`${API_BASE_URL}/gtfs/import`, {
      method: 'POST',
      headers,
      body: formData,
    });

    if (!response.ok) {
      let errorMessage = `HTTP ${response.status}`;
      // A refused file (400) carries its problems: { message, problems: string[] }
      let errorData: unknown;
      try {
        errorData = await response.json();
        const body = errorData as { message?: unknown };
        errorMessage = typeof body.message === 'string' ? body.message : JSON.stringify(errorData);
      } catch {
        errorMessage = await response.text();
      }
      throw new ApiError(response.status, errorMessage, undefined, errorData);
    }

    return response.json();
  },
};
