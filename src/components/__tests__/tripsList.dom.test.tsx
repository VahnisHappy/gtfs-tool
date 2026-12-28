// @vitest-environment jsdom
/**
 * The trips tab: trips grouped by route (the routes tab's order), each group by first
 * departure, trips without times last ("no times yet"). A row: first departure – last
 * arrival (past midnight as "01:10 (+1 day)"), the trip's name (its id without one), and
 * on the right its days and number of stops. A missing route or calendar is named in the danger colour. Rows use
 * the shared states; a click on the open trip closes it. The empty list explains trips,
 * and what to add first.
 */

import { heardText, seenText } from '../../test/dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import store from '../../store';
import { RouteActions } from '../../store/actions';
import { closeTripDetail } from '../../store/slices/appSlice';
import calendarSlice from '../../store/slices/calendarSlice';
import tripSlice from '../../store/slices/tripSlice';
import TripContent from '../templates/TripContent';
import TripContentDetail from '../organisms/TripContentDetail';
import UnsavedChangesProvider from '../organisms/UnsavedChangesProvider';
import type { Calendar, Route, Time, Trip } from '../../types';

const route = (id: string, name: string, color = '#bf0603'): Route => ({ id: { value: id }, name: { value: name }, routeType: 3, stopIds: [], path: [], color, edit: false });
const calendar = (id: string, days: Calendar['days']): Calendar => ({ id: { value: id }, startDate: { value: '2026-01-01' }, endDate: { value: '2026-12-31' }, days, exception: 0 });
const t = (text: string | null): { value: Time | null } => {
    if (!text) return { value: null };
    const [hour, minute] = text.split(':').map(Number);
    return { value: { hour, minute, second: 0 } };
};
const trip = (id: string, routeId: string | null, serviceId: string | null, from: string | null, to: string | null, shortName?: string): Trip => ({
    id: { value: id }, routeId, serviceId, ...(shortName ? { shortName } : {}),
    stopTimes: [
        { stopId: 'a', arrivalTime: t(from), departureTime: t(from) },
        { stopId: 'b', arrivalTime: t(null), departureTime: t(null) },
        { stopId: 'c', arrivalTime: t(to), departureTime: t(to) },
    ],
});

const WEEKDAYS: Calendar['days'] = [false, true, true, true, true, true, false];
const WEEKEND: Calendar['days'] = [true, false, false, false, false, false, true];
const EVERY_DAY: Calendar['days'] = [true, true, true, true, true, true, true];

function show(trips: Trip[], routes: Route[] = [route('R2', 'Silom'), route('R10', '', '#ffe100')], calendars = [calendar('wk', WEEKDAYS), calendar('we', WEEKEND), calendar('all', EVERY_DAY)]) {
    store.dispatch(RouteActions.setRoutes(routes));
    store.dispatch(calendarSlice.actions.setCalendar(calendars));
    store.dispatch(tripSlice.actions.setTrips(trips));
    const user = userEvent.setup();
    // The trip panel too: a click on the open trip closes it through the panel
    render(<Provider store={store}><UnsavedChangesProvider><div data-testid="list"><TripContent /></div><TripContentDetail /></UnsavedChangesProvider></Provider>);
    return user;
}
const list = () => within(screen.getByTestId('list'));
const groups = () => list().queryAllByRole('region').map(section => ({
    heading: within(section).getByRole('heading').textContent,
    rows: within(section).getAllByRole('button').map(heardText),
}));

beforeEach(() => store.dispatch(closeTripDetail()));
afterEach(cleanup);

describe('the trips list', () => {
    it('groups trips by route in the routes tab order, each by first departure, no times last', () => {
        show([
            trip('t-late', 'R2', 'wk', '09:00', '09:40'),
            trip('t-early', 'R2', 'we', '06:15', '06:55', 'Early bird'),
            trip('t-none', 'R2', 'wk', null, null),
            trip('t-ten', 'R10', 'all', '07:00', '07:30'),
        ]);
        expect(groups()).toEqual([
            // R2 sorts before R10 (as in the routes tab); a heading is the short name
            // A row: times, its name (the id only without one), days, stops; screen readers hear
            // "to" for the dash, and commas
            { heading: 'Silom', rows: ['06:15 to 06:55, Early bird, sat, sun, 3 stops', '09:00 to 09:40, t-late, mon–fri, 3 stops', 'no times yet, t-none, mon–fri, 3 stops'] },
            // No short name: the id
            { heading: 'R10', rows: ['07:00 to 07:30, t-ten, every day, 3 stops'] },
        ]);
    });

    it('shows each route\'s colour bar, the same for every colour, with no outline', () => {
        show([trip('a', 'R2', 'wk', '08:00', '09:00'), trip('b', 'R10', 'wk', '08:00', '09:00')]);
        const [silom, pale] = [...document.querySelectorAll<HTMLElement>('h3[id^="trip-group-"] span[aria-hidden]')];
        expect(silom.style.backgroundColor).toBe('rgb(191, 6, 3)');
        expect(pale.style.backgroundColor).toBe('rgb(255, 225, 0)');
        // The pale #ffe100 gets the same bar as the dark red
        expect(pale.className).toBe(silom.className);
        expect(silom.className).not.toContain('outline');
    });

    it('shows times past midnight with the day they fall on; the saved time stays 25:10', () => {
        show([trip('night', 'R2', 'wk', '24:40', '25:10')]);
        // Seen with an en dash, a space on each side
        const times = screen.getByText(/^00:40 \(\+1 day\)/);
        expect(seenText(times)).toBe('00:40 (+1 day) – 01:10 (+1 day)');
        expect(heardText(times)).toBe('00:40 (+1 day) to 01:10 (+1 day)');
        expect(store.getState().tripState.data[0].stopTimes[2].arrivalTime.value).toEqual({ hour: 25, minute: 10, second: 0 });
    });

    it('names a missing route or calendar in the danger colour', () => {
        show([
            trip('lost-route', 'R99', 'wk', '08:00', '09:00'),
            trip('lost-service', 'R2', 'gone', '08:00', '09:00'),
            trip('no-route', null, null, '08:00', '09:00'),
        ]);
        const heading = screen.getByRole('heading', { name: 'route R99 not found' });
        expect(heading.className).toContain('text-danger-ink');
        expect(screen.getByRole('heading', { name: 'no route' }).className).toContain('text-danger-ink');
        expect(screen.getByText('service gone not found').className).toContain('text-danger-ink');
        expect(screen.getByText('no service').className).toContain('text-danger-ink');
        // Missing routes come after the routes, "no route" last
        expect(groups().map(g => g.heading)).toEqual(['Silom', 'route R99 not found', 'no route']);
    });

    it('uses the shared row states; a click opens the trip, a second click closes it', async () => {
        const user = show([trip('a', 'R2', 'wk', '08:00', '09:00'), trip('b', 'R2', 'wk', '10:00', '11:00')]);
        const row = () => screen.getAllByRole('button', { name: /^08:00/ })[0];
        expect(row().className).toContain('border-glass-divider');
        expect(row().getAttribute('aria-pressed')).toBe('false');
        await user.click(row());
        expect(store.getState().appState.isTripDetailOpen).toBe(true);
        expect(row().getAttribute('aria-pressed')).toBe('true');
        // The selected row: tint and edge bar; its missing-data text would be under 4.5:1 in red
        expect(row().className).toContain('bg-primary-soft');
        await user.click(row());
        expect(store.getState().appState.isTripDetailOpen).toBe(false);
    });

    it('cuts a long name with "…" and offers it in full in a tooltip', async () => {
        const long = 'A very long trip name that does not fit the left panel at all';
        const user = show([trip('T1', 'R2', 'wk', '08:00', '09:00', long)]);
        const name = screen.getByText(long, { selector: 'span.truncate' });
        expect(name.className).toContain('truncate');
        const button = screen.getByRole('button', { name: /^08:00/ });
        // Not cut short: no tooltip on hover
        await user.hover(button);
        expect(document.getElementById('trip-row-0-full')).toBeNull();
        await user.unhover(button);
        // Cut short (measured on hover or focus): shown outside the list (the scroll area
        // would cut it off), described by the row, gone when the pointer leaves
        Object.defineProperty(name, 'scrollWidth', { value: 400 });
        Object.defineProperty(name, 'clientWidth', { value: 200 });
        await user.hover(button);
        const tooltip = document.getElementById('trip-row-0-full')!;
        expect(tooltip.textContent).toBe(long);
        expect(tooltip.parentElement).toBe(document.body);
        expect(button.getAttribute('aria-describedby')).toBe('trip-row-0-full');
        await user.unhover(button);
        expect(document.getElementById('trip-row-0-full')).toBeNull();
        // Keyboard focus shows it too; Escape closes it
        await user.tab();
        while (document.activeElement !== button) await user.tab();
        expect(document.getElementById('trip-row-0-full')).not.toBeNull();
        await user.keyboard('{Escape}');
        expect(document.getElementById('trip-row-0-full')).toBeNull();
    });

    it('empty: explains trips, and says what to add first', () => {
        show([], [], []);
        expect(screen.getByText('no trips yet')).toBeTruthy();
        expect(screen.getByText('A trip is one vehicle run along a route at a set time.')).toBeTruthy();
        expect(screen.getByText('To add one, first add a route (routes tab) and a service (calendar tab).')).toBeTruthy();
        cleanup();
        show([], [route('R1', 'One')], []);
        expect(screen.getByText('To add one, first add a service (calendar tab).')).toBeTruthy();
        cleanup();
        show([]);
        expect(screen.queryByText(/first add/)).toBeNull();
    });

    it('renders 1,000 trips', () => {
        const routes = Array.from({ length: 10 }, (_, i) => route(`R${i}`, `Line ${i}`));
        const trips = Array.from({ length: 1000 }, (_, i) =>
            trip(`T${i}`, `R${i % 10}`, 'wk', `${String(5 + (i % 18)).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}`, '23:30'));
        const start = performance.now();
        show(trips, routes);
        expect(list().getAllByRole('region')).toHaveLength(10);
        expect(list().getAllByRole('listitem')).toHaveLength(1000);
        // Generous for a slow CI machine; it is about a tenth of this here
        expect(performance.now() - start).toBeLessThan(3000);
    });
});
