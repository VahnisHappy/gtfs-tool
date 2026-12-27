import { useDispatch, useSelector } from "react-redux";
import type { RootState } from "../store"
import { StopActions, RouteActions, MapActions } from "../store/actions";
import { addAreaVertex, setStationPlanPointA, setStationPlanPointB, setMode, setViaPoints } from "../store/slices/appSlice";
import { insertViaPoint } from "../services/planner/routeSuggestion";
import { useMoveOpenStop } from "../hooks/useMoveOpenStop";
import { useOpenStop } from "../hooks/useStopPanel";
import { PLANNER_DRAWING_MODES } from "../data";
import { selectEditedRoute } from "../store/slices/routeSlice";
import type { Point, StopIndex } from "../types";
import { geoApi } from "../services/api";
import { useCallback, useEffect, useMemo, useRef } from "react";
import MapDisplay from "./organisms/MapDisplay";
import StopDisplay from "./molecules/StopDisplay";
import PathDisplay from "./organisms/PathDisplay";
import AreaDisplay from "./organisms/planner/AreaDisplay";
import PolygonResultsPanel from "./organisms/planner/PolygonResultsPanel";
import StationPlanDisplay from "./organisms/planner/StationPlanDisplay";
import MapLabelsDisplay from "./organisms/MapLabelsDisplay";
import SectionErrorBoundary from "./organisms/SectionErrorBoundary";
import RouteLegend from "./organisms/planner/RouteLegend";
import { useEditedRouteShape } from "../hooks/useEditedRouteShape";
import { useOpenRoute } from "../hooks/useRoutePanel";
import type { MapMouseEvent } from "react-map-gl/mapbox";

export default function Map() {
  const dispatch = useDispatch()
  const { mode, stationPlanPointA, stationPlanPointB, viaPoints } = useSelector((state: RootState) => state.appState)
  const stops = useSelector((state: RootState) => state.stopState.data)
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

  // Placing a new stop ('mark', while its panel is open): every click puts it there, the
  // first one adds its marker
  const handleMark = useMoveOpenStop()

  // Add the clicked stop to the route being drawn, by its stop_id
  const handleDrawPath = (stop: StopIndex) => {
    const stopId = stops[stop]?.id.value
    if (stopId) dispatch(RouteActions.addStopToRoute(stopId))
  }

  const currentEditedRoute = useSelector(selectEditedRoute)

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

  /**
   * A click at `point` while placing something: a new stop, an area vertex, point A or B,
   * or a via point. What a map click does, and a click on a stop in the planner's drawing
   * modes (PLANNER_DRAWING_MODES).
   */
  const placeAt = useCallback((point: Point) => {
    if (mode === 'mark') {
      handleMark(point)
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
  }, [mode, stationPlanPointA, stationPlanPointB, viaPoints, handleMark, dispatch])

  const handleMapDisplayClick = useCallback((e: MapMouseEvent) => {
    // Only clicks on the map itself (markers handle their own)
    const target = e.originalEvent.target as HTMLElement
    if (target !== e.target.getCanvas()) return
    placeAt(e.lngLat as Point)
  }, [placeAt])

  /** A route line clicked (only with no drawing or placing mode on): open that route, or close it */
  const openRoute = useOpenRoute()
  const routes = useSelector((state: RootState) => state.routeState.data)
  const handleRouteClick = useCallback((key: string) => {
    const index = routes.findIndex(r => r.id.value === key)
    if (index >= 0) openRoute(index)
  }, [routes, openRoute])

  /** The stops list's handler: select and open the stop, or close the one that is open */
  const openStop = useOpenStop()

  const handleDisplayStopClick = (index: number, point: Point | null) => {
    // Placing a new stop: a click on another stop's marker places it there instead of opening that stop
    if (mode === 'mark') {
      const clicked = stops[index]
      if (clicked) handleMark({ lat: clicked.lat, lng: clicked.lng })
      return
    }
    // Drawing the planner's area or points: the click places a vertex or point where it is,
    // as on the map; the stop isn't selected
    if (PLANNER_DRAWING_MODES.includes(mode)) {
      if (point) placeAt(point)
      return
    }

    if (mode === 'draw') {
      // Drawing a route: select the clicked stop and add it to the route
      dispatch(StopActions.selectStop(stops[index] ? index : null))
      if (!currentEditedRoute) {
        console.error('No route being edited! Click "New Route" first.')
        return
      }
      handleDrawPath(index)
      return
    }

    // Otherwise as in the stops list: open the stop, or close it when it is the open one
    openStop(index)
  }

  return (
    <div className="w-full h-full" style={{ position: `relative` }}>
      {/* A map error shows a small notice; the panels stay up */}
      <SectionErrorBoundary what="the map" placement="fill">
        <MapDisplay onClick={handleMapDisplayClick} stops={stopsGeoJSON} cursor={mode === 'mark' ? 'crosshair' : undefined}>
          <StopDisplay onClick={handleDisplayStopClick} />
          <PathDisplay lineWidth={3} onRouteClick={mode === 'view' ? handleRouteClick : undefined} />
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