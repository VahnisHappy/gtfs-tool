import { describe, expect, it, vi } from 'vitest';
import { keepLayerOnTop } from '../keepLayerOnTop';
import type { LayerOrderMap } from '../keepLayerOnTop';

type Event = 'style.load' | 'styledata' | 'idle';

/** A map like Mapbox's: touching the style before it has loaded throws */
function mockMap() {
    let loaded = false;
    const order: string[] = [];
    const listeners = new Map<Event, Set<() => void>>();
    const checkLoaded = () => { if (!loaded) throw new Error('Style is not done loading'); };
    const fire = (type: Event) => [...(listeners.get(type) ?? [])].forEach(l => l());
    const map = {
        isStyleLoaded: () => loaded,
        getLayer: (id: string) => { checkLoaded(); return order.includes(id) ? { id } : undefined; },
        moveLayer: vi.fn((id: string) => {
            checkLoaded();
            order.splice(order.indexOf(id), 1);
            order.push(id);
        }),
        getStyle: () => { checkLoaded(); return { layers: order.map(id => ({ id })) }; },
        on: (type: Event, l: () => void) => { if (!listeners.has(type)) listeners.set(type, new Set()); listeners.get(type)!.add(l); },
        off: (type: Event, l: () => void) => { listeners.get(type)?.delete(l); },
        style: { _order: order },
    } satisfies LayerOrderMap & { getStyle: () => unknown };
    return {
        map, order, fire,
        listenerCount: () => [...listeners.values()].reduce((n, s) => n + s.size, 0),
        /** A (new) style finished loading with these layers */
        loadStyle(layers: string[]) { order.splice(0, order.length, ...layers); loaded = true; fire('style.load'); },
        unload() { loaded = false; },
        addLayer(id: string) { order.push(id); fire('styledata'); },
    };
}

describe('keeping the label layer on top', () => {
    it('does nothing while the style is loading, then moves the labels up on style.load', () => {
        const m = mockMap();
        expect(() => keepLayerOnTop(m.map, 'map-labels')).not.toThrow();
        expect(m.map.moveLayer).not.toHaveBeenCalled();
        expect(() => m.fire('styledata')).not.toThrow();
        expect(() => m.fire('idle')).not.toThrow();

        m.loadStyle(['background', 'map-labels', 'area-dots', 'area-dot-labels']);
        expect(m.order[m.order.length - 1]).toBe('map-labels');
    });

    it('a layer added later goes under the labels at the next idle; no endless moving', () => {
        const m = mockMap();
        keepLayerOnTop(m.map, 'map-labels');
        m.loadStyle(['background', 'map-labels']);
        m.addLayer('station-plan-station-circles');
        m.fire('idle');
        expect(m.order[m.order.length - 1]).toBe('map-labels');
        const moves = m.map.moveLayer.mock.calls.length;
        // Moving fires styledata; the next idle sees the labels on top and leaves them
        m.fire('styledata');
        m.fire('idle');
        m.fire('idle');
        expect(m.map.moveLayer).toHaveBeenCalledTimes(moves);
    });

    it('switching styles quickly never throws and ends with the labels on top', () => {
        const m = mockMap();
        keepLayerOnTop(m.map, 'map-labels');
        for (let i = 0; i < 5; i++) {
            m.unload();
            expect(() => { m.fire('styledata'); m.fire('idle'); m.addLayer('area-dots'); }).not.toThrow();
            m.loadStyle(['background', 'road-label', 'map-labels', 'area-dots']);
            m.fire('idle');
            expect(m.order[m.order.length - 1]).toBe('map-labels');
        }
    });

    it('without a readable order it still moves once per style load, never in a loop', () => {
        const m = mockMap();
        const map = { ...m.map, style: null };
        keepLayerOnTop(map, 'map-labels');
        m.loadStyle(['map-labels', 'area-dots']);
        expect(m.map.moveLayer).toHaveBeenCalledTimes(1);
        m.fire('styledata');
        m.fire('idle');
        expect(m.map.moveLayer).toHaveBeenCalledTimes(1);
    });

    it('removes its listeners', () => {
        const m = mockMap();
        const stop = keepLayerOnTop(m.map, 'map-labels');
        expect(m.listenerCount()).toBe(3);
        stop();
        expect(m.listenerCount()).toBe(0);
    });
});
