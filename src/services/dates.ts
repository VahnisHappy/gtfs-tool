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
