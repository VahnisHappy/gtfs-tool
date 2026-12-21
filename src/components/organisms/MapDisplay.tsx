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
import PlanStationsButton from "../molecules/PlanStationsButton"
import { MAP_STYLES } from "../../data"
import { MAP_CONTROL } from "../atoms/glass"
import { isAnyDetailOpen } from "../../store/slices/appSlice"
import { followContainerSize } from "../../services/followContainerSize"
import { mapCovers, revealShift } from "../../services/revealMarker"
import { rightPanelOpen, zoomToBoundsPadding, zoomToPoint } from "../../services/mapFocus"
import { CONTROL_ZONE_GAP, rightPanelBottom, shouldShiftBottomControls } from "../../services/rightPanelBounds"
import { TOP_CONTROL_GAP, planButtonCompact } from "../../services/topControlsLayout"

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

/** Where the top-right controls end: 10 px from the right edge, or 12 px left of an open right panel (12 + 338 + 10) */
const TOP_CONTROLS_RIGHT = { closed: 10, open: 360 } as const
const TOP_CONTROLS_RIGHT_CLASS = { closed: 'right-2.5', open: 'right-[360px]' } as const

/** The style switcher, centred between the left panel (344 px) and an open right panel (362 px) */
const SWITCHER_CENTRE = {
    closed: 'left-[calc(50%+172px)]',
    open: 'left-[calc(50%-9px)]',
} as const

export default function MapDisplay(props: MapDisplayProps) {
    const dispatch = useDispatch()
    const { accessToken, mapStyle, viewState, bounds, flyTo } = useSelector((state: RootState) => state.mapState)
    const activeAgencyId = useSelector((state: RootState) => state.agencyState.activeAgencyId)
    const handleMapClick = (e: mapboxgl.MapMouseEvent) => props.onClick?.(e)
    const handleMove = (e: ViewStateChangeEvent) => dispatch(MapActions.actions.setViewState({ viewState: e.viewState, agencyId: activeAgencyId }))
    const mapRef = useRef<MapRef | null>(null)
    const [mapLoaded, setMapLoaded] = useState(false)
    const containerRef = useRef<HTMLDivElement>(null)
    const isDetailOpen = useSelector((state: RootState) => isAnyDetailOpen(state.appState))
    const isPlannerOpen = useSelector((state: RootState) => state.appState.isPolygonPanelOpen)
    const isRightPanelOpen = isDetailOpen || isPlannerOpen
    const store = useStore<RootState>()
    /** Read when a zoom-to runs (not a dependency: a panel opening or closing never moves the map) */
    const rightOpenNow = () => rightPanelOpen(store.getState().appState, isAnyDetailOpen(store.getState().appState))

    // ── Top-right controls ("plan stations", search): they end 10 px from the right edge, or
    // left of an open right panel. The room between them and the style switcher decides whether
    // "plan stations" shows its label, so they never overlap it (the search button never grows;
    // its popover opens below, clear of the switcher).
    const switcherRef = useRef<HTMLDivElement>(null)
    const [topSpace, setTopSpace] = useState<number | null>(null)
    useEffect(() => {
        const container = containerRef.current
        const switcher = switcherRef.current
        if (!container || !switcher) return
        const controlsRight = isRightPanelOpen ? TOP_CONTROLS_RIGHT.open : TOP_CONTROLS_RIGHT.closed
        const measure = () => {
            const end = container.getBoundingClientRect().right - controlsRight
            setTopSpace(Math.floor(end - switcher.getBoundingClientRect().right - TOP_CONTROL_GAP))
        }
        const observer = new ResizeObserver(measure) // also runs once when observing starts
        observer.observe(container)
        observer.observe(switcher)
        return () => observer.disconnect()
    }, [isRightPanelOpen])
    const planCompact = planButtonCompact(topSpace)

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
        map.fitBounds(bounds, { padding, maxZoom: 16, duration: 1000 })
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
        <div ref={containerRef} className={`w-full h-screen relative overflow-hidden ${isRightPanelOpen ? TOP_CONTROLS_CLEAR_OF_PANEL : ''} ${BOTTOM_CONTROLS.base} ${bottomControlsShifted ? BOTTOM_CONTROLS.shifted : ''} [&_.mapboxgl-ctrl-bottom-right_.mapboxgl-ctrl-group]:mb-3! [&_.mapboxgl-ctrl-group]:overflow-hidden [&_.mapboxgl-ctrl-group]:rounded-xl! [&_.mapboxgl-ctrl-group]:border [&_.mapboxgl-ctrl-group]:border-glass-border [&_.mapboxgl-ctrl-group]:bg-glass! [&_.mapboxgl-ctrl-group]:shadow-lg! [&_.mapboxgl-ctrl-group]:backdrop-blur-xl dark:[&_.mapboxgl-ctrl-icon]:invert`}>
            <Mapbox
                id="default"
                mapboxAccessToken={accessToken}
                ref={mapRef}
                mapStyle={mapStyle}
                onClick={handleMapClick}
                onMove={handleMove}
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

            {/* Top-right controls, 12 px apart, fixed in size (the search opens a popover below) */}
            <div data-covers-map="control" className={`absolute top-3 z-[1000] flex items-start gap-3 ${TOP_CONTROLS_RIGHT_CLASS[isRightPanelOpen ? 'open' : 'closed']}`}>
                <PlanStationsButton compact={planCompact} />
                {mapLoaded && (
                    <SearchLocation
                        placeholder="Search for a location"
                        map={mapRef.current?.getMap() || null}
                    />
                )}
            </div>

            {/* Map style selector */}
            {/* Centred in the map area between the floating editor panel and an open right panel */}
            <div ref={switcherRef} data-covers-map="control" className={`absolute top-3 ${SWITCHER_CENTRE[isRightPanelOpen ? 'open' : 'closed']} z-10 flex -translate-x-1/2 items-center gap-1 px-1 ${MAP_CONTROL}`}>
                {MAP_STYLES.map((style) => (
                    <button
                        key={style.id}
                        onClick={() => dispatch(MapActions.actions.setMapStyle(style.id))}
                        title={style.label}
                        className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-edge ${mapStyle === style.id
                            ? 'bg-accent text-accent-ink'
                            : 'text-ink-soft hover:bg-glass-hover hover:text-ink'
                            }`}
                    >
                        {style.label === 'streets' && (
                            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" viewBox="0 0 256 256"><path d="M228.92,49.69a8,8,0,0,0-6.86-1.45L160.93,63.52,99.58,32.84a8,8,0,0,0-5.52-.6l-64,16A8,8,0,0,0,24,56V200a8,8,0,0,0,9.94,7.76l61.13-15.28,61.35,30.68A8.15,8.15,0,0,0,160,224a8,8,0,0,0,1.94-.24l64-16A8,8,0,0,0,232,200V56A8,8,0,0,0,228.92,49.69ZM104,52.94l48,24V203.06l-48-24ZM40,62.25l48-12v127.5l-48,12Zm176,131.5-48,12V78.25l48-12Z"></path></svg>
                        )}
                        {style.label === 'light' && (
                            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" viewBox="0 0 256 256"><path d="M120,40V16a8,8,0,0,1,16,0V40a8,8,0,0,1-16,0Zm72,88a64,64,0,1,1-64-64A64.07,64.07,0,0,1,192,128Zm-16,0a48,48,0,1,0-48,48A48.05,48.05,0,0,0,176,128ZM58.34,69.66A8,8,0,0,0,69.66,58.34l-16-16A8,8,0,0,0,42.34,53.66Zm0,116.68-16,16a8,8,0,0,0,11.32,11.32l16-16a8,8,0,0,0-11.32-11.32ZM192,72a8,8,0,0,0,5.66-2.34l16-16a8,8,0,0,0-11.32-11.32l-16,16A8,8,0,0,0,192,72Zm5.66,114.34a8,8,0,0,0-11.32,11.32l16,16a8,8,0,0,0,11.32-11.32ZM48,128a8,8,0,0,0-8-8H16a8,8,0,0,0,0,16H40A8,8,0,0,0,48,128Zm80,80a8,8,0,0,0-8,8v24a8,8,0,0,0,16,0V216A8,8,0,0,0,128,208Zm112-88H216a8,8,0,0,0,0,16h24a8,8,0,0,0,0-16Z"></path></svg>
                        )}
                        {style.label === 'dark' && (
                            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" viewBox="0 0 256 256"><path d="M233.54,142.23a8,8,0,0,0-8-2,88.08,88.08,0,0,1-109.8-109.8,8,8,0,0,0-10-10,104.84,104.84,0,0,0-52.91,37A104,104,0,0,0,136,224a103.09,103.09,0,0,0,62.52-20.88,104.84,104.84,0,0,0,37-52.91A8,8,0,0,0,233.54,142.23ZM188.9,190.36A88,88,0,0,1,65.64,67.09,89,89,0,0,1,81.2,40.42C75.74,76.43,90.41,114.48,122,146S179.57,180.26,215.58,174.8A89,89,0,0,1,188.9,190.36Z"></path></svg>
                        )}
                        <span>{style.label}</span>
                    </button>
                ))}
            </div>
        </div>
    )
}