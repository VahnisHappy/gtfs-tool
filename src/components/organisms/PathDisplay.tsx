import { useSelector } from "react-redux";
import type { RootState } from "../../store";
import { Layer, Source } from "react-map-gl/mapbox";
import { useMemo } from "react";

export type PathDisplayProps = {
    lineWidth: number
}

export default function PathDisplay({ lineWidth }: PathDisplayProps) {
    const saved = useSelector((state: RootState) => state.routeState.data);
    // A new route being drawn is drawn too (it isn't in the list until it's saved)
    const draft = useSelector((state: RootState) => state.routeState.draft);
    const routes = useMemo(() => (draft ? [...saved, draft] : saved), [saved, draft]);

    if (!routes || routes.length === 0) {
        return null
    }

    return (
        <>
            {routes.map((route, index) => {
                const path = route?.path || [];

                if (path.length < 2) {
                    return null
                }

                const geojson = {
                    type: 'Feature' as const,
                    geometry: {
                        type: 'LineString' as const,
                        coordinates: path.map(point => [point.lng, point.lat])
                    },
                    properties: {}
                }

                // Use stable index-based key to prevent remounting
                const stableKey = `route-${index}`;

                return (
                    <Source
                        key={stableKey}
                        id={`route-source-${index}`}
                        type='geojson'
                        data={geojson}
                    >
                        <Layer
                            id={`route-layer-${index}`}
                            type='line'
                            // Round joins and caps: OSRM's full geometry follows the road's nodes,
                            // and the default miter joins drew them as sharp corners close up
                            layout={{ 'line-join': 'round', 'line-cap': 'round' }}
                            paint={{
                                'line-width': lineWidth,
                                'line-color': route?.color || '#00a8e8',
                                'line-opacity': 0.8
                            }}
                        />
                    </Source>
                )
            })}
        </>
    )
}