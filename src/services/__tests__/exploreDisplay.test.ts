import { describe, expect, it } from 'vitest';
import { exploreCategoryCounts, exploreDisplayLevel } from '../exploreDisplay';
import type { POI } from '../../types';

const base = { isOpen: true, exploreStep: 'drawn' as const, pickingRoute: false, routeReady: false };

describe('exploreDisplayLevel', () => {
    it('is full while exploring and lighter while the route is set', () => {
        expect(exploreDisplayLevel({ ...base, exploreStep: 'drawing' })).toBe('full');
        expect(exploreDisplayLevel(base)).toBe('full');
        expect(exploreDisplayLevel({ ...base, pickingRoute: true })).toBe('light');
    });

    it('is hidden from the scan step on, when closed, or with nothing explored', () => {
        expect(exploreDisplayLevel({ ...base, pickingRoute: true, routeReady: true })).toBe('hidden');
        expect(exploreDisplayLevel({ ...base, isOpen: false })).toBe('hidden');
        expect(exploreDisplayLevel({ ...base, exploreStep: 'skipped' })).toBe('hidden');
        expect(exploreDisplayLevel({ ...base, exploreStep: 'pending' })).toBe('hidden');
    });
});

describe('exploreCategoryCounts', () => {
    it('counts places per category, most first', () => {
        const poi = (id: string, categoryLabel: string): POI => ({ id, name: id, categoryLabel, coordinates: [0, 0], weight: 1 });
        expect(exploreCategoryCounts([poi('1', 'education'), poi('2', 'sustenance'), poi('3', 'sustenance'), poi('4', 'amenity')]))
            .toEqual([{ category: 'sustenance', count: 2 }, { category: 'amenity', count: 1 }, { category: 'education', count: 1 }]);
    });
});
