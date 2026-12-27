import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { MAP_LAND, NEW_ROUTE_COLORS, ROUTE_COLOR_CHOICES, THEME_TOKENS, contrastRatio, newRouteColor } from '../colors';

const css = readFileSync(resolve(__dirname, '../../index.css'), 'utf8');

/** The brand-token variables of one CSS block (`:root` or `.dark`) */
function brandTokens(selector: ':root' | '.dark'): Record<string, string> {
    const block = css.slice(css.indexOf(`${selector} {`));
    const brand = block.slice(0, block.indexOf('end of brand tokens'));
    const out: Record<string, string> = {};
    for (const [, name, value] of brand.matchAll(/--([\w-]+):\s*([^;]+);/g)) out[name] = value.trim().toLowerCase();
    return out;
}

const lower = (o: Record<string, string>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v.toLowerCase()]));

describe('theme tokens', () => {
    it('index.css :root matches THEME_TOKENS.light', () => {
        expect(brandTokens(':root')).toEqual(lower(THEME_TOKENS.light));
    });

    it('index.css .dark matches THEME_TOKENS.dark', () => {
        expect(brandTokens('.dark')).toEqual(lower(THEME_TOKENS.dark));
    });

    it('every token is exposed to Tailwind', () => {
        for (const name of Object.keys(THEME_TOKENS.light)) {
            expect(css).toContain(`--color-${name}: var(--${name});`);
        }
    });
});

describe('ink-popup', () => {
    it('restores the light value of every token it sets', () => {
        const block = css.slice(css.indexOf('popup light tokens'), css.indexOf('end of popup light tokens'));
        const set = [...block.matchAll(/--([\w-]+):\s*([^;]+);/g)];
        expect(set.length).toBeGreaterThan(0);
        for (const [, name, value] of set) {
            expect(value.trim().toLowerCase(), name).toBe((THEME_TOKENS.light as Record<string, string>)[name]?.toLowerCase());
        }
    });
});

/** WCAG contrast of two #rrggbb colours */
function contrast(a: string, b: string): number {
    const lum = (hex: string) => {
        const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
            .map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
}

describe('focused form fields (fieldFrame: border and ring in the focus token)', () => {
    it('stand out at least 3:1 from what is around and inside them, light and dark', () => {
        const light = THEME_TOKENS.light.focus;
        const dark = THEME_TOKENS.dark.focus;
        // Light: the fields and the detail glass are white at 50-80 % over the map: white is the worst case
        expect(contrast(light, '#ffffff')).toBeGreaterThanOrEqual(3);
        expect(contrast(light, '#f5f5f5')).toBeGreaterThanOrEqual(3);
        // Dark: the detail glass (rgb 40 40 40) and a field on it (white at 10 %: about #3d3d3d)
        expect(contrast(dark, '#282828')).toBeGreaterThanOrEqual(3);
        expect(contrast(dark, '#3d3d3d')).toBeGreaterThanOrEqual(3);
    });
});

describe('a new route\'s colour', () => {
    it('comes from the colour picker\'s choices, skipping those under 3:1 on the light map', () => {
        expect(NEW_ROUTE_COLORS.every(c => (ROUTE_COLOR_CHOICES as readonly string[]).includes(c))).toBe(true);
        expect(NEW_ROUTE_COLORS.every(c => contrastRatio(c, MAP_LAND.light) >= 3)).toBe(true);
        // Orange, yellow, green and teal are too light on the light map
        expect(NEW_ROUTE_COLORS).not.toContain('#FFCC00');
        expect(ROUTE_COLOR_CHOICES.length - NEW_ROUTE_COLORS.length).toBe(4);
    });

    it('is the first one no route uses (any case, with or without #)', () => {
        expect(newRouteColor([])).toBe(NEW_ROUTE_COLORS[0]);
        expect(newRouteColor(['ff3b30', '#007aff', '#00A8E8'])).toBe('#5856D6');
    });

    it('when all are used, the least used one (the first of those)', () => {
        const all = [...NEW_ROUTE_COLORS];
        expect(newRouteColor([...all, ...all.slice(0, 3)])).toBe(all[3]);
        expect(newRouteColor([...all, ...all])).toBe(all[0]);
    });
});
