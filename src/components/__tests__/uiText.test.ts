import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { NOTE_BOX } from '../../theme/styles';

/**
 * Rules for UI text and notes (CLAUDE.local.md): no "·" or "•" separators (position, a
 * new line, a comma or brackets instead), no "trip planner", and notes without a border
 * or an icon
 */
const components = resolve(__dirname, '..');
const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === '__tests__' ? [] : files(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
});

describe('UI text', () => {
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
