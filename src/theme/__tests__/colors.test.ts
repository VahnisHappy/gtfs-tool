import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { THEME_TOKENS } from '../colors';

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
