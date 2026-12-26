import type { ExpressionSpecification } from 'mapbox-gl';
import { poi_categories, UNKNOWN_POI_COLOR } from '../../data';
import { PALETTE, THEME_TOKENS } from '../../theme/colors';

/** A category's label; an unknown id is shown as it is */
export function poiCategoryLabel(id: string): string {
    return poi_categories.find(c => c.id === id)?.label ?? id;
}

/** A category's color in the light or dark theme */
export function poiCategoryColor(id: string, dark: boolean): string {
    const category = poi_categories.find(c => c.id === id);
    if (!category) return UNKNOWN_POI_COLOR;
    return dark ? category.darkColor ?? category.color : category.color;
}

/** Relative luminance (WCAG) of a #rrggbb colour, or of [r, g, b] in 0–255 */
function luminance(colour: string | number[]): number {
    const rgb = typeof colour === 'string' ? [1, 3, 5].map(i => parseInt(colour.slice(i, i + 2), 16)) : colour;
    const [r, g, b] = rgb.map(v => v / 255).map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const contrast = (a: string | number[], b: string | number[]) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
};

/** The opacity of a loading drawing's shape */
export const DRAWING_SHAPE_OPACITY = 0.6;

/**
 * A category's loading drawing: its shape in the brighter of the category's
 * two colours in both themes (a dark colour looks muddy at partial opacity),
 * and its lines in whichever ink token reads better on that shape as it shows
 * on the panel (white in light, near-ink in dark): `ink`, or `ink-fixed`
 * (always dark) where a bright shape in the dark theme would swallow light lines.
 */
export function poiDrawingColors(id: string, dark: boolean): { fill: string; ink: 'ink' | 'ink-fixed' } {
    const category = poi_categories.find(c => c.id === id);
    const fill = [category?.color ?? UNKNOWN_POI_COLOR, category?.darkColor]
        .filter((c): c is string => c !== undefined)
        .reduce((a, b) => (luminance(b) > luminance(a) ? b : a));
    const rgb = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
    const panel = rgb(dark ? PALETTE.ink : PALETTE.white);
    const shape = rgb(fill).map((v, i) => v * DRAWING_SHAPE_OPACITY + panel[i] * (1 - DRAWING_SHAPE_OPACITY));
    const ink = dark ? THEME_TOKENS.dark.ink : THEME_TOKENS.light.ink;
    return { fill, ink: contrast(ink, shape) >= contrast(THEME_TOKENS.light['ink-fixed'], shape) ? 'ink' : 'ink-fixed' };
}

/** Map color of a feature by its `category` property (a category id) */
export function poiColorExpression(dark: boolean): ExpressionSpecification {
    return [
        'match', ['get', 'category'],
        ...poi_categories.flatMap(c => [c.id, poiCategoryColor(c.id, dark)]),
        UNKNOWN_POI_COLOR,
    ] as unknown as ExpressionSpecification;
}
