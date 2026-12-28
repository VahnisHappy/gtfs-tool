import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { NOTE_BOX } from '../../theme/styles';

/**
 * Rules for UI text and notes (CLAUDE.local.md): no "·" or "•" separators (position, a
 * new line, a comma or brackets instead), no "trip planner", ranges with an en dash and
 * never an arrow, and notes without a border or an icon
 */
const components = resolve(__dirname, '..');
const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === '__tests__' ? [] : files(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
});

/** The code of a file without its comments and console messages (not UI text) */
const codeOf = (text: string) => text
    .replace(/\/\*[\s\S]*?\*\//g, comment => comment.replace(/[^\n]/g, ''))
    .split('\n')
    .map(line => /^\s*console\./.test(line) ? '' : line.replace(/(^|[^:'"`])\/\/.*$/, '$1'));
/** Arrows that are controls (they go somewhere), not between values */
const CONTROL_ARROWS = ['organisms/planner/PlanStationsLink.tsx'];

describe('UI text', () => {
    it('has no "→" between values (ranges use an en dash: "08:00 – 08:06")', () => {
        const where = [components, resolve(components, '../hooks'), resolve(components, '../services')];
        const found = where.flatMap(dir => files(dir).flatMap(file => codeOf(readFileSync(file, 'utf8'))
            .flatMap((line, i) => /→|&rarr;|\\u2192/.test(line) ? [`${relative(components, file)}:${i + 1}`] : [])))
            .filter(at => !CONTROL_ARROWS.some(control => at.startsWith(`${control}:`)));
        expect(found).toEqual([]);
    });

    it('keeps the arrow of a control hidden from screen readers', () => {
        const link = readFileSync(resolve(components, CONTROL_ARROWS[0]), 'utf8');
        expect(link).toContain('<span aria-hidden="true"> →</span>');
    });

    it('has no "·" or "•" separators in any component', () => {
        const found = files(components).flatMap(file => readFileSync(file, 'utf8').split('\n')
            .flatMap((line, i) => /[·•]|&middot;|&bull;/.test(line) ? [`${relative(components, file)}:${i + 1}`] : []));
        expect(found).toEqual([]);
    });

    it('never says "trip planner" (users take it for the station planner)', () => {
        const found = files(components).filter(file => /trip planner/i.test(readFileSync(file, 'utf8')));
        expect(found).toEqual([]);
    });
});

describe('a neutral note (NOTE_BOX)', () => {
    it('has the inset fill and small text, and no border', () => {
        expect(NOTE_BOX.split(' ')).toEqual(expect.arrayContaining(['bg-panel-inset', 'text-sm', 'p-3']));
        expect(NOTE_BOX).not.toMatch(/\bborder\b|border-/);
    });
});
