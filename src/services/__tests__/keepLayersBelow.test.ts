import { describe, expect, it, vi } from 'vitest';
import { firstLabelLayer, keepLayersBelow } from '../keepLayersBelow';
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

describe('route lines below the map style\'s names', () => {
    // Roughly streets-v12: one-way arrows (icons only) among the roads and bridges, then the names
    const STYLE = [
        { id: 'land', type: 'background' }, { id: 'road-primary', type: 'line' },
        { id: 'road-oneway-arrow', type: 'symbol', layout: { 'icon-image': 'oneway' } },
        { id: 'bridge-primary', type: 'line' }, { id: 'bridge-oneway-arrow', type: 'symbol', layout: { 'icon-image': 'oneway' } },
        { id: 'road-label', type: 'symbol', layout: { 'text-field': ['get', 'name'] } },
        { id: 'settlement-label', type: 'symbol', layout: { 'text-field': ['get', 'name'] } },
        { id: 'routes-casing', type: 'line' }, { id: 'routes-line', type: 'line' },
        { id: 'plan-lines', type: 'line' }, { id: 'map-labels', type: 'symbol', layout: { 'text-field': ['get', 'name'] } },
    ];
    const withStyle = (order: string[]) => Object.assign(fakeMap(order), {
        getStyle: () => ({ layers: order.map(id => STYLE.find(l => l.id === id)!) }),
    });

    it('the first layer with text is the one to stay below (icon-only arrows do not count)', () => {
        expect(firstLabelLayer(withStyle(STYLE.map(l => l.id)) as unknown as LayerBelowMap)).toEqual(['road-label']);
        expect(firstLabelLayer(withStyle(['land', 'road-primary']) as unknown as LayerBelowMap)).toEqual([]);
    });

    it('moves the route lines (in order) above the bridges and below the road and place names; our own layers keep their order', () => {
        const order = STYLE.map(l => l.id);
        keepLayersBelow(withStyle(order) as unknown as LayerBelowMap, ['routes-casing', 'routes-line'], firstLabelLayer);
        expect(order).toEqual([
            'land', 'road-primary', 'road-oneway-arrow', 'bridge-primary', 'bridge-oneway-arrow',
            'routes-casing', 'routes-line', 'road-label', 'settlement-label', 'plan-lines', 'map-labels',
        ]);
    });

    it('works the names out again after a style change', () => {
        const order = ['land', 'road-label', 'routes-casing'];
        const map = withStyle(order);
        keepLayersBelow(map as unknown as LayerBelowMap, ['routes-casing'], firstLabelLayer);
        expect(order).toEqual(['land', 'routes-casing', 'road-label']);
        // A new style, with its own names, and the lines added on top again
        order.splice(0, order.length, 'land', 'bridge-primary', 'settlement-label', 'routes-casing');
        map.emit('style.load');
        expect(order).toEqual(['land', 'bridge-primary', 'routes-casing', 'settlement-label']);
    });
});
