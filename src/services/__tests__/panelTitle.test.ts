import { describe, expect, it } from 'vitest';
import { detailTitle } from '../panelTitle';

describe('detailTitle', () => {
    it('is "new <kind>" while creating, whatever has been typed', () => {
        expect(detailTitle('stop', 'new', 'Central Station')).toBe('new stop');
        expect(detailTitle('calendar', undefined, '')).toBe('new calendar');
    });
    it('is "edit <kind> · <name>" while editing; the name keeps its case', () => {
        expect(detailTitle('route', 'edit', 'Red Line')).toBe('edit route · Red Line');
        expect(detailTitle('trip', 'edit', '  T_001 ')).toBe('edit trip · T_001');
        expect(detailTitle('stop', 'edit', '')).toBe('edit stop');
    });
});
