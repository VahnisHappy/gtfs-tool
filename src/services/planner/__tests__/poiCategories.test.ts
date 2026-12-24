import { describe, expect, it } from 'vitest';
import { poi_categories, UNKNOWN_POI_COLOR } from '../../../data';
import { poiCategoryColor, poiCategoryLabel, poiColorExpression } from '../poiCategories';
import { OSM_TAG_TO_CATEGORY } from '../../poiSearch';

// Every source file except the tests, as text
const sources = import.meta.glob('/src/**/*.{ts,tsx,css}', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

/** WCAG contrast of a #rrggbb color on white */
function contrastOnWhite(hex: string): number {
    const [r, g, b] = [1, 3, 5]
        .map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
        .map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
}

describe('poi_categories', () => {
    it.each(poi_categories)('$id: its light-theme color has 3:1 contrast on white', ({ color }) => {
        expect(contrastOnWhite(color)).toBeGreaterThanOrEqual(3);
    });

    it.each([false, true])('gives no two categories the same color (dark: %s)', dark => {
        const colors = poi_categories.map(c => (dark ? c.darkColor ?? c.color : c.color).toLowerCase());
        expect(new Set(colors).size).toBe(colors.length);
    });

    it('has every category the OSM tags map to, each id once', () => {
        const ids = poi_categories.map(c => c.id);
        expect(new Set(ids).size).toBe(ids.length);
        for (const [tag, id] of Object.entries(OSM_TAG_TO_CATEGORY)) expect(ids, tag).toContain(id);
    });

    it('is the only file with a category color', () => {
        const colors = poi_categories.flatMap(c => [c.color, c.darkColor ?? c.color]).map(c => c.toLowerCase());
        const files = Object.entries(sources)
            .filter(([path, text]) => !path.includes('__tests__') && colors.some(color => text.toLowerCase().includes(color)))
            .map(([path]) => path);
        expect(files).toEqual(['/src/data/index.ts']);
    });
});

describe('poiColorExpression', () => {
    it.each([false, true])('gives every category its color (dark: %s)', dark => {
        const [op, input, ...rest] = poiColorExpression(dark) as unknown[];
        expect(op).toBe('match');
        expect(input).toEqual(['get', 'category']);
        expect(rest).toEqual([
            ...poi_categories.flatMap(c => [c.id, dark ? c.darkColor ?? c.color : c.color]),
            UNKNOWN_POI_COLOR,
        ]);
    });
});

describe('labels and colors by id', () => {
    it('come from poi_categories, with a fallback for an unknown id', () => {
        expect(poiCategoryLabel('entertainment')).toBe('entertainment, arts & culture');
        expect(poiCategoryLabel('public service')).toBe('public service');
        expect(poiCategoryLabel('food')).toBe('food');
        expect(poiCategoryColor('food', true)).toBe(UNKNOWN_POI_COLOR);
    });
});
