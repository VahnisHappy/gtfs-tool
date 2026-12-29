import { stopsApi } from '../services/api';
import { StopActions } from '../store/actions';
import type { Stop } from '../types';
import { roundCoord } from '../factory';
import { useProjectLoad } from './useProjectLoad';
import { STOP_FIELDS, storedFields, type StopField } from '../services/optionalFields';

interface GeoJSONFeature {
  type: 'Feature';
  geometry: {
    type: 'Point';
    coordinates: [number, number]; // [lng, lat]
  };
  /** id, name, code and description, then every other stops.txt field by its GTFS name */
  properties: {
    id: string;
    name: string;
    code?: string | null;
    description?: string | null;
  } & Partial<Record<StopField, string | number | null>>;
}

export interface GeoJSONFeatureCollection {
  type: 'FeatureCollection';
  features: GeoJSONFeature[];
}

/** The stop list as the API sends it (GET /stops) → the editor's stops */
export function stopsFromGeoJson(geoJSON: GeoJSONFeatureCollection): Stop[] {
  return geoJSON.features.map(({ geometry, properties }) => {
    const fields = storedFields({ ...properties, stop_code: properties.code, stop_desc: properties.description }, STOP_FIELDS);
    return {
      id: { value: properties.id, error: undefined },
      name: { value: properties.name, error: undefined },
      lat: roundCoord(geometry.coordinates[1]), // GeoJSON is [lng, lat]
      lng: roundCoord(geometry.coordinates[0]),
      ...(Object.keys(fields).length > 0 ? { fields } : {}),
    };
  });
}

async function fetchStops(): Promise<Stop[]> {
  return stopsFromGeoJson(await stopsApi.getAll() as GeoJSONFeatureCollection);
}

/** Load the project's stops */
export function useLoadStops() {
  useProjectLoad('stops', fetchStops, StopActions.setStops);
}
