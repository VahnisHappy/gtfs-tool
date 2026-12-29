/**
 * The trips API's rows (GET /trips, with their stop_times) as the editor's
 * trips: references by id (route_id, service_id, stop_id), stop_times in
 * stop_sequence order, trip_short_name as the trip's name.
 */
import type { Trip, StopTime, StopTimeOptions, Time } from '../types';

export interface BackendTrip {
  trip_id: string;
  route_id: string;
  service_id: string;
  trip_headsign?: string;
  trip_short_name?: string;
  direction_id?: number;
  block_id?: string;
  wheelchair_accessible?: number;
  bikes_allowed?: number;
  cars_allowed?:number;
  route_stops_changed?: boolean;
  stop_times?: Array<{
    stop_sequence: number;
    stop_id: string;
    arrival_time: string;
    departure_time: string;
    stop_headsign?: string;
    pickup_type?: number;
    drop_off_type?: number;
    shape_dist_traveled?: number;
    timepoint?: number;
  }>;
}

// Parse time string to Time object
const parseTimeString = (timeStr: string): Time | null => {
  if (!timeStr) return null;
  const parts = timeStr.split(':').map(Number);
  if (parts.length < 2) return null;
  return {
    hour: parts[0] || 0,
    minute: parts[1] || 0,
    second: parts[2] || 0
  };
};

type BackendStopTime = NonNullable<BackendTrip['stop_times']>[number];

/** The optional fields that are set (null in the database = not set) */
function stopTimeOptions(st: BackendStopTime): StopTimeOptions {
  const options = {
    stopHeadsign: st.stop_headsign,
    pickupType: st.pickup_type,
    dropOffType: st.drop_off_type,
    shapeDistTraveled: st.shape_dist_traveled,
    timepoint: st.timepoint,
  };
  return Object.fromEntries(Object.entries(options).filter(([, v]) => v !== null && v !== undefined).map(([k, v]) => [k, String(v)]));
}

export function backendTripToTrip(backendTrip: BackendTrip): Trip {
  const sortedStopTimes = [...(backendTrip.stop_times || [])].sort((a, b) => a.stop_sequence - b.stop_sequence);
  const stopTimes: StopTime[] = sortedStopTimes.map(st => ({
    arrivalTime: { value: parseTimeString(st.arrival_time) },
    departureTime: { value: parseTimeString(st.departure_time) },
    stopId: st.stop_id,
    ...stopTimeOptions(st),
  }));
  return {
    id: { value: backendTrip.trip_id },
    routeId: backendTrip.route_id || null,
    serviceId: backendTrip.service_id || null,
    stopTimes,
    ...(backendTrip.trip_short_name ? { shortName: backendTrip.trip_short_name } : {}),
    ...(backendTrip.direction_id !== undefined && backendTrip.direction_id !== null ? { directionId: backendTrip.direction_id } : {}),
    ...(backendTrip.route_stops_changed ? { routeStopsChanged: true } : {}),
  };
}
