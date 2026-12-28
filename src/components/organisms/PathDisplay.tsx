import { useSelector } from "react-redux";
import type { RootState } from "../../store";
import { Layer, Source, useMap } from "react-map-gl/mapbox";
import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { FADE_OPACITY, routeFocus } from "../../services/stopHighlight";
import { selectEditedRoute } from "../../store/slices/routeSlice";
import { routeLineFeatures, ROUTE_CLICK_LAYERS, ROUTE_LAYERS, routeKeyAt } from "../../services/routeLines";
import { useIsDarkMap } from "../../hooks/useMapTheme";
import { ROUTE_CASING } from "../../theme/colors";
import { firstLabelLayer, keepLayersBelow } from "../../services/keepLayersBelow";
import type { LayerBelowMap } from "../../services/keepLayersBelow";
import type { ExpressionSpecification, FilterSpecification } from "mapbox-gl";

export type PathDisplayProps = {
    lineWidth: number
    /**
     * A click on a route line (the top one where lines overlap), by its key (the route id);
     * the pointer shows the lines can be clicked. Unset: lines are not clickable (a drawing
     * or placing mode is on).
     */
    onRouteClick?: (key: string) => void
}

/** The casing on each side of a line (px) */
const CASING_EACH_SIDE = 1.5;
/** The route layers, bottom to top: kept in this order below the map's road and place names */
const ROUTE_LAYER_ORDER = [ROUTE_LAYERS.casing, ROUTE_LAYERS.line, ROUTE_LAYERS.focusCasing, ROUTE_LAYERS.focusLine];

/**
 * The route lines: full colour (overlapping colours don't mix), each with a casing of
 * 1.5 px a side (white on the light and streets maps, the land colour on the dark one),
 * all casings below all lines, round joins and caps. A focused route (a hovered routes-list
 * row, an open route or trip: routeFocus) is drawn again on top; the others and their
 * casings fade to about 25 %. Focus changes only touch paint and filter, never the data.
 * All of them sit below the map style's names (roads, places) and above its roads and
 * bridges; our own layers (planner, stop names) stay above them.
 */
export default function PathDisplay({ lineWidth, onRouteClick }: PathDisplayProps) {
    const saved = useSelector((state: RootState) => state.routeState.data);
    // A new route being drawn is drawn too (it isn't in the list until it's saved)
    const draft = useSelector((state: RootState) => state.routeState.draft);
    const edited = useSelector(selectEditedRoute);
    const stops = useSelector((state: RootState) => state.stopState.data);
    const focus = useSyncExternalStore(routeFocus.subscribe, routeFocus.get);
    const dark = useIsDarkMap();

    const data = useMemo(() => routeLineFeatures(saved, edited ?? null, draft ?? null, stops), [saved, edited, draft, stops]);

    // Clicks and the pointer on the lines, while they're clickable. The pointer is set on the
    // canvas only while over a line, and only a pointer set here is taken off (never a crosshair)
    const { current: mapRef } = useMap();
    // Below the style's road and place names, also after a style change
    useEffect(() => {
        const map = mapRef?.getMap();
        if (!map) return;
        return keepLayersBelow(map as unknown as LayerBelowMap, ROUTE_LAYER_ORDER, firstLabelLayer);
    }, [mapRef]);
    const onClickRef = useRef(onRouteClick);
    useEffect(() => { onClickRef.current = onRouteClick; });
    const clickable = !!onRouteClick;
    useEffect(() => {
        const map = mapRef?.getMap();
        if (!map || !clickable) return;
        const canvas = map.getCanvas();
        const layers = () => ROUTE_CLICK_LAYERS.filter(id => map.getLayer(id));
        const onMove = (e: mapboxgl.MapMouseEvent) => {
            if (e.originalEvent.buttons) return; // panning
            const over = routeKeyAt(map, e.point, layers()) !== null;
            if (over) canvas.style.cursor = 'pointer';
            else if (canvas.style.cursor === 'pointer') canvas.style.cursor = '';
        };
        const onClick = (e: mapboxgl.MapMouseEvent) => {
            // Markers (stops) handle their own clicks
            if (e.originalEvent.target !== canvas) return;
            const key = routeKeyAt(map, e.point, layers());
            if (key !== null) onClickRef.current?.(key);
        };
        map.on('mousemove', onMove);
        map.on('click', onClick);
        return () => {
            map.off('mousemove', onMove);
            map.off('click', onClick);
            if (canvas.style.cursor === 'pointer') canvas.style.cursor = '';
        };
    }, [mapRef, clickable]);

    const focusKey = focus?.routeId ?? null;
    const casingColor = dark ? ROUTE_CASING.dark : ROUTE_CASING.light;
    const layout = { 'line-join': 'round', 'line-cap': 'round' } as const;
    // With a focus, the focused route's own line below is hidden (it's drawn on top) and the rest fade
    const baseOpacity: number | ExpressionSpecification = focusKey === null ? 1 : ['case', ['==', ['get', 'key'], focusKey], 0, FADE_OPACITY];
    const focusFilter: FilterSpecification = ['==', ['get', 'key'], focusKey ?? ''];
    const casing = { 'line-color': casingColor, 'line-width': lineWidth + 2 * CASING_EACH_SIDE };
    const line = { 'line-color': ['get', 'color'] as ExpressionSpecification, 'line-width': lineWidth };

    return (
        <Source id="routes" type="geojson" data={data}>
            <Layer id={ROUTE_LAYERS.casing} type="line" layout={layout} paint={{ ...casing, 'line-opacity': baseOpacity }} />
            <Layer id={ROUTE_LAYERS.line} type="line" layout={layout} paint={{ ...line, 'line-opacity': baseOpacity }} />
            <Layer id={ROUTE_LAYERS.focusCasing} type="line" layout={layout} filter={focusFilter} paint={casing} />
            <Layer id={ROUTE_LAYERS.focusLine} type="line" layout={layout} filter={focusFilter} paint={line} />
        </Source>
    );
}
