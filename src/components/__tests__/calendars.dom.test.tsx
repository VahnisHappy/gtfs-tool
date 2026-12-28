// @vitest-environment jsdom
/**
 * The calendars tab and panel. A list row: the service id, with "ended" or "starts later"
 * (by today's local date) on the right; then its dates, with its trips on the right. The
 * panel: a check on each selected day (at least 3:1 on its colour), quick choices
 * (weekdays, weekend, every day) that count as a change, a note once the service has
 * ended, and the delete dialog saying how many trips use it. None of this changes what a
 * save sends (the backend writes it, as it is, to calendar.txt).
 */

import '../../test/dom';
import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import store from '../../store';
import { closeCalendarDetail, openCalendarDetail } from '../../store/slices/appSlice';
import calendarSlice from '../../store/slices/calendarSlice';
import tripSlice from '../../store/slices/tripSlice';
import CalendarContent from '../templates/CalendarContent';
import CalendarContentDetail from '../organisms/CalendarContentDetail';
import UnsavedChangesProvider from '../organisms/UnsavedChangesProvider';
import { calendarDatesApi, calendarsApi } from '../../services/api';
import { THEME_TOKENS, contrastRatio } from '../../theme/colors';
import type { Calendar, Trip } from '../../types';

const cal = (id: string, start: string, end: string, days: boolean[], exceptions: Calendar['exceptions'] = []): Calendar => ({
    id: { value: id }, startDate: { value: start }, endDate: { value: end }, days: days as Calendar['days'],
    exception: exceptions.length, exceptions,
});
const WEEKDAYS = [false, true, true, true, true, true, false];
const CALENDARS = [
    cal('weekday', '2026-01-15', '2026-07-15', WEEKDAYS, [{ id: { value: 'e1' }, date: { value: '2026-03-02' }, type: { value: '2' } }]),
    cal('winter', '2025-12-15', '2026-01-15', [true, false, false, false, false, false, true]),
    cal('next_year', '2027-01-01', '2027-12-31', WEEKDAYS),
];
const trip = (id: string, serviceId: string): Trip => ({ id: { value: id }, routeId: 'R1', serviceId, stopTimes: [] });

const update = vi.spyOn(calendarsApi, 'update');
const create = vi.spyOn(calendarsApi, 'create');
const removeDates = vi.spyOn(calendarDatesApi, 'deleteByServiceId');
const createDate = vi.spyOn(calendarDatesApi, 'create');

beforeEach(() => {
    // Today, where the user is: 1 May 2026, late in the evening (a UTC date would already be the 2nd here)
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 4, 1, 23, 30));
    for (const call of [update, create, removeDates, createDate]) call.mockReset().mockResolvedValue({} as never);
    store.dispatch(closeCalendarDetail());
    store.dispatch(calendarSlice.actions.setCalendar(CALENDARS));
    store.dispatch(tripSlice.actions.setTrips([trip('t1', 'weekday'), trip('t2', 'winter'), trip('t3', 'winter')]));
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

const showList = () => render(<Provider store={store}><UnsavedChangesProvider><CalendarContent /></UnsavedChangesProvider></Provider>);
function openPanel(index: number) {
    store.dispatch(openCalendarDetail({ mode: 'edit', ...CALENDARS[index], calendarIndex: index }));
    const user = userEvent.setup();
    render(<Provider store={store}><UnsavedChangesProvider><CalendarContentDetail /></UnsavedChangesProvider></Provider>);
    return user;
}
const day = (name: string) => screen.getByRole('button', { name });
/** A calendar row's two text lines as seen (screen-reader commas left out), each [left, right] */
const rowLines = (row: Element) => [...row.querySelectorAll(':scope > div > div:first-child > div')]
    .map(line => [...line.children].map(part => [...part.childNodes].filter(n => !(n instanceof Element && n.classList.contains('sr-only'))).map(n => n.textContent).join('')));

describe('the calendars list', () => {
    it('shows the service id with ended or starts later on the right, then its dates with its trips on the right', () => {
        showList();
        // Sorted by id; each line: [left, right]; no exception count, no dots
        expect([...document.querySelectorAll('li button')].map(rowLines)).toEqual([
            [['next_year', 'starts later'], ['01 Jan – 31 Dec 2027', 'no trips']],
            // One year: said once
            [['weekday'], ['15 Jan – 15 Jul 2026', '1 trip']],
            // Two years: both
            [['winter', 'ended'], ['15 Dec 2025 – 15 Jan 2026', '2 trips']],
        ]);
        expect(screen.getByText('ended').className).toContain('text-danger-ink');
        expect(screen.getByText('starts later').className).toContain('text-ink-muted');
        // Screen readers hear the parts with commas
        expect(document.querySelector('li button')!.textContent).toMatch(/^next_year, starts later, 01 Jan – 31 Dec 2027, no trips/);
        expect([...document.querySelectorAll('li button')].some(b => /[·•]/.test(b.textContent!))).toBe(false);
    });

    it('uses the local calendar date: a calendar ending today has not ended', () => {
        store.dispatch(calendarSlice.actions.setCalendar([cal('today', '2026-01-01', '2026-05-01', WEEKDAYS)]));
        showList();
        expect(rowLines(document.querySelector('li button')!)).toEqual([['today'], ['01 Jan – 01 May 2026', 'no trips']]);
    });

    it('empty: says what a calendar is', () => {
        store.dispatch(calendarSlice.actions.setCalendar([]));
        showList();
        expect(screen.getByText('no calendars yet')).toBeTruthy();
        expect(screen.getByText('A calendar sets the days and dates a service runs.')).toBeTruthy();
    });
});

describe('the day picker', () => {
    it('keeps the label, checks each selected day at 3:1 or more on its colour, with the pointer and focus ring', () => {
        openPanel(0);
        expect(screen.getByText('service operates')).toBeTruthy();
        const ink = THEME_TOKENS.light['ink-fixed'];
        for (const name of ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']) {
            const button = day(name);
            expect(button.className).toContain('cursor-pointer');
            expect(button.className).toContain('focus-visible:ring-focus');
            expect(button.className).toMatch(/hover:/);
            const on = button.getAttribute('aria-pressed') === 'true';
            expect(!!button.querySelector('svg')).toBe(on);
            if (on) {
                expect(button.className).toContain('text-ink-fixed');
                const [r, g, b] = button.style.backgroundColor.match(/\d+/g)!.map(Number);
                const hex = `#${[r, g, b].map(v => v.toString(16).padStart(2, '0')).join('')}`;
                expect(contrastRatio(hex, ink)).toBeGreaterThanOrEqual(3);
            }
        }
    });

    it('every day colour takes the check at 3:1 or more', async () => {
        const user = openPanel(0);
        await user.click(screen.getByRole('button', { name: 'every day' }));
        const ink = THEME_TOKENS.light['ink-fixed'];
        for (const button of ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'].map(day)) {
            const [r, g, b] = button.style.backgroundColor.match(/\d+/g)!.map(Number);
            expect(contrastRatio(`#${[r, g, b].map(v => v.toString(16).padStart(2, '0')).join('')}`, ink)).toBeGreaterThanOrEqual(3);
        }
    });

    it('weekdays, weekend and every day set all seven days and count as an unsaved change', async () => {
        const user = openPanel(0);
        const pressed = () => ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'].map(n => day(n).getAttribute('aria-pressed') === 'true');
        await user.click(screen.getByRole('button', { name: 'weekend' }));
        expect(pressed()).toEqual([true, false, false, false, false, false, true]);
        await user.click(screen.getByRole('button', { name: 'every day' }));
        expect(pressed()).toEqual([true, true, true, true, true, true, true]);
        await user.click(screen.getByRole('button', { name: 'weekdays' }));
        expect(pressed()).toEqual(WEEKDAYS);
        // Back where it started: nothing to ask
        await user.click(screen.getByRole('button', { name: 'Close calendar panel' }));
        expect(screen.queryByRole('button', { name: 'discard' })).toBeNull();
    });

    it('a quick choice that changes the days asks before closing', async () => {
        const user = openPanel(0);
        await user.click(screen.getByRole('button', { name: 'weekend' }));
        await user.click(screen.getByRole('button', { name: 'Close calendar panel' }));
        expect(screen.getByRole('button', { name: 'discard' })).toBeTruthy();
    });
});

describe('warnings', () => {
    it('an ended service says so, and can still be saved', async () => {
        const user = openPanel(1);
        expect(screen.getByText('This service has ended. Trips that use it will not appear in trip planners.').getAttribute('role')).toBe('status');
        await user.click(screen.getByRole('button', { name: 'saturday' }));
        await user.click(screen.getByRole('button', { name: 'save' }));
        await waitFor(() => expect(update).toHaveBeenCalledTimes(1));
    });

    it('a running or later service has no warning', () => {
        openPanel(0);
        expect(screen.queryByText(/This service has ended/)).toBeNull();
        cleanup();
        openPanel(2);
        expect(screen.queryByText(/This service has ended/)).toBeNull();
    });
});

describe('the delete dialog', () => {
    it('says how many trips use the calendar', async () => {
        const user = openPanel(1);
        await user.click(screen.getByRole('button', { name: 'delete calendar winter' }));
        expect(within(screen.getByRole('dialog')).getByText('It is used by 2 trips. Remove it from these trips first.')).toBeTruthy();
    });

    it('and when none do', async () => {
        const user = openPanel(2);
        await user.click(screen.getByRole('button', { name: 'delete calendar next_year' }));
        expect(within(screen.getByRole('dialog')).getByText('No trips use it.')).toBeTruthy();
    });
});

describe('saved data', () => {
    it('is unchanged: a quick choice saves the same GTFS days, dates and exceptions as the toggles would', async () => {
        const user = openPanel(0);
        await user.click(screen.getByRole('button', { name: 'every day' }));
        await user.click(screen.getByRole('button', { name: 'weekdays' }));
        await user.click(screen.getByRole('button', { name: 'saturday' }));
        await user.click(screen.getByRole('button', { name: 'save' }));
        await waitFor(() => expect(update).toHaveBeenCalledTimes(1));
        expect(update).toHaveBeenCalledWith('weekday', {
            service_id: 'weekday', monday: 1, tuesday: 1, wednesday: 1, thursday: 1, friday: 1, saturday: 1, sunday: 0,
            start_date: '20260115', end_date: '20260715',
        });
        expect(createDate).toHaveBeenCalledWith({ service_id: 'weekday', date: '20260302', exception_type: 2 });
        expect(store.getState().calendarState.data[0]).toMatchObject({
            startDate: { value: '2026-01-15' }, endDate: { value: '2026-07-15' }, days: [false, true, true, true, true, true, true],
        });
    });
});
