import type { LayerOrderMap } from './keepLayerOnTop';

/** keepLayerOnTop's map, with moveLayer's beforeId (and the style's layers, for firstLabelLayer) */
export type LayerBelowMap = Omit<LayerOrderMap, 'moveLayer'> & {
    moveLayer(id: string, beforeId?: string): void;
    getStyle?(): { layers?: readonly { id: string, type: string, layout?: Record<string, unknown> }[] } | undefined;
};

/**
 * The map style's first layer that draws text (road, place and POI names), in drawing
 * order: what route lines go below. Icon-only symbols (one-way arrows on roads and
 * bridges) don't count, so lines stay above the bridges. [] when the style has none.
 */
export function firstLabelLayer(map: LayerBelowMap): string[] {
    const label = map.getStyle?.()?.layers?.find(layer => layer.type === 'symbol' && layer.layout?.['text-field'] !== undefined);
    return label ? [label.id] : [];
}

/**
 * Keep the layers `ids` (in their order) below the lowest of the layers
 * `above` that the map has: the POI dots under the stops, whichever was added
 * first. `above` can be worked out on each check (a style's own layers change with
 * the style). Checked like keepLayerOnTop: after a style change, and once the map
 * is idle after layers changed; nothing is touched until the style has
 * loaded. When the order can't be read, the layers are moved once per style
 * load. Returns a function that removes the listeners.
 */
export function keepLayersBelow(map: LayerBelowMap, ids: readonly string[], above: readonly string[] | ((map: LayerBelowMap) => readonly string[])): () => void {
    let stale = true;
    let movedThisStyle = false;

    const run = () => {
        if (!stale) return;
        try {
            if (!map.isStyleLoaded()) return;
            stale = false;
            const present = ids.filter(id => map.getLayer(id));
            const targets = (typeof above === 'function' ? above(map) : above).filter(id => map.getLayer(id));
            if (present.length === 0 || targets.length === 0) return;
            const order = map.style?._order;
            if (Array.isArray(order)) {
                const lowest = targets.reduce((a, b) => (order.indexOf(a) <= order.indexOf(b) ? a : b));
                const limit = order.indexOf(lowest);
                if (present.every(id => order.indexOf(id) < limit)) return;
                present.forEach(id => map.moveLayer(id, lowest));
            } else if (!movedThisStyle) {
                present.forEach(id => map.moveLayer(id, targets[0]));
                movedThisStyle = true;
            }
        } catch (error) {
            stale = true;
            console.error(`Couldn't keep the layers ${ids.join(', ')} below the others:`, error);
        }
    };
    const onStyleLoad = () => { stale = true; movedThisStyle = false; run(); };
    const onStyleData = () => { stale = true; };

    map.on('style.load', onStyleLoad);
    map.on('styledata', onStyleData);
    map.on('idle', run);
    run();
    return () => {
        map.off('style.load', onStyleLoad);
        map.off('styledata', onStyleData);
        map.off('idle', run);
    };
}
