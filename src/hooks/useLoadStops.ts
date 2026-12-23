import { stopsApi } from '../services/api';
import { StopActions } from '../store/actions';
import type { Stop } from '../types';
import { roundCoord } from '../factory';
import { useProjectLoad } from './useProjectLoad';

interface GeoJSONFeature {
  type: 'Feature';
  geometry: {
    type: 'Point';
    coordinates: [number, number]; // [lng, lat]
  };
  properties: {
    id: string;
    name: string;
    code?: string;
    description?: string;
  };
}

interface GeoJSONFeatureCollection {
  type: 'FeatureCollection';
  features: GeoJSONFeature[];
}

async function fetchStops(): Promise<Stop[]> {
  const geoJSON = await stopsApi.getAll() as GeoJSONFeatureCollection;
  return geoJSON.features.map((feature) => ({
    id: { value: feature.properties.id, error: undefined },
    name: { value: feature.properties.name, error: undefined },
    lat: roundCoord(feature.geometry.coordinates[1]), // GeoJSON is [lng, lat]
    lng: roundCoord(feature.geometry.coordinates[0]),
    ...(feature.properties.code && {
      code: { value: feature.properties.code, error: undefined }
    }),
    ...(feature.properties.description && {
      description: { value: feature.properties.description, error: undefined }
    }),
  }));
}

/** Load the project's stops */
export function useLoadStops() {
  useProjectLoad('stops', fetchStops, StopActions.setStops);
}
