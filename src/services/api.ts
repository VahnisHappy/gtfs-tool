import { getToken } from './authService';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000';

let apiAgencyId: string | null = null;

export const setApiAgencyId = (id: string | null) => {
  apiAgencyId = id;
};

// Generic API error handler
export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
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
    try {
      const errorData = await response.json();
      errorMessage = errorData.message || JSON.stringify(errorData);
      console.error('API Error Details:', errorData);
    } catch (e) {
      errorMessage = await response.text();
    }
    throw new ApiError(response.status, errorMessage);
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

// Type definitions for API payloads
export interface CreateStopPayload {
  stop_id: string;
  stop_name: string;
  stop_lat: number;
  stop_lon: number;
  tts_stop_name?: string;
  stop_code?: string;
  stop_desc?: string;
  zone_id?: string;
  stop_url?: string;
  location_type?: number;
  parent_station?: string;
  stop_timezone?: string;
  wheelchair_boarding?: number;
  level_id?: string;
  platform_code?: string;
  stop_access?: number;
}

export interface CreateRoutePayload {
  route_id: string;
  route_short_name: string;
  route_type: number;
  route_long_name?: string;
  route_desc?: string;
  route_url?: string;
  route_color?: string;
  route_text_color?: string;
  route_sort_order?: number;
  continuous_pickup?: string;
  continuous_drop_off?: string;
  network_id?: string;
  cemv_support?: string;
  route_path?: { lat: number; lng: number }[];
}

export interface UpdateStopPayload extends Partial<CreateStopPayload> { }
export interface UpdateRoutePayload extends Partial<CreateRoutePayload> { }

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
}

export interface UpdateAgencyPayload extends Partial<CreateAgencyPayload> { }

// Agency API functions
export const agencyApi = {
  async getAll() {
    const response = await authFetch(`${API_BASE_URL}/agencies`);
    return handleResponse<CreateAgencyPayload[]>(response);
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

  async delete(id: string) {
    const response = await authFetch(`${API_BASE_URL}/agencies/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    return handleResponse<void>(response);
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
      skipped: string[];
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
      try {
        const errorData = await response.json();
        errorMessage = errorData.message || JSON.stringify(errorData);
      } catch {
        errorMessage = await response.text();
      }
      throw new ApiError(response.status, errorMessage);
    }

    return response.json();
  },
};
