import { describe, expect, it } from 'vitest';
import { areaCategoryCounts, areaDotsVisible, corridorPathOf } from '../areaDisplay';
import type { POI } from '../../types';

const path1 = [{ lat: 1, lng: 1 }, { lat: 2, lng: 2 }];
const path2 = [{ lat: 3, lng: 3 }, { lat: 4, lng: 4 }];

describe('corridorPathOf', () => {
    it('is the suggestion being reviewed, then the accepted route', () => {
        expect(corridorPathOf({ importedShape: null, routeReview: 'none', scanRoute: null, routePath: [] })).toBeNull();
        expect(corridorPathOf({ importedShape: null, routeReview: 'review', scanRoute: null, routePath: path1 })).toBe(path1);
        expect(corridorPathOf({ importedShape: null, routeReview: 'accepted', scanRoute: path2, routePath: path1 })).toBe(path2);
    });
    it('is an imported shape when there is one', () => {
        expect(corridorPathOf({ importedShape: path2, routeReview: 'none', scanRoute: null, routePath: [] })).toBe(path2);
    });
});

describe('areaDotsVisible', () => {
    it('shows while the planner is open and an area exists', () => {
        expect(areaDotsVisible({ isOpen: true, areaStep: 'drawn' })).toBe(true);
        expect(areaDotsVisible({ isOpen: true, areaStep: 'drawing' })).toBe(true);
        expect(areaDotsVisible({ isOpen: true, areaStep: 'pending' })).toBe(false);
        expect(areaDotsVisible({ isOpen: false, areaStep: 'drawn' })).toBe(false);
    });
});

describe('areaCategoryCounts', () => {
    it('counts places per category, most first', () => {
        const poi = (id: string, categoryLabel: string): POI => ({ id, name: id, categoryLabel, coordinates: [0, 0], weight: 1 });
        expect(areaCategoryCounts([poi('1', 'education'), poi('2', 'sustenance'), poi('3', 'sustenance'), poi('4', 'amenity')]))
            .toEqual([{ category: 'sustenance', count: 2 }, { category: 'amenity', count: 1 }, { category: 'education', count: 1 }]);
    });
});
