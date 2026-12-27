/** The parts of a Mapbox map that keepLayerOnTop uses */
export type LayerOrderMap = {
    isStyleLoaded(): boolean;
    getLayer(id: string): unknown;
    moveLayer(id: string): void;
    on(type: 'style.load' | 'styledata' | 'idle', listener: () => void): unknown;
    off(type: 'style.load' | 'styledata' | 'idle', listener: () => void): unknown;
    /** Mapbox's style, whose layer ids in drawing order are `_order` (internal, read only if there) */
    style?: { _order?: readonly string[] } | null;
};

/**
 * Keep layer `id` the top layer of the map: after every style change
 * ('style.load'), and when other layers are added ('styledata'; checked once
 * the map is idle). Nothing touches the style until it has loaded
 * (isStyleLoaded), so it never throws "Style is not done loading"; the next
 * 'style.load' or 'idle' runs it then. The whole style is never read: the
 * layer is checked with getLayer and brought up with moveLayer, only when
 * another layer is above it (or, when the order can't be read, once per
 * style load). Returns a function that removes the listeners.
 *
 * Several ids: kept on top in that order, the last one topmost (moved together, so
 * they never take turns).
 */
export function keepLayerOnTop(map: LayerOrderMap, ids: string | readonly string[]): () => void {
    const group = typeof ids === 'string' ? [ids] : [...ids];
    const id = group.join(', ');
    /** A layer may have been added since the last check */
    let stale = true;
    /** The order can't be read: move once per style load (moving fires 'styledata' again) */
    let movedThisStyle = false;

    const isOnTop = (): boolean | null => {
        const order = map.style?._order;
        return Array.isArray(order) ? group.every((layer, i) => order[order.length - group.length + i] === layer) : null;
    };

    const run = () => {
        if (!stale) return;
        try {
            if (!map.isStyleLoaded() || !group.every(layer => map.getLayer(layer))) return;
            stale = false;
            const onTop = isOnTop();
            if (onTop === false || (onTop === null && !movedThisStyle)) {
                for (const layer of group) map.moveLayer(layer);
                movedThisStyle = true;
            }
        } catch (error) {
            // Never let a map event take the app down; the next event tries again
            stale = true;
            console.error(`Couldn't keep the "${id}" layer on top:`, error);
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
