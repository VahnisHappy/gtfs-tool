import { useDispatch, useSelector } from "react-redux";
import type { RootState } from "../store"
import { StopActions, AppActions, RouteActions, MapActions } from "../store/actions";
import { addAreaVertex, setStationPlanPointA, setStationPlanPointB, setMode, setViaPoints } from "../store/slices/appSlice";
import { insertViaPoint } from "../services/routeSuggestion";
import { createStop } from "../factory";
import { nextFreeStopId } from "../services/uniqueIds";
import type { Point, StopIndex } from "../types";
import { geoApi } from "../services/api";
import { useCallback, useEffect, useMemo, useRef } from "react";
import MapDisplay from "./organisms/MapDisplay";
import StopDisplay from "./molecules/StopDisplay";
import PathDisplay from "./organisms/PathDisplay";
import AreaDisplay from "./organisms/AreaDisplay";
import PolygonResultsPanel from "./organisms/PolygonResultsPanel";
import StationPlanDisplay from "./organisms/StationPlanDisplay";
import MapLabelsDisplay from "./organisms/MapLabelsDisplay";
import SectionErrorBoundary from "./organisms/SectionErrorBoundary";
import RouteLegend from "./molecules/RouteLegend";
import { useEditedRouteShape } from "../hooks/useEditedRouteShape";
import type { MapMouseEvent } from "react-map-gl/mapbox";

export default function Map() {
  const dispatch = useDispatch()
  const { mode, stationPlanPointA, stationPlanPointB, viaPoints } = useSelector((state: RootState) => state.appState)
  const stops = useSelector((state: RootState) => state.stopState.data)
  const routes = useSelector((state: RootState) => state.routeState.data)
  const currentRoute = useSelector((state: RootState) => state.routeState.currentRoute)
  const { data: agencies, activeAgencyId } = useSelector((state: RootState) => state.agencyState)
  const { viewState } = useSelector((state: RootState) => state.mapState)

  const activeAgency = useMemo(() => agencies.find(a => a.id.value === activeAgencyId), [agencies, activeAgencyId]);

  const prevAgencyIdForMap = useRef<string | null>(null);

  // When agency changes, load that project's saved viewport
  useEffect(() => {
    if (!activeAgencyId) return;
    if (prevAgencyIdForMap.current === activeAgencyId) return;
    prevAgencyIdForMap.current = activeAgencyId;

    // Load saved viewport for this project
    dispatch(MapActions.loadAgencyViewport(activeAgencyId));
  }, [activeAgencyId, dispatch]);

  const hasInitializedMapForAgency = useRef<string | null>(null);

  // Fallback: if no saved viewport exists for this agency, geocode from timezone
  useEffect(() => {
    if (!activeAgencyId) return;
    if (viewState) return; // Already have a viewport (loaded from localStorage)
    if (stops.length > 0) return; // Stops exist, map will auto-fit
    if (!activeAgency?.timezone?.value) return;
    if (hasInitializedMapForAgency.current === activeAgencyId) return;

    const timezoneName = activeAgency.timezone.value.split('/').pop()?.replace(/_/g, ' ') || activeAgency.timezone.value;

    geoApi.geocode(timezoneName)
      .then(results => {
        if (results.length > 0) {
          dispatch(MapActions.flyToLocation({ lat: results[0].lat, lng: results[0].lon, zoom: 6 }));
          hasInitializedMapForAgency.current = activeAgencyId;
        }
      })
      .catch(err => console.error("Error fetching timezone location:", err));
  }, [stops.length, activeAgency, activeAgencyId, dispatch, viewState]);

  const selectedStop = useSelector((state: RootState) => state.appState.selectedStop)

  const handleMark = (point: Point) => {
    // The new stop gets its free stop_id now (chosen when "new stop" was clicked), so a
    // route can use it before it is saved
    const id = selectedStop?.mode === 'new' && selectedStop.id?.value
      ? selectedStop.id.value
      : nextFreeStopId(stops.map(s => s.id.value))
    const placeholderStop = createStop(point, id);
    dispatch(StopActions.addStop(placeholderStop))
    // Store both coordinates and the index of the newly added stop
    dispatch(AppActions.updateStopCoordinates({ lat: point.lat, lng: point.lng, stopIndex: stops.length }))
    dispatch(AppActions.setMode('view'))
  }

  // Add the clicked stop to the route being drawn, by its stop_id
  const handleDrawPath = (stop: StopIndex) => {
    const stopId = stops[stop]?.id.value
    if (stopId) dispatch(RouteActions.addStopToRoute(stopId))
  }

  const currentEditedRoute = routes.find(route => route.edit)

  // The edited route's shape: kept while its stop sequence is unchanged, routed stop to
  // stop (OSRM) once it changes; failed segments are reported to the route panel
  useEditedRouteShape()

  const stopsGeoJSON = useMemo(() => {
    return {
      type: 'FeatureCollection' as const,
      features: stops.map(stop => ({
        type: 'Feature' as const,
        geometry: {
          type: 'Point' as const,
          coordinates: [stop.lng, stop.lat]
        },
        properties: {
          id: stop.id.value,
          name: stop.name.value
        }
      }))
    };
  }, [stops])

  const handleMapDisplayClick = useCallback((e: MapMouseEvent) => {
    const target = e.originalEvent.target as HTMLElement
    if (target !== e.target.getCanvas()) return
    const point = e.lngLat as Point

    console.log('Map clicked at:', {
      latitude: point.lat,
      longitude: point.lng,
      mode: mode
    })

    if (mode === 'mark') {
      handleMark(point)
      console.log('Added stop')
    } else if (mode === 'area') {
      dispatch(addAreaVertex({ lat: point.lat, lng: point.lng }))
    } else if (mode === 'pickA') {
      dispatch(setStationPlanPointA({ lat: point.lat, lng: point.lng }))
      dispatch(setMode('view'))
    } else if (mode === 'pickB') {
      dispatch(setStationPlanPointB({ lat: point.lat, lng: point.lng }))
      dispatch(setMode('view'))
    } else if (mode === 'addVia' && stationPlanPointA && stationPlanPointB) {
      // Adjusting the suggested route: new via point where it adds the least detour
      dispatch(setViaPoints(insertViaPoint(stationPlanPointA, viaPoints, stationPlanPointB, { lat: point.lat, lng: point.lng })))
    }
  }, [mode, stationPlanPointA, stationPlanPointB, viaPoints])

  const handleDisplayStopClick = (index: number) => {
    console.log('Stop clicked:', {
      index,
      mode,
      stop: stops[index],
      currentRoute: currentRoute,
      currentEditedRoute: currentEditedRoute
    })

    // Select the clicked stop; the map stays where it is
    const currentSelected = stops[index] ? index : null;
    dispatch(StopActions.selectStop(currentSelected));

    if (mode === 'draw') {
      if (!currentEditedRoute) {
        console.error('No route being edited! Click "New Route" first.')
        return
      }
      handleDrawPath(index)
    }
  }

  return (
    <div className="w-full h-full" style={{ position: `relative` }}>
      {/* A map error shows a small notice; the panels stay up */}
      <SectionErrorBoundary what="the map" placement="fill">
        <MapDisplay onClick={handleMapDisplayClick} stops={stopsGeoJSON}>
          <StopDisplay onClick={handleDisplayStopClick} />
          <PathDisplay lineWidth={3} />
          <AreaDisplay />
          <StationPlanDisplay />
          <MapLabelsDisplay />
        </MapDisplay>
      </SectionErrorBoundary>
      <RouteLegend />
      <PolygonResultsPanel />
    </div>
  )
}