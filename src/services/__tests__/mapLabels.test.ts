import { describe, expect, it } from 'vitest';
import { mapLabelFeatures, MAP_LABELS_FROM_ZOOM } from '../mapLabels';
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
