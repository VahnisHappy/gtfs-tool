// @vitest-environment jsdom
/**
 * "new …" items are drafts until saved: opening one or cancelling it leaves
 * the list and its count as they were, saving adds exactly one. Save follows
 * the same rule on every panel, new or editing: off (grey) until the required
 * fields are complete, with a muted "to save: …" line saying what's missing.
 * Each tab is rendered with its panel, in the DOM, with the real store.
 */

import '../../test/dom';
import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { useEffect } from 'react';
import type { ReactElement } from 'react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import store from '../../store';
import {
    closeCalendarDetail, closeRouteDetail, closeStopDetail, closeTripDetail, openStopDetail,
} from '../../store/slices/appSlice';
import { RouteActions, StopActions } from '../../store/actions';
import calendarSlice from '../../store/slices/calendarSlice';
import tripSlice from '../../store/slices/tripSlice';
import StopContent from '../templates/StopContent';
import RouteContent from '../templates/RouteContent';
import CalendarContent from '../templates/CalendarContent';
import TripContent from '../templates/TripContent';
import StopContentDetail from '../organisms/StopContentDetail';
import RouteContentDetail from '../organisms/RouteContentDetail';
import CalendarContentDetail from '../organisms/CalendarContentDetail';
import TripContentDetail from '../organisms/TripContentDetail';
import UnsavedChangesProvider from '../organisms/UnsavedChangesProvider';
import { useMoveOpenStop } from '../../hooks/useMoveOpenStop';
import { ApiError, calendarsApi, routesApi, stopsApi } from '../../services/api';
import type { Calendar, Point, Route, Stop, Trip } from '../../types';

// The trips API (RTK Query; its fetch and jsdom's AbortSignal don't mix): saving succeeds
const addTrip = vi.hoisted(() => vi.fn(() => ({ unwrap: () => Promise.resolve({}) })));
vi.mock('../../services/gtfsApi', async importOriginal => ({
    ...await importOriginal<typeof import('../../services/gtfsApi')>(),
    useAddTripMutation: () => [addTrip],
}));

const siam: Stop = { id: { value: 'siam' }, name: { value: 'Siam' }, lat: 13.7455, lng: 100.5341 };
const chidlom: Stop = { id: { value: 'chidlom' }, name: { value: 'Chit Lom' }, lat: 13.7440, lng: 100.5430 };
const route: Route = {
    id: { value: 'R1' }, name: { value: 'Sukhumvit' }, routeType: 3, stopIds: ['siam', 'chidlom'], path: [], color: '#bf0603', edit: false,
};
const calendar: Calendar = {
    id: { value: 'weekday' }, startDate: { value: '2026-01-01' }, endDate: { value: '2026-12-31' },
    days: [false, true, true, true, true, true, false], exception: 0,
};
const trip: Trip = { id: { value: 'T1' }, routeId: 'R1', serviceId: 'weekday', stopTimes: [] };

const user = () => userEvent.setup();
const show = (ui: ReactElement) => render(<Provider store={store}><UnsavedChangesProvider>{ui}</UnsavedChangesProvider></Provider>);
/** The list header, e.g. "1 route"; null for an empty list (no header) */
const header = (kind: string) => screen.queryByRole('heading', { name: new RegExp(`^\\d+ ${kind}s?$`) })?.textContent ?? null;
const save = () => screen.getByRole('button', { name: 'save' });
const saveOff = () => save().getAttribute('aria-disabled') === 'true';
const hint = () => screen.queryByText(/^incomplete:/)?.textContent ?? null;
const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const notFound = () => Promise.reject(new ApiError(404, 'not found'));

/** Close the panel and confirm discarding the changes (when it asks) */
async function cancelPanel(u: ReturnType<typeof userEvent.setup>, closeLabel: string) {
    await u.click(screen.getByRole('button', { name: closeLabel }));
    const discard = screen.queryByRole('button', { name: 'discard' });
    if (discard) await u.click(discard);
}

/** Pick a day of the shown month in a date field (its button: "select start date", or the date it shows) */
async function pickDay(u: ReturnType<typeof userEvent.setup>, dateButton: string | HTMLElement, day: number) {
    await u.click(typeof dateButton === 'string' ? screen.getByRole('button', { name: dateButton }) : dateButton);
    await u.click(screen.getByRole('button', { name: String(day) }));
}

beforeEach(() => {
    store.dispatch(closeStopDetail());
    store.dispatch(closeRouteDetail());
    store.dispatch(closeCalendarDetail());
    store.dispatch(closeTripDetail());
    store.dispatch(RouteActions.cancelEditingRoute());
    store.dispatch(StopActions.setStops([siam, chidlom]));
    store.dispatch(RouteActions.setRoutes([route]));
    store.dispatch(calendarSlice.actions.setCalendar([calendar]));
    store.dispatch(tripSlice.actions.setTrips([trip]));
});
afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
});

describe('stops', () => {
    let clickMap: (point: Point) => void = () => {};
    function MapClicks() {
        const move = useMoveOpenStop();
        useEffect(() => { clickMap = move; }, [move]);
        return null;
    }

    it('opening, placing and cancelling a new stop leave the count; saving adds one', async () => {
        const u = user();
        show(<><StopContent /><StopContentDetail /><MapClicks /></>);
        expect(header('stop')).toBe('2 stops');

        await u.click(screen.getByRole('button', { name: 'new stop' }));
        act(() => clickMap({ lat: 13.72, lng: 100.52 }));
        expect(header('stop')).toBe('2 stops');
        await cancelPanel(u, 'Close stop panel');
        expect(header('stop')).toBe('2 stops');

        vi.spyOn(stopsApi, 'create').mockResolvedValue({} as never);
        vi.spyOn(stopsApi, 'getById').mockImplementation(notFound);
        await u.click(screen.getByRole('button', { name: 'new stop' }));
        expect(hint()).toBe('incomplete: stop id, stop name, location');
        expect(saveOff()).toBe(true);
        await u.type(field('stop id'), 'rtw');
        act(() => clickMap({ lat: 13.72, lng: 100.52 }));
        await u.type(field('stop name'), 'Ratchathewi');
        expect(hint()).toBeNull();
        expect(saveOff()).toBe(false);
        await u.click(save());
        expect(header('stop')).toBe('3 stops');
    });

    it('editing uses the same rule: an emptied name turns save off', async () => {
        const u = user();
        store.dispatch(openStopDetail({ mode: 'edit', ...siam, stopIndex: 0 }));
        show(<StopContentDetail />);
        expect(saveOff()).toBe(false);
        await u.clear(field('stop name'));
        expect(saveOff()).toBe(true);
        expect(hint()).toBe('incomplete: stop name');
    });
});

describe('routes', () => {
    it('opening and cancelling a new route leave the count; saving adds one', async () => {
        const u = user();
        show(<><RouteContent /><RouteContentDetail /></>);
        expect(header('route')).toBe('1 route');

        await u.click(screen.getByRole('button', { name: 'new route' }));
        expect(header('route')).toBe('1 route');
        act(() => { store.dispatch(RouteActions.addStopToRoute('siam')); });
        await cancelPanel(u, 'Close route panel');
        expect(header('route')).toBe('1 route');
        expect(store.getState().routeState.draft).toBeNull();

        vi.spyOn(routesApi, 'create').mockResolvedValue({} as never);
        vi.spyOn(routesApi, 'getById').mockImplementation(notFound);
        await u.click(screen.getByRole('button', { name: 'new route' }));
        expect(hint()).toBe('incomplete: route id, route name, 2 stops');
        expect(saveOff()).toBe(true);
        await u.type(field('route id'), 'R2');
        act(() => { store.dispatch(RouteActions.addStopToRoute('siam')); });
        await u.type(field('route name'), 'Silom');
        expect(hint()).toBe('incomplete: 2 stops');
        act(() => { store.dispatch(RouteActions.addStopToRoute('chidlom')); });
        expect(hint()).toBeNull();
        expect(saveOff()).toBe(false);
        await u.click(save());
        expect(header('route')).toBe('2 routes');
        expect(store.getState().routeState.data.map(r => r.id.value)).toEqual(['R1', 'R2']);
    });
});

describe('calendars', () => {
    it('opening and cancelling a new calendar leave the count; saving adds one', async () => {
        const u = user();
        store.dispatch(calendarSlice.actions.setCalendar([]));
        show(<><CalendarContent /><CalendarContentDetail /></>);
        expect(header('calendar')).toBeNull();
        expect(screen.getByText(/^no calendars yet/)).toBeTruthy();

        await u.click(screen.getByRole('button', { name: 'new calendar' }));
        expect(header('calendar')).toBeNull();
        await cancelPanel(u, 'Close calendar panel');
        expect(header('calendar')).toBeNull();

        vi.spyOn(calendarsApi, 'create').mockResolvedValue({} as never);
        vi.spyOn(calendarsApi, 'getById').mockImplementation(notFound);
        await u.click(screen.getByRole('button', { name: 'new calendar' }));
        expect(hint()).toBe('incomplete: service id, start date, end date, a weekday or a date it runs');
        expect(saveOff()).toBe(true);
        await u.type(field('service id'), 'weekend');

        // End before start
        await pickDay(u, 'select start date', 20);
        await pickDay(u, 'select end date', 10);
        expect(hint()).toBe('incomplete: end date on or after start date, a weekday or a date it runs');

        // The end date's field (it shows the date picked): pick a later day
        await pickDay(u, screen.getAllByRole('button', { name: /\d{4}$/ })[1], 25);
        expect(hint()).toBe('incomplete: a weekday or a date it runs');
        await u.click(screen.getByRole('button', { name: 'monday' }));
        expect(hint()).toBeNull();
        expect(saveOff()).toBe(false);
        await u.click(save());
        expect(header('calendar')).toBe('1 calendar');
    });
});

describe('trips', () => {
    it('opening and cancelling a new trip leave the count; saving adds one', async () => {
        const u = user();
        show(<><TripContent /><TripContentDetail /></>);
        expect(header('trip')).toBe('1 trip');

        await u.click(screen.getByRole('button', { name: 'new trip' }));
        expect(header('trip')).toBe('1 trip');
        await cancelPanel(u, 'Close trip panel');
        expect(header('trip')).toBe('1 trip');

        await u.click(screen.getByRole('button', { name: 'new trip' }));
        expect(hint()).toBe('incomplete: trip id, route, calendar, first and last stop times');
        expect(saveOff()).toBe(true);
        await u.type(field('trip id'), 'T2');
        // Optional: saved as GTFS trip_short_name
        await u.type(field('trip name'), 'Morning express');

        await u.click(screen.getByRole('button', { name: 'select route' }));
        await u.click(screen.getByText('Sukhumvit · R1', { selector: 'li' }));
        await u.click(screen.getByRole('button', { name: 'select service' }));
        await u.click(screen.getByText('weekday · mon–fri', { selector: 'li' }));
        expect(hint()).toBe('incomplete: first and last stop times');

        // Each stop's times are inputs in its row
        const [firstArrival, lastArrival] = screen.getAllByLabelText(/^arrive at /);
        const [firstDeparture, lastDeparture] = screen.getAllByLabelText(/^depart at /);
        await u.type(firstArrival, '08:00:00');
        await u.type(firstDeparture, '08:01:00');
        expect(hint()).toBe('incomplete: last stop times');
        await u.type(lastArrival, '08:10:00');
        await u.type(lastDeparture, '08:10:00');
        expect(hint()).toBeNull();
        expect(saveOff()).toBe(false);
        await u.click(save());
        expect(addTrip).toHaveBeenCalledTimes(1);
        expect(addTrip).toHaveBeenCalledWith(expect.objectContaining({ trip_id: 'T2', trip_short_name: 'Morning express' }));
        // The pickers show names and days; what is saved is still the ids
        expect(addTrip).toHaveBeenCalledWith(expect.objectContaining({ route_id: 'R1', service_id: 'weekday' }));
        expect(store.getState().tripState.data[1]).toMatchObject({ id: { value: 'T2' }, shortName: 'Morning express' });
        expect(header('trip')).toBe('2 trips');
    });
});
