// @vitest-environment jsdom
/**
 * Exception dates of a calendar: each row needs a date and runs / does not run, and a
 * date can be listed once. Save is blocked until then, with red text under the row.
 * A row that changes nothing has a grey note, which never blocks saving.
 * Saved rows are what the backend writes, as they are, to calendar_dates.txt
 * (service_id, date, exception_type: 1 runs = service added, 2 does not run = removed).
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
import { ApiError, calendarDatesApi, calendarsApi } from '../../services/api';
import type { Calendar } from '../../types';

const NO_TYPE = 'choose runs or does not run';
const NO_DATE = 'pick a date';
const DUPLICATE = 'This date is already in the list.';

const weekday: Calendar = {
    id: { value: 'weekday' }, startDate: { value: '2026-01-01' }, endDate: { value: '2026-12-31' },
    days: [false, true, true, true, true, true, false], exception: 1,
    exceptions: [{ id: { value: 'e1' }, date: { value: '2026-01-15' }, type: { value: '2' } }],
};

type User = ReturnType<typeof userEvent.setup>;
const save = () => screen.getByRole('button', { name: 'save' });
const saveOff = () => save().getAttribute('aria-disabled') === 'true';
const redErrors = () => [...document.querySelectorAll('aside .text-danger-ink')].map(e => e.textContent);
/** The exception rows, each found by its runs / does not run radio group */
const rows = () => screen.queryAllByRole('radiogroup').map(group => {
    const row = group.parentElement!;
    return {
        group,
        errors: () => [...row.querySelectorAll('[data-field-error]')].map(e => e.textContent),
        hint: () => row.querySelector('[id$="-hint"]')?.textContent ?? null,
        date: () => row.querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]')!,
        type: (name: 'runs' | 'does not run') => within(group).getByRole<HTMLInputElement>('radio', { name }),
    };
});
const picker = () => screen.getByRole('dialog');
async function pickDay(user: User, field: HTMLElement, day: number) {
    await user.click(field);
    await user.click(within(picker()).getByRole('button', { name: String(day) }));
}
const addRow = (user: User) => user.click(screen.getByRole('button', { name: 'add date' }));

/** The weekday calendar (valid, Thursday January 15 removed), open for editing */
function openWeekday(changes: Partial<Calendar> = {}) {
    store.dispatch(openCalendarDetail({ mode: 'edit', ...weekday, ...changes, calendarIndex: 0 }));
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
        expect(rows()[1].type('runs').checked).toBe(false);
        expect(rows()[1].type('does not run').checked).toBe(false);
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

        await user.click(rows()[1].type('runs'));
        expect(rows()[1].errors()).toEqual([]);
        expect(saveOff()).toBe(false);
    });

    it('a touched row says what it still needs, without a save attempt', async () => {
        const user = openWeekday();
        await addRow(user);
        await user.click(rows()[1].type('does not run'));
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
        const remove = screen.getAllByRole('button', { name: /^remove / });
        expect(remove.map(button => button.getAttribute('aria-label'))).toEqual(['remove Thu 15 Jan 2026', 'remove date']);
        expect(remove).toHaveLength(2);
        // Not only on hover
        remove.forEach(button => expect(button.closest('.invisible')).toBeNull());
        await user.click(remove[1]);
        expect(rows().map(row => row.date().textContent)).toEqual(['Thu 15 Jan 2026']);
        expect(saveOff()).toBe(false);
    });

    it('the same date twice blocks save and says so under the second row', async () => {
        const user = openWeekday();
        await addRow(user);
        await pickDay(user, rows()[1].date(), 10);
        await user.click(rows()[1].type('runs'));
        expect(saveOff()).toBe(false);

        await addRow(user);
        await pickDay(user, rows()[2].date(), 10);
        await user.click(rows()[2].type('does not run'));
        expect(rows().map(row => row.errors())).toEqual([[], [], [DUPLICATE]]);
        expect(saveOff()).toBe(true);
        await user.click(save());
        expect(update).not.toHaveBeenCalled();

        await pickDay(user, rows()[2].date(), 11);
        expect(redErrors()).toEqual([]);
        expect(saveOff()).toBe(false);
    });

    it('the chosen option is tinted, as the planner route options are', async () => {
        const user = openWeekday();
        const label = (name: 'runs' | 'does not run') => rows()[0].type(name).closest('label')!.className;
        expect(label('does not run')).toContain('bg-primary-soft');
        expect(label('runs')).not.toContain('bg-primary-soft');
        await user.click(rows()[0].type('runs'));
        expect(label('runs')).toContain('bg-primary-soft');
        expect(label('does not run')).not.toContain('bg-primary-soft');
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
        expect(rows()[1].date().textContent).toBe('Mon 05 Jan 2026');
        await user.click(rows()[1].type('runs'));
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

describe('runs / does not run', () => {
    it('is a radio group per row, named by its date; the whole label picks an option', async () => {
        const user = openWeekday();
        await addRow(user);
        expect(screen.getAllByRole('radiogroup').map(group => group.getAttribute('aria-label')))
            .toEqual(['Thu 15 Jan 2026', 'date not chosen']);
        // Runs first, then does not run; a loaded type 2 is "does not run"
        expect(within(rows()[0].group).getAllByRole('radio').map(radio => radio.closest('label')!.textContent)).toEqual(['runs', 'does not run']);
        expect(rows()[0].type('does not run').checked).toBe(true);
        await user.click(within(rows()[0].group).getByText('runs'));
        expect(rows()[0].type('runs').checked).toBe(true);
        expect(rows()[0].type('does not run').checked).toBe(false);
    });

    it('arrow keys move the choice within the row only', async () => {
        const user = openWeekday();
        await addRow(user);
        await pickDay(user, rows()[1].date(), 10);
        await user.click(rows()[1].type('runs'));
        // Tab reaches the checked radio of the first row
        rows()[0].type('does not run').focus();
        await user.keyboard('{ArrowLeft}');
        expect(document.activeElement).toBe(rows()[0].type('runs'));
        expect(rows()[0].type('runs').checked).toBe(true);
        await user.keyboard('{ArrowRight}');
        expect(rows()[0].type('does not run').checked).toBe(true);
        // Past the last option it wraps around in the same row; the next row keeps its choice
        await user.keyboard('{ArrowDown}');
        expect(rows()[0].type('runs').checked).toBe(true);
        expect(rows()[1].type('runs').checked).toBe(true);
    });

    it('a choice made with the keyboard saves as exception_type 1 or 2, as before', async () => {
        const user = openWeekday();
        rows()[0].type('does not run').focus();
        await user.keyboard('{ArrowLeft}');
        await user.click(save());
        await waitFor(() => expect(store.getState().appState.isCalendarDetailOpen).toBe(false));
        expect(createDate.mock.calls.map(([row]) => row)).toEqual([
            { service_id: 'weekday', date: '20260115', exception_type: 1 },
        ]);
        // The store keeps the GTFS value as before ('1' runs, '2' does not run)
        expect(store.getState().calendarState.data[0].exceptions?.[0].type.value).toBe('1');
    });
});

describe('a row that changes nothing', () => {
    const NO_SERVICE_THURSDAYS = 'No change: this service already does not run on Thursdays.';
    const RUNS_THURSDAYS = 'No change: this service already runs on Thursdays.';

    it('says so in grey, follows the weekdays and the choice, and never blocks saving', async () => {
        const user = openWeekday();
        expect(rows()[0].hint()).toBeNull();
        await user.click(screen.getByRole('button', { name: 'thursday' }));
        expect(rows()[0].hint()).toBe(NO_SERVICE_THURSDAYS);
        // Described by the row's hint, and by the GTFS field it sets (its tooltip)
        expect(rows()[0].type('does not run').getAttribute('aria-describedby')!.split(' ')[0]).toMatch(/-hint$/);
        expect(redErrors()).toEqual([]);
        expect(saveOff()).toBe(false);

        await user.click(screen.getByRole('button', { name: 'thursday' }));
        expect(rows()[0].hint()).toBeNull();
        await user.click(rows()[0].type('runs'));
        expect(rows()[0].hint()).toBe(RUNS_THURSDAYS);
        expect(saveOff()).toBe(false);

        await user.click(save());
        await waitFor(() => expect(store.getState().appState.isCalendarDetailOpen).toBe(false));
        expect(createDate.mock.calls.map(([row]) => row)).toEqual([
            { service_id: 'weekday', date: '20260115', exception_type: 1 },
        ]);
    });

    it('a date outside the service dates that does not run says so', () => {
        openWeekday({ startDate: { value: '2026-02-01' } });
        expect(rows()[0].hint()).toBe('No change: this date is outside the service dates.');
        expect(saveOff()).toBe(false);
    });

    it('a duplicate shows its error instead of a note', async () => {
        const user = openWeekday({ days: [false, true, true, true, false, true, false] });
        expect(rows()[0].hint()).toBe(NO_SERVICE_THURSDAYS);
        await addRow(user);
        await user.click(rows()[1].date());
        const now = new Date();
        const monthsBack = (now.getFullYear() - 2026) * 12 + now.getMonth();
        const step = within(picker()).getByRole('button', { name: monthsBack >= 0 ? 'previous month' : 'next month' });
        for (let i = 0; i < Math.abs(monthsBack); i++) await user.click(step);
        await user.click(within(picker()).getByRole('button', { name: '15' }));
        await user.click(rows()[1].type('does not run'));
        expect(rows()[1].errors()).toEqual([DUPLICATE]);
        expect(rows()[1].hint()).toBeNull();
        expect(saveOff()).toBe(true);
    });
});

describe('date picker', () => {
    it('opens outside the panel (its overflow would clip it); Escape closes it, back to the field', async () => {
        const user = openWeekday();
        for (const field of screen.getAllByRole('button', { name: /^([A-Z][a-z]{2} )?\d{2} [A-Z][a-z]{2} \d{4}$/ })) {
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

describe('GTFS field names', () => {
    it('runs / does not run show the field they set (calendar_dates.exception_type) on hover and keyboard focus', () => {
        openWeekday();
        for (const [name, text] of [['runs', 'GTFS: calendar_dates.exception_type = 1'], ['does not run', 'GTFS: calendar_dates.exception_type = 2']] as const) {
            const radio = rows()[0].type(name);
            const tip = document.getElementById(radio.getAttribute('aria-describedby')!.split(' ').at(-1)!)!;
            expect([tip.getAttribute('role'), tip.textContent]).toEqual(['tooltip', text]);
            // The shared Tooltip: shown while hovered or while the radio has keyboard focus
            expect(tip.className).toContain('group-hover/tip:visible');
            expect(tip.className).toContain('group-has-[:focus-visible]/tip:visible');
        }
    });
});

describe('a new calendar whose save failed after it was created', () => {
    const create = vi.spyOn(calendarsApi, 'create');
    const getById = vi.spyOn(calendarsApi, 'getById');
    const remove = vi.spyOn(calendarsApi, 'delete');

    /** A new calendar, saved once with its exception date failing */
    async function failOnce() {
        for (const call of [create, remove]) call.mockReset().mockResolvedValue({} as never);
        getById.mockReset().mockRejectedValue(new ApiError(404, 'Calendar not found'));
        createDate.mockRejectedValueOnce(new ApiError(500, 'the server is offline'));
        store.dispatch(openCalendarDetail({ mode: 'new' }));
        const user = userEvent.setup();
        render(<Provider store={store}><UnsavedChangesProvider><CalendarContentDetail /></UnsavedChangesProvider></Provider>);
        await user.type(screen.getByLabelText('service id'), 'nightly');
        await user.click(screen.getByRole('button', { name: 'monday' }));
        await pickDay(user, screen.getByRole('button', { name: 'select start date' }), 10);
        await pickDay(user, screen.getByRole('button', { name: 'select end date' }), 20);
        await addRow(user);
        await pickDay(user, rows()[0].date(), 15);
        await user.click(rows()[0].type('runs'));
        await user.click(save());
        await screen.findByText(/Couldn't save the calendar/);
        expect(create).toHaveBeenCalledTimes(1);
        return user;
    }

    it('saving again updates it and replaces its dates, instead of creating it twice', async () => {
        const user = await failOnce();
        await user.click(save());
        await waitFor(() => expect(store.getState().calendarState.data.map(c => c.id.value)).toEqual(['weekday', 'nightly']));
        expect(create).toHaveBeenCalledTimes(1);
        expect(update).toHaveBeenCalledWith('nightly', expect.objectContaining({ service_id: 'nightly', monday: 1 }));
        expect(removeDates).toHaveBeenCalledWith('nightly');
        expect(createDate).toHaveBeenCalledTimes(2);
    });

    it('saving again under another id removes the half-saved one first', async () => {
        const user = await failOnce();
        await user.clear(screen.getByLabelText('service id'));
        await user.type(screen.getByLabelText('service id'), 'night');
        await user.click(save());
        await waitFor(() => expect(store.getState().calendarState.data.map(c => c.id.value)).toEqual(['weekday', 'night']));
        expect(removeDates).toHaveBeenCalledWith('nightly');
        expect(remove).toHaveBeenCalledWith('nightly');
        expect(update).not.toHaveBeenCalled();
        expect(create).toHaveBeenLastCalledWith(expect.objectContaining({ service_id: 'night' }));
    });
});
