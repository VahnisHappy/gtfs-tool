import { describe, expect, it } from 'vitest';
import { EDITOR_TABS } from '../EditorTabs';

describe('editor tabs', () => {
    it('are in GTFS order, with no project tab (the back button replaces it)', () => {
        expect(EDITOR_TABS.map(t => t.id)).toEqual(['stops', 'routes', 'calendar', 'trips', 'exportGTFS']);
    });
});
