import { describe, expect, it } from 'vitest';
import { poi_categories, UNKNOWN_POI_COLOR } from '../../../data';
import { DRAWING_SHAPE_OPACITY, poiCategoryColor, poiCategoryLabel, poiColorExpression, poiDrawingColors } from '../poiCategories';
import { PALETTE, THEME_TOKENS } from '../../../theme/colors';
import { OSM_TAG_TO_CATEGORY } from '../../poiSearch';

// Every source file except the tests, as text
const sources = import.meta.glob('/src/**/*.{ts,tsx,css}', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

const rgbOf = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));

/** WCAG relative luminance of [r, g, b] in 0–255 */
function luminanceOf(rgb: number[]): number {
    const [r, g, b] = rgb.map(v => v / 255).map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast of two colours (#rrggbb or [r, g, b]) */
function contrast(a: string | number[], b: string | number[]): number {
    const [hi, lo] = [a, b].map(c => luminanceOf(typeof c === 'string' ? rgbOf(c) : c)).sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
}

/** WCAG contrast of a #rrggbb color on white */
const contrastOnWhite = (hex: string) => contrast(hex, '#ffffff');

/** Land on the dark map (Mapbox dark-v11), as the UI gallery's dark backdrop approximates it */
const DARK_MAP_LAND = '#2e2e2e';

describe('poi_categories', () => {
    it.each(poi_categories)('$id: its light-theme color has 3:1 contrast on white', ({ color }) => {
        expect(contrastOnWhite(color)).toBeGreaterThanOrEqual(3);
    });

    it.each(poi_categories)('$id: its dark-theme color has 3:1 contrast on the dark map', c => {
        expect(contrast(c.darkColor ?? c.color, DARK_MAP_LAND)).toBeGreaterThanOrEqual(3);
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

describe('loading drawing colours', () => {
    it.each(poi_categories)('$id: the brighter of its two colours, in both themes', c => {
        const bright = [c.color, c.darkColor ?? c.color].sort((a, b) => luminanceOf(rgbOf(b)) - luminanceOf(rgbOf(a)))[0];
        expect(poiDrawingColors(c.id, false).fill).toBe(bright);
        expect(poiDrawingColors(c.id, true).fill).toBe(bright);
    });

    it.each(poi_categories.flatMap(c => [[c.id, false], [c.id, true]] as const))('%s (dark: %s): its lines read clearly on its shape', (id, dark) => {
        const { fill, ink } = poiDrawingColors(id, dark);
        const panel = rgbOf(dark ? PALETTE.ink : PALETTE.white);
        const shape = rgbOf(fill).map((v, i) => v * DRAWING_SHAPE_OPACITY + panel[i] * (1 - DRAWING_SHAPE_OPACITY));
        const line = ink === 'ink-fixed' ? THEME_TOKENS.light['ink-fixed'] : dark ? THEME_TOKENS.dark.ink : THEME_TOKENS.light.ink;
        // WCAG asks 3:1 of graphics such as these lines; they keep a margin above it
        expect(contrast(line, shape)).toBeGreaterThanOrEqual(4);
    });
});
