import { describe, expect, it } from 'vitest';
import { showStartScreen } from '../startScreen';

const base = { activeAgencyId: 'p1', loadedAgencyId: 'p1', stopCount: 0, dismissedFor: null, rightPanelOpen: false, mapMode: 'view' };

describe('empty-project start screen', () => {
    it('shows for a loaded project without stops', () => {
        expect(showStartScreen(base)).toBe(true);
    });
    it('waits until the project\'s stops have loaded (no flash while loading)', () => {
        expect(showStartScreen({ ...base, loadedAgencyId: undefined })).toBe(false);
        expect(showStartScreen({ ...base, loadedAgencyId: 'previous-project' })).toBe(false);
    });
    it('goes once the project has a stop, or the user dismissed it for this project', () => {
        expect(showStartScreen({ ...base, stopCount: 1 })).toBe(false);
        expect(showStartScreen({ ...base, dismissedFor: 'p1' })).toBe(false);
        expect(showStartScreen({ ...base, dismissedFor: 'other' })).toBe(true);
    });
    it('stays out of the way of an open panel or map mode (placing a stop, drawing an area)', () => {
        expect(showStartScreen({ ...base, rightPanelOpen: true })).toBe(false);
        expect(showStartScreen({ ...base, mapMode: 'mark' })).toBe(false);
        expect(showStartScreen({ ...base, mapMode: 'polygon' })).toBe(false);
    });
});
