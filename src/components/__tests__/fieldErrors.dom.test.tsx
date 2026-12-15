// @vitest-environment jsdom
/**
 * Red field errors wait for the user: opening a "new …" panel (focusing and
 * leaving a field included) shows none, only the muted "to save: …" line. A
 * required field changed and left (typed, cleared, tabbed away) shows its
 * error; a save attempt shows every missing field's error at once. The stop
 * panel's position is the hint under lat/lon, never a per-field error.
 */

import '../../test/dom';
import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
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
/** The red field errors in the panel: messages, and date fields (no message of their own) with a red border */
const redErrors = () => [
    ...[...document.querySelectorAll('aside .text-danger-ink')].map(e => e.textContent),
    ...[...document.querySelectorAll('aside button.border-red-500')]
        .filter(b => /date/.test(b.textContent ?? '')).map(() => 'red date field'),
];
const hint = () => screen.queryByText(/^to save:/)?.textContent ?? null;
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

    it('opens with no red errors, only the hints', async () => {
        const user = show(<StopContentDetail />);
        await focusAndLeave(user, 'stop name');
        await focusAndLeave(user, 'stop lat');
        expect(redErrors()).toEqual([]);
        expect(hint()).toBe('to save: stop id, stop name, location');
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

    it('a save attempt shows the missing id and name; the position stays one muted hint', async () => {
        const user = show(<StopContentDetail />);
        await user.click(save());
        expect(redErrors()).toEqual(['stop id is required', 'stop name is required']);
        expect(screen.queryByText('place the stop on the map')).toBeNull();
        expect(screen.getByText('click on the map to place the stop')).toBeTruthy();
    });
});

describe('a new route', () => {
    beforeEach(() => {
        store.dispatch(RouteActions.createRoute('#bf0603'));
        store.dispatch(openRouteDetail({ mode: 'new' }));
    });

    it('opens with no red errors; "2 stops" is only in the "to save" hint', async () => {
        const user = show(<RouteContentDetail />);
        await focusAndLeave(user, 'route name');
        expect(redErrors()).toEqual([]);
        expect(hint()).toBe('to save: route id, route name, 2 stops');
        expect(screen.queryByText(/a route needs at least/)).toBeNull();
    });

    it('a save attempt shows the missing id and name', async () => {
        const user = show(<RouteContentDetail />);
        await user.click(save());
        expect(redErrors()).toEqual(['route id is required', 'route name is required']);
        expect(store.getState().routeState.data).toEqual([]);
    });
});

describe('a new calendar', () => {
    beforeEach(() => { store.dispatch(openCalendarDetail({ mode: 'new' })); });

    it('opens with no red errors', async () => {
        const user = show(<CalendarContentDetail />);
        await focusAndLeave(user, 'service id');
        expect(redErrors()).toEqual([]);
        expect(hint()).toBe('to save: service id, start date, end date, an operating day or added date');
    });

    it('a save attempt shows the missing id and marks both missing dates', async () => {
        const user = show(<CalendarContentDetail />);
        await user.click(save());
        expect(redErrors()).toEqual(['service id is required', 'red date field', 'red date field']);
    });
});

describe('a new trip', () => {
    beforeEach(() => { store.dispatch(openTripDetail({ mode: 'new' })); });

    it('opens with no red errors', async () => {
        const user = show(<TripContentDetail />);
        await focusAndLeave(user, 'trip name');
        expect(redErrors()).toEqual([]);
        expect(hint()).toBe('to save: trip id, route, calendar, first and last stop times');
    });

    it('a save attempt shows the missing route, calendar and id', async () => {
        const user = show(<TripContentDetail />);
        await user.click(save());
        expect(redErrors()).toEqual(['route id is required', 'service id is required', 'trip id is required']);
    });
});

it('reopening a new item starts over: errors from the last one are gone', async () => {
    store.dispatch(openStopDetail({ mode: 'new', id: { value: 'stop_001' }, lat: null, lng: null }));
    const user = show(<StopContentDetail />);
    await user.click(save());
    expect(redErrors()).toEqual(['stop id is required', 'stop name is required']);
    await user.click(screen.getByRole('button', { name: 'Close stop panel' }));
    store.dispatch(openStopDetail({ mode: 'new', id: { value: 'stop_001' }, lat: null, lng: null }));
    await focusAndLeave(user, 'stop name');
    expect(redErrors()).toEqual([]);
});
