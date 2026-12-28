import type { MapRef, ViewState, ViewStateChangeEvent } from "react-map-gl/mapbox"
import { Map as Mapbox, NavigationControl } from "react-map-gl/mapbox"
import type { MapData } from "../../types"
import { useDispatch, useStore } from "react-redux"
import { useSelector } from "react-redux"
import type { RootState } from "../../store"
import MapActions from "../../store/slices/mapSlice"
import { useEffect, useRef, useState } from "react"
import 'mapbox-gl/dist/mapbox-gl.css'
import SearchLocation from "../molecules/SearchLocation"
import PlanStationsButton from "./planner/PlanStationsButton"
import MapStyleMenu from "./MapStyleMenu"
import { TOP_CONTROLS_RIGHT } from "../../theme/styles"
import { isAnyDetailOpen } from "../../store/slices/appSlice"
import { followContainerSize } from "../../services/followContainerSize"
import { mapCovers, revealShift } from "../../services/revealMarker"
import { rightPanelOpen, userMovedMapAt, zoomToBoundsPadding, zoomToPoint } from "../../services/mapFocus"
import { prefersReducedMotion } from "../../hooks/usePresence"
import { CONTROL_ZONE_GAP, rightPanelBottom, shouldShiftBottomControls } from "../../services/rightPanelBounds"

export type MapDisplayProps = {
    data?: MapData,
    viewStrate?: ViewState,
    children?: React.ReactNode,
    onClick?: (event: mapboxgl.MapMouseEvent) => void,
    stops?: GeoJSON.FeatureCollection,
    /** The map's cursor (a crosshair while placing a stop); Mapbox's own when unset */
    cursor?: string,
}

/** Top-right map controls moved clear of an open right panel (panel width + 12 px gap); the panel always covers the top */
const TOP_CONTROLS_CLEAR_OF_PANEL = '[&_.mapboxgl-ctrl-top-right]:right-[350px]!'
/**
 * Bottom-right controls (zoom/compass and attribution): slid left by the panel width + 12 px
 * gap, only while the panel reaches down to them; the slide is animated (translate, no layout change)
 */
const BOTTOM_CONTROLS = {
    base: '[&_.mapboxgl-ctrl-bottom-right]:transition-transform [&_.mapboxgl-ctrl-bottom-right]:duration-200 motion-reduce:[&_.mapboxgl-ctrl-bottom-right]:transition-none',
    shifted: '[&_.mapboxgl-ctrl-bottom-right]:-translate-x-[350px]',
} as const

export default function MapDisplay(props: MapDisplayProps) {
    const dispatch = useDispatch()
    const { accessToken, mapStyle, viewState, bounds, flyTo } = useSelector((state: RootState) => state.mapState)
    const activeAgencyId = useSelector((state: RootState) => state.agencyState.activeAgencyId)
    const handleMapClick = (e: mapboxgl.MapMouseEvent) => props.onClick?.(e)
    const handleMove = (e: ViewStateChangeEvent) => dispatch(MapActions.actions.setViewState({ viewState: e.viewState, agencyId: activeAgencyId }))
    // A move the user started (it has their input event; the app's zoom-to calls have none)
    const handleMoveStart = (e: ViewStateChangeEvent) => { if ('originalEvent' in e && e.originalEvent) userMovedMapAt.set(Date.now()) }
    const mapRef = useRef<MapRef | null>(null)
    const [mapLoaded, setMapLoaded] = useState(false)
    const containerRef = useRef<HTMLDivElement>(null)
    const isDetailOpen = useSelector((state: RootState) => isAnyDetailOpen(state.appState))
    const isPlannerOpen = useSelector((state: RootState) => state.appState.isPolygonPanelOpen)
    const isRightPanelOpen = isDetailOpen || isPlannerOpen
    const store = useStore<RootState>()
    /** Read when a zoom-to runs (not a dependency: a panel opening or closing never moves the map) */
    const rightOpenNow = () => rightPanelOpen(store.getState().appState, isAnyDetailOpen(store.getState().appState))

    // Bottom-right controls move aside only while the open right panel reaches into their zone
    // (their top minus a 12 px gap). Re-checked when the panel's bottom edge changes, when the
    // controls change size, and when the window is resized.
    const [bottomControlsShifted, setBottomControlsShifted] = useState(false)
    useEffect(() => {
        const controls = containerRef.current?.querySelector<HTMLElement>('.mapboxgl-ctrl-bottom-right')
        if (!controls || !mapLoaded) return
        const update = () => {
            const zoneTop = controls.getBoundingClientRect().top - CONTROL_ZONE_GAP
            setBottomControlsShifted(shifted => shouldShiftBottomControls({ panelBottom: rightPanelBottom.get(), zoneTop, shifted }))
        }
        const observer = new ResizeObserver(update) // also runs once when observing starts
        observer.observe(controls)
        window.addEventListener('resize', update)
        const unsubscribe = rightPanelBottom.subscribe(update)
        return () => {
            observer.disconnect()
            window.removeEventListener('resize', update)
            unsubscribe()
        }
    }, [mapLoaded])

    // The map's padding stays 0: opening or closing a panel never moves the map (except to
    // reveal the selected stop under it, below). Zoom-to calls
    // (below, and the search) keep their target clear of the panels themselves (mapFocus.ts).

    // Keep the map's canvas the size of its container
    useEffect(() => {
        const container = containerRef.current
        if (!container || !mapLoaded) return
        return followContainerSize(container, () => mapRef.current?.resize())
    }, [mapLoaded])


    // Fit a route or trip into the part of the map the panels leave visible (plus a margin)
    useEffect(() => {
        const map = mapRef.current
        if (!map || !bounds) return
        const padding = zoomToBoundsPadding(rightOpenNow(), { left: 24, right: 24, top: 64, bottom: 40 })
        // Reduced motion: straight there, no animation
        map.fitBounds(bounds, { padding, maxZoom: 16, duration: prefersReducedMotion() ? 0 : 1000 })
    }, [bounds])

    // Fly to location when flyTo changes
    useEffect(() => {
        const map = mapRef.current
        if (!map || !flyTo) return

        // Centred in the part of the map the panels leave visible
        map.flyTo({ ...zoomToPoint([flyTo.lng, flyTo.lat], flyTo.zoom || 16, rightOpenNow()), duration: 1000 })

        // Clear flyTo after animation
        dispatch(MapActions.actions.flyToLocation(null))
    }, [flyTo])

    // A stop just selected, or whose panel just opened, that is under a side panel: pan just
    // enough to reveal it (same zoom). One that is visible, or off screen, moves nothing.
    const selectedStopIndex = useSelector((state: RootState) => state.stopState.selectedIndex ?? null)
    const openStopIndex = useSelector((state: RootState) =>
        state.appState.isStopDetailOpen ? state.appState.selectedStop?.stopIndex ?? null : null)
    const revealed = useRef({ selected: selectedStopIndex, open: openStopIndex })
    useEffect(() => {
        const before = revealed.current
        revealed.current = { selected: selectedStopIndex, open: openStopIndex }
        const index = openStopIndex !== before.open && openStopIndex !== null ? openStopIndex
            : selectedStopIndex !== before.selected ? selectedStopIndex : null
        const map = mapRef.current
        const container = containerRef.current
        const stop = index === null ? undefined : store.getState().stopState.data[index]
        if (!map || !container || !stop) return
        const { panels, controls } = mapCovers(container)
        const shift = revealShift(map.project([stop.lng, stop.lat]), panels, controls, { width: container.clientWidth, height: container.clientHeight })
        // Panning by (x, y) moves what is on the map by (-x, -y)
        if (shift) map.panBy([-shift.x, -shift.y], { duration: 300 })
    }, [selectedStopIndex, openStopIndex, store])

    // Track when map is loaded
    const handleMapLoad = () => {
        console.log('Map loaded')
        setMapLoaded(true)
    }

    useEffect(() => {
        const map = mapRef.current
        if (!map || !map.isStyleLoaded()) return

        const source = map.getSource('stops') as mapboxgl.GeoJSONSource
        if (source && props.stops) {
            source.setData(props.stops)
        }
    }, [props.stops])

    return (
        // The zoom control (Mapbox's .mapboxgl-ctrl-group) sits bottom-right, in the glass style.
        // Mapbox stacks a corner's controls (clear: both) and puts later ones above the
        // attribution, so zoom stays 12 px above it and never covers it. Mapbox's stylesheet is
        // unlayered, so it wins over Tailwind's layered utilities: the properties it sets need
        // `!`. An open right panel floats over the right edge: the top-right controls always move
        // left of it; the bottom-right ones (zoom, attribution) only while the panel reaches them.
        <div ref={containerRef} className={`w-full h-screen relative overflow-hidden ${isRightPanelOpen ? TOP_CONTROLS_CLEAR_OF_PANEL : ''} ${BOTTOM_CONTROLS.base} ${bottomControlsShifted ? BOTTOM_CONTROLS.shifted : ''} [&_.mapboxgl-ctrl-bottom-right_.mapboxgl-ctrl-group]:mb-3! [&_.mapboxgl-ctrl-group]:overflow-hidden [&_.mapboxgl-ctrl-group]:rounded-md! [&_.mapboxgl-ctrl-group]:border [&_.mapboxgl-ctrl-group]:border-glass-border [&_.mapboxgl-ctrl-group]:bg-glass! [&_.mapboxgl-ctrl-group]:shadow-lg! [&_.mapboxgl-ctrl-group]:backdrop-blur-xl dark:[&_.mapboxgl-ctrl-icon]:invert`}>
            <Mapbox
                id="default"
                mapboxAccessToken={accessToken}
                ref={mapRef}
                mapStyle={mapStyle}
                onClick={handleMapClick}
                onMove={handleMove}
                onMoveStart={handleMoveStart}
                onLoad={handleMapLoad}
                cursor={props.cursor}
                customAttribution="© OpenStreetMap contributors"
                {...viewState}
                // Padding is set from the open panels (above), never from the saved view
                padding={undefined}
            >
                <NavigationControl position="bottom-right" />
                {props.children}
            </Mapbox>

            {/* Top-right controls, 12 px apart, fixed in size (the map style and search buttons open popovers below) */}
            <div data-covers-map="control" className={`absolute top-3 z-[1000] flex items-start gap-3 ${TOP_CONTROLS_RIGHT[isRightPanelOpen ? 'open' : 'closed']}`}>
                <PlanStationsButton />
                <MapStyleMenu />
                {mapLoaded && (
                    <SearchLocation map={mapRef.current?.getMap() || null} />
                )}
            </div>
        </div>
    )
}