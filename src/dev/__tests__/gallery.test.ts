// @vitest-environment jsdom
/**
 * The UI gallery's groups stay whole: every menu entry has samples and every
 * sample a menu entry, every file it names exists, and the usage counts come
 * from the real imports.
 */
import '../../test/dom';
import { describe, expect, it } from 'vitest';
import type { GalleryGroupMeta, GalleryGroupSamples } from '../gallery/galleryContext';
import { filesMatching, usageOf } from '../gallery/usage';

const metas = import.meta.glob<GalleryGroupMeta>('../gallery/groups/*.meta.ts', { eager: true, import: 'default' });
const samples = import.meta.glob<GalleryGroupSamples>('../gallery/groups/*.tsx', { import: 'default' });
const sources = import.meta.glob('/src/**/*.{ts,tsx,css}');
const id = (path: string) => path.split('/').pop()!.replace(/\.meta\.ts$|\.tsx$/, '');

describe('UI gallery', () => {
    it('has samples for every menu entry, and a menu entry for every sample', async () => {
        expect(Object.keys(metas).map(id).sort()).toEqual(Object.keys(samples).map(id).sort());
        for (const [path, meta] of Object.entries(metas)) {
            expect(meta.id).toBe(id(path));
            const group = await samples[path.replace('.meta.ts', '.tsx')]();
            expect(Object.keys(group).sort(), meta.id).toEqual(meta.entries.map(e => e.name).sort());
        }
    });

    it('names files that exist', () => {
        for (const meta of Object.values(metas)) {
            for (const entry of meta.entries) {
                for (const file of entry.files) expect(sources, `${entry.name}: ${file}`).toHaveProperty(`/${file}`);
            }
        }
    });

    it('counts the files that import a component, tests apart, the gallery left out', async () => {
        const usage = await usageOf('src/components/organisms/planner/PlannerStepper.tsx');
        expect(usage.files).toEqual(['src/components/organisms/planner/PolygonResultsPanel.tsx']);
        expect(usage.files.some(f => f.startsWith('src/dev/'))).toBe(false);
        const notice = await usageOf('src/components/molecules/Notice.tsx');
        expect(notice.files).toContain('src/components/organisms/ProjectTile.tsx');
        expect(notice.tests.every(f => f.includes('__tests__/'))).toBe(true);
        // A side-effect import counts too
        expect((await usageOf('src/index.css')).files).toEqual(['src/main.tsx']);
    });

    it('finds the files that use a class', async () => {
        const usage = await filesMatching(/(?<![\w-])bg-plan(?![\w-])/);
        expect(usage.files).toContain('src/components/organisms/planner/PlanStationsButton.tsx');
    });
});
