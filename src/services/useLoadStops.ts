import { useEffect, useRef } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { stopsApi, setApiAgencyId } from './api';
import { StopActions } from '../store/actions';
import type { Stop } from '../types';
import type { RootState } from '../store';
import { roundCoord } from '../factory';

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

/**
 * Hook to load stops from the backend on app initialization
 * and reload when activeAgencyId changes
 */
export function useLoadStops() {
  const dispatch = useDispatch();
  const activeAgencyId = useSelector((state: RootState) => state.agencyState.activeAgencyId);
  const previousAgencyId = useRef<string | null>(null);

  useEffect(() => {
    // Wait until an agency is selected
    if (!activeAgencyId) return;

    // Only reload if the agency changed
    if (previousAgencyId.current === activeAgencyId) return;

    previousAgencyId.current = activeAgencyId;

    const loadStops = async () => {
      try {
        // Ensure the agency header is set before making the API call
        setApiAgencyId(activeAgencyId);
        console.log('Loading stops from backend for agency:', activeAgencyId);
        const geoJSON = await stopsApi.getAll() as GeoJSONFeatureCollection;
        // Convert GeoJSON features to Stop type
        const stops: Stop[] = geoJSON.features.map((feature) => ({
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

        console.log(`Loaded ${stops.length} stops from backend`);
        
        // Load all stops into Redux store
        dispatch(StopActions.setStops(stops));
        
      } catch (error) {
        console.error('Failed to load stops from backend:', error);
        // Don't throw - allow app to work with empty state
      } finally {
        dispatch(StopActions.setStopsLoaded(activeAgencyId));
      }
    };

    loadStops();
  }, [dispatch, activeAgencyId]);
}