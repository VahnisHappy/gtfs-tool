import { describe, expect, it } from 'vitest';
import { labelObstacleFeatures, mapLabelFeatures, MAP_LABELS_FROM_ZOOM } from '../mapLabels';
import { planStopLabels } from '../planner/planSave';

const stop = (name: string, lat: number, lng: number) => ({ name: { value: name }, lat, lng });
const stops = [stop('Siam', 13.745, 100.534), stop('', 13.75, 100.54), stop('Chit Lom', 13.744, 100.543)];
const base = { stops, selectedIndex: null, drag: null, stations: [], stationNames: null };

describe('stop and station names on the map', () => {
    it('labels each saved stop with its stop_name at its position; unnamed stops get none', () => {
        const { features } = mapLabelFeatures(base);
        expect(features.map(f => f.properties.name)).toEqual(['Siam', 'Chit Lom']);
        expect(features[0].geometry.coordinates).toEqual([100.534, 13.745]);
        expect(features.every(f => !f.properties.selected)).toBe(true);
    });

    it('the selected stop is marked (bold) and placed first', () => {
        const { features } = mapLabelFeatures({ ...base, selectedIndex: 2 });
        const chitLom = features.find(f => f.properties.name === 'Chit Lom')!;
        expect(chitLom.properties.selected).toBe(true);
        expect(chitLom.properties.sortKey).toBeLessThan(features[0].properties.sortKey);
    });

    it('a dragged stop’s label follows the marker', () => {
        const { features } = mapLabelFeatures({ ...base, drag: { index: 0, lat: 13.7461, lng: 100.5352 } });
        expect(features[0].geometry.coordinates).toEqual([100.5352, 13.7461]);
        expect(features[1].geometry.coordinates).toEqual([100.543, 13.744]);
    });

    it('planned stations show the names they get on save, following the naming fields', () => {
        const stations = [{ position: { lat: 13.7, lng: 100.5 } }, { position: { lat: 13.71, lng: 100.51 } }];
        const names = (prefix: string) => planStopLabels('station', prefix, 2, []).map(l => l.name);
        const before = mapLabelFeatures({ ...base, stops: [], stations, stationNames: names('station') });
        expect(before.features.map(f => f.properties.name)).toEqual(['station 1', 'station 2']);
        expect(before.features.every(f => f.properties.kind === 'station')).toBe(true);
        const after = mapLabelFeatures({ ...base, stops: [], stations, stationNames: names('stop') });
        expect(after.features.map(f => f.properties.name)).toEqual(['stop 1', 'stop 2']);
    });

    it('names show from zoom 14 up', () => {
        expect(MAP_LABELS_FROM_ZOOM).toBe(14);
    });
});

describe('while a trip is open', () => {
    const at = (id: string, name: string, lat: number) => ({ id: { value: id }, name: { value: name }, lat, lng: 100 });
    const input = { stops: [at('a', 'Siam', 13.7), at('z', 'Zoo', 13.8)], selectedIndex: null, drag: null, stations: [{ position: { lat: 13.9, lng: 100 } }], stationNames: ['New'] };

    it("fades every name but the trip's stops, and places them last", () => {
        const features = mapLabelFeatures({ ...input, focus: { stopIds: new Set(['a']), fadeStops: true } }).features.map(f => f.properties);
        expect(features.map(p => [p.name, p.faded ?? false, p.sortKey])).toEqual([['Siam', false, 1], ['Zoo', true, 3], ['New', true, 3]]);
    });

    it('without a trip nothing is faded (no property at all)', () => {
        expect(mapLabelFeatures(input).features.every(f => !('faded' in f.properties))).toBe(true);
    });
});

describe('which names win when space is short', () => {
    const at = (id: string, name: string, lat: number) => ({ id: { value: id }, name: { value: name }, lat, lng: 100 });
    const input = {
        stops: [at('a', 'Siam', 13.7), at('b', 'Ratchathewi', 13.71), at('z', 'Zoo', 13.8)],
        selectedIndex: null, drag: null, stations: [{ position: { lat: 13.9, lng: 100 } }], stationNames: ['New'],
    };
    const keys = (s: Parameters<typeof mapLabelFeatures>[0]) =>
        Object.fromEntries(mapLabelFeatures(s).features.map(f => [f.properties.name, f.properties.sortKey]));

    it('the selected or hovered stop first, then the open or hovered route\'s stops, then the rest', () => {
        // A route's focus keeps the other stops clear (nothing faded), but places its own first
        const focus = { stopIds: new Set(['b']), fadeStops: false };
        expect(keys({ ...input, selectedIndex: 0, focus })).toEqual({ Siam: 0, Ratchathewi: 1, Zoo: 2, New: 2 });
        expect(keys({ ...input, hoveredId: 'z', focus })).toEqual({ Siam: 2, Ratchathewi: 1, Zoo: 0, New: 2 });
        expect(mapLabelFeatures({ ...input, focus }).features.every(f => !f.properties.faded)).toBe(true);
    });

    it('the hovered stop is marked (its own layer shows it at any zoom, over the others), and never faded', () => {
        const features = mapLabelFeatures({ ...input, hoveredId: 'z', focus: { stopIds: new Set(['a']), fadeStops: true } }).features;
        const zoo = features.find(f => f.properties.name === 'Zoo')!.properties;
        expect([zoo.hovered, zoo.faded]).toEqual([true, undefined]);
        expect(features.filter(f => f.properties.hovered)).toHaveLength(1);
    });

    it('every stop and station dot is an obstacle the names keep clear of', () => {
        const { features } = labelObstacleFeatures(input.stops, input.stations);
        expect(features.map(f => f.geometry.coordinates)).toEqual([[100, 13.7], [100, 13.71], [100, 13.8], [100, 13.9]]);
    });
});
