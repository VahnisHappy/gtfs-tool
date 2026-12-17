// @vitest-environment jsdom
/**
 * Exception dates of a calendar: each row needs a date and a type, and a date
 * can be listed once. Save is blocked until then, with red text under the row.
 * Saved rows are what the backend writes, as they are, to calendar_dates.txt
 * (service_id, date, exception_type: 1 added, 2 removed).
 */

import '../../test/dom';
import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import store from '../../store';
import { closeCalendarDetail, openCalendarDetail } from '../../store/slices/appSlice';
import calendarSlice from '../../store/slices/calendarSlice';
import CalendarContentDetail from '../organisms/CalendarContentDetail';
import UnsavedChangesProvider from '../organisms/UnsavedChangesProvider';
import { calendarDatesApi, calendarsApi } from '../../services/api';
import type { Calendar } from '../../types';

const NO_TYPE = 'choose service added or removed';
const NO_DATE = 'pick a date';
const DUPLICATE = 'this date is already listed';

const weekday: Calendar = {
    id: { value: 'weekday' }, startDate: { value: '2026-01-01' }, endDate: { value: '2026-12-31' },
    days: [false, true, true, true, true, true, false], exception: 1,
    exceptions: [{ id: { value: 'e1' }, date: { value: '2026-01-15' }, type: { value: '2' } }],
};

type User = ReturnType<typeof userEvent.setup>;
const save = () => screen.getByRole('button', { name: 'save' });
const saveOff = () => save().getAttribute('aria-disabled') === 'true';
const redErrors = () => [...document.querySelectorAll('aside .text-danger-ink')].map(e => e.textContent);
/** The exception rows, each found by its type toggle */
const rows = () => screen.queryAllByRole('group', { name: 'exception type' }).map(group => {
    const row = group.parentElement!;
    return {
        errors: () => [...row.querySelectorAll('[data-field-error]')].map(e => e.textContent),
        date: () => row.querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]')!,
        type: (name: string) => within(group).getByRole('button', { name }),
    };
});
const picker = () => screen.getByRole('dialog');
async function pickDay(user: User, field: HTMLElement, day: number) {
    await user.click(field);
    await user.click(within(picker()).getByRole('button', { name: String(day) }));
}
const addRow = (user: User) => user.click(screen.getByRole('button', { name: 'add exception date' }));

/** The weekday calendar (valid, January 15 removed), open for editing */
function openWeekday() {
    store.dispatch(openCalendarDetail({ mode: 'edit', ...weekday, calendarIndex: 0 }));
    const user = userEvent.setup();
    render(<Provider store={store}><UnsavedChangesProvider><CalendarContentDetail /></UnsavedChangesProvider></Provider>);
    return user;
}

const update = vi.spyOn(calendarsApi, 'update');
const removeDates = vi.spyOn(calendarDatesApi, 'deleteByServiceId');
const createDate = vi.spyOn(calendarDatesApi, 'create');

beforeEach(() => {
    for (const call of [update, removeDates, createDate]) call.mockReset().mockResolvedValue({} as never);
    store.dispatch(closeCalendarDetail());
    store.dispatch(calendarSlice.actions.setCalendar([weekday]));
});
afterEach(cleanup);

describe('exception rows', () => {
    it('a new row starts with no type selected and no errors, and blocks save', async () => {
        const user = openWeekday();
        expect(saveOff()).toBe(false);
        await addRow(user);
        expect(rows()[1].type('service added').getAttribute('aria-pressed')).toBe('false');
        expect(rows()[1].type('service removed').getAttribute('aria-pressed')).toBe('false');
        expect(redErrors()).toEqual([]);
        expect(saveOff()).toBe(true);
    });

    it('an exception without a type blocks save and says so', async () => {
        const user = openWeekday();
        await addRow(user);
        await user.click(save());
        expect(rows()[1].errors()).toEqual([NO_DATE, NO_TYPE]);
        // The complete row above stays clean, and the first error's field gets focus
        expect(rows()[0].errors()).toEqual([]);
        await waitFor(() => expect(document.activeElement).toBe(rows()[1].date()));

        await pickDay(user, rows()[1].date(), 20);
        expect(rows()[1].errors()).toEqual([NO_TYPE]);
        await user.click(save());
        expect(update).not.toHaveBeenCalled();
        expect(createDate).not.toHaveBeenCalled();

        await user.click(rows()[1].type('service added'));
        expect(rows()[1].errors()).toEqual([]);
        expect(saveOff()).toBe(false);
    });

    it('a touched row says what it still needs, without a save attempt', async () => {
        const user = openWeekday();
        await addRow(user);
        await user.click(rows()[1].type('service removed'));
        expect(rows()[1].errors()).toEqual([NO_DATE]);
    });

    it('Enter in a field does not save an incomplete row either', async () => {
        const user = openWeekday();
        await addRow(user);
        await user.type(screen.getByLabelText('service id'), '{Enter}');
        await waitFor(() => expect(rows()[1].errors()).toEqual([NO_DATE, NO_TYPE]));
        expect(update).not.toHaveBeenCalled();
    });

    it('every row has a visible remove button, which removes that row only', async () => {
        const user = openWeekday();
        await addRow(user);
        const remove = screen.getAllByRole('button', { name: 'remove exception date' });
        expect(remove).toHaveLength(2);
        // Not only on hover
        remove.forEach(button => expect(button.closest('.invisible')).toBeNull());
        await user.click(remove[1]);
        expect(rows().map(row => row.date().textContent)).toEqual(['15 Jan 2026']);
        expect(saveOff()).toBe(false);
    });

    it('the same date twice blocks save and says so under the second row', async () => {
        const user = openWeekday();
        await addRow(user);
        await pickDay(user, rows()[1].date(), 10);
        await user.click(rows()[1].type('service added'));
        expect(saveOff()).toBe(false);

        await addRow(user);
        await pickDay(user, rows()[2].date(), 10);
        await user.click(rows()[2].type('service removed'));
        expect(rows().map(row => row.errors())).toEqual([[], [], [DUPLICATE]]);
        expect(saveOff()).toBe(true);
        await user.click(save());
        expect(update).not.toHaveBeenCalled();

        await pickDay(user, rows()[2].date(), 11);
        expect(redErrors()).toEqual([]);
        expect(saveOff()).toBe(false);
    });

    it('the selected type has the primary colour, added and removed alike', async () => {
        const user = openWeekday();
        expect(rows()[0].type('service removed').className).toContain('bg-primary');
        expect(rows()[0].type('service added').className).not.toContain('bg-primary');
        await user.click(rows()[0].type('service added'));
        expect(rows()[0].type('service added').className).toContain('bg-primary');
        expect(rows()[0].type('service removed').className).not.toContain('bg-primary');
    });

    it('a valid calendar saves its exceptions as calendar_dates rows: 1 added, 2 removed', async () => {
        const user = openWeekday();
        await addRow(user);
        // January, like the first row
        await user.click(rows()[1].date());
        const now = new Date();
        const monthsBack = (now.getFullYear() - 2026) * 12 + now.getMonth();
        const step = within(picker()).getByRole('button', { name: monthsBack >= 0 ? 'previous month' : 'next month' });
        for (let i = 0; i < Math.abs(monthsBack); i++) await user.click(step);
        await user.click(within(picker()).getByRole('button', { name: '5' }));
        expect(rows()[1].date().textContent).toBe('05 Jan 2026');
        await user.click(rows()[1].type('service added'));
        await user.click(save());

        await waitFor(() => expect(store.getState().appState.isCalendarDetailOpen).toBe(false));
        expect(update).toHaveBeenCalledTimes(1);
        expect(removeDates).toHaveBeenCalledWith('weekday');
        expect(createDate.mock.calls.map(([row]) => row)).toEqual([
            { service_id: 'weekday', date: '20260115', exception_type: 2 },
            { service_id: 'weekday', date: '20260105', exception_type: 1 },
        ]);
        expect(store.getState().calendarState.data[0].exceptions).toHaveLength(2);
    });
});

describe('date picker', () => {
    it('opens outside the panel (its overflow would clip it); Escape closes it, back to the field', async () => {
        const user = openWeekday();
        for (const field of screen.getAllByRole('button', { name: /^\d{2} [A-Z][a-z]{2} \d{4}$/ })) {
            await user.click(field);
            expect(picker().closest('aside')).toBeNull();
            await user.keyboard('{Escape}');
            expect(screen.queryByRole('dialog')).toBeNull();
            expect(document.activeElement).toBe(field);
        }
        expect.assertions(9);
    });
});

describe('clearing the old exception dates fails', () => {
    it('stops the save and says so; nothing is written over them, and saving again works', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const user = openWeekday();
        removeDates.mockRejectedValueOnce(new Error('database is down'));
        await user.click(save());
        expect((await screen.findByRole('alert')).textContent).toBe(
            'Couldn\'t save the calendar: its old exception dates couldn\'t be cleared (database is down). Your changes are still here — try saving again.',
        );
        expect(createDate).not.toHaveBeenCalled();
        expect(store.getState().appState.isCalendarDetailOpen).toBe(true);

        await user.click(save());
        await waitFor(() => expect(store.getState().appState.isCalendarDetailOpen).toBe(false));
        expect(createDate).toHaveBeenCalledOnce();
    });
});
