import { describe, expect, it } from 'vitest';
import { aDateToString, formatDate, formatDateWithWeekday, stringToADate, weekdayOf, weekdaysLabel } from '../dates';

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

    it('can show the weekday first: "Fri 01 May 2026"', () => {
        expect(formatDateWithWeekday({ date: 1, month: 4, year: 2026 })).toBe('Fri 01 May 2026');
        expect(formatDateWithWeekday({ date: 3, month: 4, year: 2026 })).toBe('Sun 03 May 2026');
        expect(formatDateWithWeekday({ date: 29, month: 1, year: 2028 })).toBe('Tue 29 Feb 2028');
    });

    it('the weekday is the same in every time zone', () => {
        const zone = process.env.TZ;
        try {
            for (const tz of ['Pacific/Kiritimati', 'Pacific/Pago_Pago', 'Europe/Berlin', 'UTC']) {
                process.env.TZ = tz;
                expect(weekdayOf({ date: 1, month: 4, year: 2026 })).toBe(5);
                expect(weekdayOf({ date: 31, month: 11, year: 2026 })).toBe(4);
            }
        } finally {
            process.env.TZ = zone;
            if (zone === undefined) delete process.env.TZ;
        }
    });

    it('name the weekdays a calendar runs, Monday first (days are Sunday first)', () => {
        const days = (...on: number[]) => [0, 1, 2, 3, 4, 5, 6].map(d => on.includes(d));
        expect(weekdaysLabel(days(1, 2, 3, 4, 5))).toBe('mon–fri');
        expect(weekdaysLabel(days(6, 0))).toBe('sat, sun');
        expect(weekdaysLabel(days(0, 1, 2, 3, 4, 5, 6))).toBe('every day');
        expect(weekdaysLabel(days(1, 3, 4, 5))).toBe('mon, wed–fri');
        expect(weekdaysLabel(days(1, 2))).toBe('mon, tue');
        expect(weekdaysLabel(days(5, 6, 0))).toBe('fri–sun');
        expect(weekdaysLabel(days(0))).toBe('sun');
        expect(weekdaysLabel(days())).toBe('no weekdays');
        // The form's 0 / 1 values too
        expect(weekdaysLabel([0, 1, 1, 1, 1, 1, 0])).toBe('mon–fri');
    });
});
