import { describe, expect, it } from 'vitest';
import { detailTitle } from '../panelTitle';

describe('detailTitle', () => {
    it('is "new <kind>" while creating until a name is typed, then "<name> (new)"', () => {
        expect(detailTitle('stop', 'new', '')).toBe('new stop');
        expect(detailTitle('calendar', undefined, '  ')).toBe('new calendar');
        expect(detailTitle('route', 'new', 'Route 1')).toBe('Route 1 (new)');
    });
    it('is "<name> (edit)" while editing; the name keeps its case', () => {
        expect(detailTitle('stop', 'edit', 'station 1')).toBe('station 1 (edit)');
        expect(detailTitle('route', 'edit', 'Route 1')).toBe('Route 1 (edit)');
        expect(detailTitle('trip', 'edit', '  T_001 ')).toBe('T_001 (edit)');
        expect(detailTitle('stop', 'edit', '')).toBe('stop (edit)');
    });
});
