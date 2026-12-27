import { useSelector } from "react-redux";
import type { RootState } from "../../store";
import { Layer, Source } from "react-map-gl/mapbox";
import { useMemo, useSyncExternalStore } from "react";
import type { Route } from "../../types";
import { TRIP_FADE_OPACITY, tripFocus } from "../../services/stopHighlight";

export type PathDisplayProps = {
    lineWidth: number
}

/** A route line's opacity: 0.8; while a trip is open (tripFocus), about 25 % of that for the other routes */
const LINE_OPACITY = 0.8;

const lineOf = (route: Route) => ({
    type: 'Feature' as const,
    geometry: { type: 'LineString' as const, coordinates: route.path.map(point => [point.lng, point.lat]) },
    properties: {},
});

export default function PathDisplay({ lineWidth }: PathDisplayProps) {
    const saved = useSelector((state: RootState) => state.routeState.data);
    // A new route being drawn is drawn too (it isn't in the list until it's saved)
    const draft = useSelector((state: RootState) => state.routeState.draft);
    const routes = useMemo(() => (draft ? [...saved, draft] : saved), [saved, draft]);
    // An open trip: its route is drawn again on top, at full strength (below)
    const focus = useSyncExternalStore(tripFocus.subscribe, tripFocus.get);
    const focusRoute = focus ? saved.find(r => r.id.value === focus.routeId && r.path?.length >= 2) : undefined;

    if (!routes || routes.length === 0) {
        return null
    }

    // Round joins and caps: OSRM's full geometry follows the road's nodes, and the default
    // miter joins drew them as sharp corners close up
    const layout = { 'line-join': 'round', 'line-cap': 'round' } as const;

    return (
        <>
            {routes.map((route, index) => {
                const path = route?.path || [];

                if (path.length < 2) {
                    return null
                }

                // Use stable index-based key to prevent remounting
                const stableKey = `route-${index}`;
                // The trip's own route is the one on top; the others fade while a trip is open
                const opacity = !focus ? LINE_OPACITY : route === focusRoute ? 0 : LINE_OPACITY * TRIP_FADE_OPACITY;

                return (
                    <Source
                        key={stableKey}
                        id={`route-source-${index}`}
                        type='geojson'
                        data={lineOf(route)}
                    >
                        <Layer
                            id={`route-layer-${index}`}
                            type='line'
                            layout={layout}
                            paint={{
                                'line-width': lineWidth,
                                'line-color': route?.color || '#00a8e8',
                                'line-opacity': opacity
                            }}
                        />
                    </Source>
                )
            })}
            {/* Added last, so above the other routes */}
            {focusRoute && (
                <Source key="trip-route" id="trip-route-source" type="geojson" data={lineOf(focusRoute)}>
                    <Layer
                        id="trip-route-layer"
                        type="line"
                        layout={layout}
                        paint={{ 'line-width': lineWidth, 'line-color': focusRoute.color || '#00a8e8', 'line-opacity': LINE_OPACITY }}
                    />
                </Source>
            )}
        </>
    )
}
