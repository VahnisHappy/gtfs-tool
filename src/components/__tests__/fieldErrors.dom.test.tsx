// @vitest-environment jsdom
/**
 * Red field errors wait for the user: opening a "new …" panel (focusing and
 * leaving a field included) shows none. A
 * required field changed and left (typed, cleared, tabbed away) shows its
 * error; a save attempt shows every missing requirement's message at once
 * (fields and sections: stop position, route stops, calendar days, trip
 * times) and focuses the first. The blocked save button is described as
 * incomplete, and by the first error, for screen readers.
 */

import '../../test/dom';
import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import type { ReactElement } from 'react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import store from '../../store';
import {
    closeCalendarDetail, closeRouteDetail, closeStopDetail, closeTripDetail,
    openCalendarDetail, openRouteDetail, openStopDetail, openTripDetail,
} from '../../store/slices/appSlice';
import { RouteActions, StopActions } from '../../store/actions';
import calendarSlice from '../../store/slices/calendarSlice';
import tripSlice from '../../store/slices/tripSlice';
import StopContentDetail from '../organisms/StopContentDetail';
import RouteContentDetail from '../organisms/RouteContentDetail';
import CalendarContentDetail from '../organisms/CalendarContentDetail';
import TripContentDetail from '../organisms/TripContentDetail';
import UnsavedChangesProvider from '../organisms/UnsavedChangesProvider';

const show = (panel: ReactElement) => {
    const user = userEvent.setup();
    render(<Provider store={store}><UnsavedChangesProvider>{panel}</UnsavedChangesProvider></Provider>);
    return user;
};
/** The red messages in the panel, in order */
const redErrors = () => [...document.querySelectorAll('aside .text-danger-ink')].map(e => e.textContent);
/** What the blocked save button reads to screen readers (the visible hint line is gone) */
const describedBy = () => (save().getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean)
    .map(id => document.getElementById(id)?.textContent);
const hint = () => screen.queryByText(/^incomplete:/)?.textContent ?? null;
const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const save = () => screen.getByRole('button', { name: 'save' });

/** Focus a field and leave it without changing it (as a panel focusing it on open, then a map click) */
async function focusAndLeave(user: ReturnType<typeof userEvent.setup>, label: string) {
    await user.click(field(label));
    await user.click(document.body);
}

beforeEach(() => {
    store.dispatch(closeStopDetail());
    store.dispatch(closeRouteDetail());
    store.dispatch(closeCalendarDetail());
    store.dispatch(closeTripDetail());
    store.dispatch(RouteActions.cancelEditingRoute());
    store.dispatch(StopActions.setStops([]));
    store.dispatch(RouteActions.setRoutes([]));
    store.dispatch(calendarSlice.actions.setCalendar([]));
    store.dispatch(tripSlice.actions.setTrips([]));
});
afterEach(cleanup);

describe('a new stop', () => {
    beforeEach(() => { store.dispatch(openStopDetail({ mode: 'new', id: { value: 'stop_001' }, lat: null, lng: null })); });

    it('opens with no red errors, only the muted position hint', async () => {
        const user = show(<StopContentDetail />);
        await focusAndLeave(user, 'stop name');
        await focusAndLeave(user, 'stop lat');
        expect(redErrors()).toEqual([]);
        expect(hint()).toBe('incomplete: stop id, stop name, location');
        expect(screen.getByText('click on the map to place the stop')).toBeTruthy();
    });

    it('a name typed and cleared, then left, says it is required', async () => {
        const user = show(<StopContentDetail />);
        await user.type(field('stop name'), 'S');
        await user.clear(field('stop name'));
        expect(redErrors()).toEqual([]);
        await user.tab();
        expect(redErrors()).toEqual(['stop name is required']);
    });

    it('an id typed and cleared says it is required (the suggested id is only a placeholder)', async () => {
        const user = show(<StopContentDetail />);
        expect(field('stop id').placeholder).toBe('stop_001');
        await user.type(field('stop id'), 'x');
        await user.clear(field('stop id'));
        await user.tab();
        expect(redErrors()).toEqual(['stop id is required']);
    });

    it('a save attempt shows every missing message, focuses the first and describes the save button', async () => {
        const user = show(<StopContentDetail />);
        expect(describedBy()).toEqual(['incomplete: stop id, stop name, location']);
        await user.click(save());
        // The position: one message (the hint, now red), never one per lat/lon field
        expect(redErrors()).toEqual(['stop id is required', 'stop name is required', 'click on the map to place the stop']);
        await waitFor(() => expect(document.activeElement).toBe(field('stop id')));
        expect(describedBy()).toEqual(['incomplete: stop id, stop name, location', 'stop id is required']);
    });
});

describe('a new route', () => {
    beforeEach(() => {
        store.dispatch(RouteActions.createRoute('#bf0603'));
        store.dispatch(openRouteDetail({ mode: 'new' }));
    });

    it('opens with no red errors', async () => {
        const user = show(<RouteContentDetail />);
        await focusAndLeave(user, 'route name');
        expect(redErrors()).toEqual([]);
        expect(hint()).toBe('incomplete: route id, route name, 2 stops');
    });

    it('a save attempt shows the missing id, name and stops', async () => {
        const user = show(<RouteContentDetail />);
        await user.click(save());
        expect(redErrors()).toEqual(['route id is required', 'route name is required', 'add at least 2 stops']);
        expect(store.getState().routeState.data).toEqual([]);
    });
});

describe('a new calendar', () => {
    beforeEach(() => { store.dispatch(openCalendarDetail({ mode: 'new' })); });

    it('opens with no red errors', async () => {
        const user = show(<CalendarContentDetail />);
        await focusAndLeave(user, 'service id');
        expect(redErrors()).toEqual([]);
        expect(hint()).toBe('incomplete: service id, start date, end date, an operating day or added date');
    });

    it('a save attempt shows the missing id, days and both dates', async () => {
        const user = show(<CalendarContentDetail />);
        await user.click(save());
        expect(redErrors()).toEqual([
            'service id is required',
            'select at least one day or add an exception date',
            'start date is required',
            'end date is required',
        ]);
    });

    it('an end date before the start date says so under it', async () => {
        const user = show(<CalendarContentDetail />);
        await user.click(screen.getByRole('button', { name: 'select start date' }));
        await user.click(screen.getByRole('button', { name: '20' }));
        await user.click(screen.getByRole('button', { name: 'select end date' }));
        await user.click(screen.getByRole('button', { name: '10' }));
        expect(redErrors()).toEqual(["end date can't be before start date"]);
    });
});

describe('a new trip', () => {
    beforeEach(() => { store.dispatch(openTripDetail({ mode: 'new' })); });

    it('opens with no red errors', async () => {
        const user = show(<TripContentDetail />);
        await focusAndLeave(user, 'trip name');
        expect(redErrors()).toEqual([]);
        expect(hint()).toBe('incomplete: trip id, route, calendar, first and last stop times');
    });

    it('a save attempt shows the missing route, calendar, id and stop times', async () => {
        const user = show(<TripContentDetail />);
        await user.click(save());
        expect(redErrors()).toEqual(['route id is required', 'service id is required', 'trip id is required', 'add times for the first and last stop']);
    });
});

it('reopening a new item starts over: errors from the last one are gone', async () => {
    store.dispatch(openStopDetail({ mode: 'new', id: { value: 'stop_001' }, lat: null, lng: null }));
    const user = show(<StopContentDetail />);
    await user.click(save());
    expect(redErrors()).toEqual(['stop id is required', 'stop name is required', 'click on the map to place the stop']);
    await user.click(screen.getByRole('button', { name: 'Close stop panel' }));
    store.dispatch(openStopDetail({ mode: 'new', id: { value: 'stop_001' }, lat: null, lng: null }));
    await focusAndLeave(user, 'stop name');
    expect(redErrors()).toEqual([]);
});
