/** Dates in the panels: form values are YYYY-MM-DD strings, the date picker works with ADate (month 0-11). */

import type { ADate } from '../types';

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** YYYY-MM-DD to ADate; null for none or an unreadable date */
export function stringToADate(str: string | null | undefined): ADate | null {
    if (!str) return null;
    const [year, month, day] = str.split('-').map(Number);
    if (!year || !month || !day) return null;
    return { date: day, month: month - 1, year };
}

/** ADate to YYYY-MM-DD; '' for none */
export function aDateToString(d: ADate | null): string {
    if (!d) return '';
    return `${d.year}-${String(d.month + 1).padStart(2, '0')}-${String(d.date).padStart(2, '0')}`;
}

/** How every panel shows a date, always the same length: "15 Jan 2026", "05 Jan 2026" */
export function formatDate(d: ADate): string {
    return `${String(d.date).padStart(2, '0')} ${SHORT_MONTHS[d.month]} ${d.year}`;
}

const SHORT_WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Day of the week of a calendar date, 0 = Sunday (worked out in UTC, so no time zone can move it) */
export function weekdayOf(d: ADate): number {
    return new Date(Date.UTC(d.year, d.month, d.date)).getUTCDay();
}

/** formatDate with the weekday first: "Fri 01 May 2026" (display only) */
export function formatDateWithWeekday(d: ADate): string {
    return `${SHORT_WEEKDAYS[weekdayOf(d)]} ${formatDate(d)}`;
}

const DAY_NAMES = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

/**
 * The weekdays a calendar runs, short: "every day", "mon–fri", "sat, sun",
 * "mon, wed–fri"; "no weekdays" for none. `days` is Sunday first (Calendar.days);
 * the label reads Monday first. Three or more days in a row are a range.
 */
export function weekdaysLabel(days: readonly (boolean | number | undefined)[]): string {
    const on = [1, 2, 3, 4, 5, 6, 0].map(d => days[d] === true || days[d] === 1);
    if (on.every(Boolean)) return 'every day';
    const parts: string[] = [];
    for (let i = 0; i < 7; i++) {
        if (!on[i]) continue;
        let end = i;
        while (end + 1 < 7 && on[end + 1]) end++;
        if (end - i >= 2) parts.push(`${DAY_NAMES[i]}–${DAY_NAMES[end]}`);
        else for (let d = i; d <= end; d++) parts.push(DAY_NAMES[d]);
        i = end;
    }
    return parts.length > 0 ? parts.join(', ') : 'no weekdays';
}
