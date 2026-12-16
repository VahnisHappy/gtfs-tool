import { describe, expect, it } from 'vitest';
import { aDateToString, formatDate, stringToADate } from '../dates';

describe('dates', () => {
    it('are shown as "15 Jan 2026", always the same length', () => {
        expect(formatDate({ date: 15, month: 0, year: 2026 })).toBe('15 Jan 2026');
        for (let month = 0; month < 12; month++) {
            expect(formatDate({ date: 5, month, year: 2026 })).toMatch(/^05 [A-Z][a-z]{2} 2026$/);
        }
    });

    it('convert to and from YYYY-MM-DD', () => {
        expect(stringToADate('2026-01-05')).toEqual({ date: 5, month: 0, year: 2026 });
        expect(aDateToString({ date: 5, month: 0, year: 2026 })).toBe('2026-01-05');
        expect(stringToADate('')).toBeNull();
        expect(stringToADate('nonsense')).toBeNull();
        expect(aDateToString(null)).toBe('');
    });
});
