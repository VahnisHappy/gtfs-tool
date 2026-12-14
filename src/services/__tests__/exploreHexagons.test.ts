import { describe, expect, it } from 'vitest';
import { latLngToCell } from 'h3-js';
import { HEX_PALETTE, HEX_RESOLUTION, classOf, exploreHexagons, hexagonCells, quantileClasses } from '../exploreHexagons';
import type { POI } from '../../types';

const poi = (id: string, categoryLabel: string, lng: number, lat: number): POI =>
    ({ id, name: id, categoryLabel, coordinates: [lng, lat], weight: 1 });

describe('hexagonCells', () => {
    it('counts the shown categories per resolution-9 hexagon, in total and per category', () => {
        const pois = [
            poi('1', 'sustenance', 100.5, 13.75), poi('2', 'sustenance', 100.5, 13.75),
            poi('3', 'education', 100.5, 13.75), poi('4', 'sustenance', 100.6, 13.8),
        ];
        const cells = hexagonCells(pois, ['sustenance', 'education']);
        const here = cells.find(c => c.id === latLngToCell(13.75, 100.5, HEX_RESOLUTION));
        expect(cells).toHaveLength(2);
        expect(here).toEqual({ id: here!.id, total: 3, byCategory: { sustenance: 2, education: 1 } });
    });

    it('leaves out the categories that are turned off', () => {
        const cells = hexagonCells([poi('1', 'sustenance', 100.5, 13.75), poi('2', 'education', 100.5, 13.75)], ['education']);
        expect(cells.map(c => c.byCategory)).toEqual([{ education: 1 }]);
    });
});

describe('quantileClasses', () => {
    it('splits the counts into 5 classes of about a fifth each, light to dark', () => {
        const classes = quantileClasses([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
        expect(classes.map(c => [c.min, c.max])).toEqual([[1, 2], [3, 4], [5, 6], [7, 8], [9, 10]]);
        expect(classes.map(c => c.color)).toEqual([...HEX_PALETTE]);
    });

    it('merges repeated ranges and keeps the darkest colour for the densest class', () => {
        const classes = quantileClasses([1, 1, 1, 1, 1, 1, 1, 1, 5, 9]);
        expect(classes.map(c => [c.min, c.max])).toEqual([[1, 1], [2, 9]]);
        expect(classes[classes.length - 1].color).toBe(HEX_PALETTE[4]);
        expect(classes[0].color).toBe(HEX_PALETTE[0]);
        expect(quantileClasses([])).toEqual([]);
    });

    it('puts each count in its class', () => {
        const classes = quantileClasses([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
        expect(classOf(1, classes)?.max).toBe(2);
        expect(classOf(7, classes)?.max).toBe(8);
        expect(classOf(10, classes)?.max).toBe(10);
    });
});

describe('exploreHexagons', () => {
    it('rescales the classes when a dominant category is turned off', () => {
        // One hexagon full of restaurants, others with a few schools
        const pois = [
            ...Array.from({ length: 40 }, (_, i) => poi(`s${i}`, 'sustenance', 100.5, 13.75)),
            poi('e1', 'education', 100.6, 13.8), poi('e2', 'education', 100.7, 13.85), poi('e3', 'education', 100.7, 13.85),
        ];
        const all = exploreHexagons(pois, ['sustenance', 'education']);
        const schools = exploreHexagons(pois, ['education']);
        expect(all.classes[all.classes.length - 1].max).toBe(40);
        expect(schools.classes[schools.classes.length - 1].max).toBe(2);
        // The two-school hexagon is the densest once restaurants are off
        const two = schools.geojson.features.find(f => f.properties.total === 2);
        expect(two?.properties.color).toBe(HEX_PALETTE[4]);
        expect(schools.geojson.features[0].geometry.coordinates[0]).toHaveLength(7); // closed hexagon ring
    });
});
