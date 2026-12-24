import { Source, Layer } from 'react-map-gl/mapbox';
import { useMemo } from 'react';
import type { Point } from '../../../types';
import { useMapTheme } from '../../../hooks/useMapTheme';
import { PALETTE } from '../../../theme/colors';

export type AreaDrawLayerProps = {
    /** Prefix of the map source and layer ids (unique per area) */
    id: string;
    vertices: Point[];
    /** Finished: solid outline (unless `dashed`), no corner markers */
    closed: boolean;
    /** Always draw the outline dashed */
    dashed?: boolean;
    /** Fill opacity of a finished / unfinished area (0: no fill) */
    fillOpacity?: { closed: number, open: number };
    /** Show the corners after the area is finished */
    showVerticesWhenClosed?: boolean;
};

/** An area drawn on the map corner by corner: fill, outline and corner markers */
export default function AreaDrawLayer({
    id, vertices, closed, dashed = false, fillOpacity = { closed: 0.25, open: 0.15 }, showVerticesWhenClosed = true,
}: AreaDrawLayerProps) {
    const { area: AREA_COLOR } = useMapTheme();
    const shapeGeoJSON = useMemo(() => {
        if (vertices.length < 2) return null;
        const coordinates = vertices.map(v => [v.lng, v.lat]);
        // 3+ corners: a polygon (ring closed back to the first corner); 2: a line
        const geometry = vertices.length >= 3
            ? { type: 'Polygon' as const, coordinates: [[...coordinates, coordinates[0]]] }
            : { type: 'LineString' as const, coordinates };
        return {
            type: 'FeatureCollection' as const,
            features: [{ type: 'Feature' as const, geometry, properties: {} }],
        };
    }, [vertices]);

    const vertexGeoJSON = useMemo(() => ({
        type: 'FeatureCollection' as const,
        features: vertices.map((v, i) => ({
            type: 'Feature' as const,
            geometry: { type: 'Point' as const, coordinates: [v.lng, v.lat] },
            properties: { index: i },
        })),
    }), [vertices]);

    if (vertices.length === 0) return null;
    const opacity = closed ? fillOpacity.closed : fillOpacity.open;

    return (
        <>
            {shapeGeoJSON && (
                <Source id={`${id}-draw`} type="geojson" data={shapeGeoJSON}>
                    {vertices.length >= 3 && opacity > 0 && (
                        <Layer id={`${id}-fill`} type="fill" paint={{ 'fill-color': AREA_COLOR, 'fill-opacity': opacity }} />
                    )}
                    <Layer
                        id={`${id}-outline`}
                        type="line"
                        paint={{
                            'line-color': AREA_COLOR,
                            'line-width': 2,
                            'line-dasharray': closed && !dashed ? [1] : [2, 2],
                        }}
                    />
                </Source>
            )}
            {(!closed || showVerticesWhenClosed) && (
                <Source id={`${id}-vertices`} type="geojson" data={vertexGeoJSON}>
                    <Layer
                        id={`${id}-vertex-points`}
                        type="circle"
                        paint={{
                            'circle-radius': 6,
                            'circle-color': PALETTE.white,
                            'circle-stroke-color': AREA_COLOR,
                            'circle-stroke-width': 2,
                        }}
                    />
                </Source>
            )}
        </>
    );
}
