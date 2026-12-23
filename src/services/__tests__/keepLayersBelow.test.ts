import { describe, expect, it, vi } from 'vitest';
import { keepLayersBelow } from '../keepLayersBelow';
import type { LayerBelowMap } from '../keepLayersBelow';

function fakeMap(order: string[]) {
    const handlers: Record<string, (() => void)[]> = {};
    const map = {
        style: { _order: order },
        isStyleLoaded: () => true,
        getLayer: (id: string) => (order.includes(id) ? {} : undefined),
        moveLayer: vi.fn((id: string, before?: string) => {
            order.splice(order.indexOf(id), 1);
            order.splice(before ? order.indexOf(before) : order.length, 0, id);
        }),
        on: (type: string, h: () => void) => { (handlers[type] ??= []).push(h); },
        off: vi.fn(),
        emit: (type: string) => handlers[type]?.forEach(h => h()),
    };
    return map;
}

describe('keepLayersBelow', () => {
    it('moves POI layers added after the stops under them, keeping their order', () => {
        const order = ['base', 'stops', 'stations', 'dots', 'dot-labels', 'labels'];
        const map = fakeMap(order);
        keepLayersBelow(map as unknown as LayerBelowMap, ['dots', 'dot-labels'], ['stops', 'stations']);
        expect(order).toEqual(['base', 'dots', 'dot-labels', 'stops', 'stations', 'labels']);
    });

    it('does nothing when they are already below, or a side is missing', () => {
        const order = ['dots', 'stops'];
        const map = fakeMap(order);
        keepLayersBelow(map as unknown as LayerBelowMap, ['dots'], ['stops', 'stations']);
        expect(map.moveLayer).not.toHaveBeenCalled();
        const lone = fakeMap(['dots']);
        keepLayersBelow(lone as unknown as LayerBelowMap, ['dots'], ['stops']);
        expect(lone.moveLayer).not.toHaveBeenCalled();
    });

    it('checks again when the map is idle after layers changed', () => {
        const order = ['dots'];
        const map = fakeMap(order);
        keepLayersBelow(map as unknown as LayerBelowMap, ['dots'], ['stops']);
        order.unshift('stops');
        map.emit('styledata');
        map.emit('idle');
        expect(order).toEqual(['dots', 'stops']);
    });
});
