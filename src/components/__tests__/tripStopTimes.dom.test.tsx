// @vitest-environment jsdom
/**
 * The trip panel's stop sequence: every stop's times are inputs in its row,
 * times that go backwards are reported under the row and block save, auto
 * calculate fills the rows along the route's shape, and times past 24:00:00
 * are saved as typed (the backend writes them to stop_times.txt as they are).
 */

import { heardText, seenText } from '../../test/dom';
import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import store from '../../store';
import { closeRouteDetail, closeTripDetail, openTripDetail } from '../../store/slices/appSlice';
import { RouteActions, StopActions } from '../../store/actions';
import calendarSlice from '../../store/slices/calendarSlice';
import tripSlice from '../../store/slices/tripSlice';
import TripContentDetail from '../organisms/TripContentDetail';
import UnsavedChangesProvider from '../organisms/UnsavedChangesProvider';
import { EditorNavigationContext } from '../../hooks/editorNavigation';
import { timeToSeconds } from '../../services/gtfsTime';
import type { Route, Stop, Time, Trip } from '../../types';

const updateTrip = vi.hoisted(() => vi.fn((_: unknown) => ({ unwrap: () => Promise.resolve({}) })));
vi.mock('../../services/gtfsApi', async importOriginal => ({
    ...await importOriginal<typeof import('../../services/gtfsApi')>(),
    useUpdateTripMutation: () => [updateTrip],
}));

const stop = (id: string, lat: number, lng: number): Stop => ({ id: { value: id }, name: { value: `Stop ${id}` }, lat, lng });
const stops = [stop('a', 0, 0), stop('b', 0.001, 0), stop('c', 0.002, 0)];
const path = [[0, 0], [0, 0.005], [0.001, 0.005], [0.001, 0], [0.002, 0]].map(([lat, lng]) => ({ lat, lng }));
const route: Route = { id: { value: 'route_003' }, name: { value: '3' }, routeType: 3, stopIds: ['a', 'b', 'c'], path, color: '#bf0603', edit: false };
const route2: Route = { ...route, id: { value: 'route_004' }, stopIds: ['c', 'b'] };
const time = (hour: number, minute: number, second = 0): { value: Time } => ({ value: { hour, minute, second } });
const trip: Trip = {
    id: { value: 'T1' }, routeId: 'route_003', serviceId: 'weekday',
    stopTimes: [
        { stopId: 'a', arrivalTime: time(8, 0), departureTime: time(8, 0, 30), pickupType: '1' },
        { stopId: 'b', arrivalTime: time(8, 5), departureTime: time(8, 5, 30) },
        { stopId: 'c', arrivalTime: time(8, 14, 42), departureTime: time(8, 14, 42) },
    ],
};

const switchTab = vi.fn((_: string, then?: () => void) => then?.());
function openTrip(open: Trip = trip) {
    store.dispatch(openTripDetail({ mode: 'edit', ...open, tripIndex: 0 }));
    const user = userEvent.setup();
    render(
        <Provider store={store}><UnsavedChangesProvider>
            <EditorNavigationContext.Provider value={{ switchTab, openPlanner: () => undefined, leaveEditor: () => undefined }}>
                <TripContentDetail />
            </EditorNavigationContext.Provider>
        </UnsavedChangesProvider></Provider>,
    );
    return user;
}
type User = ReturnType<typeof openTrip>;
/** The time fields, named "arrive at Stop a" / "depart at Stop a" */
const inputs = (kind: 'arrival' | 'departure') => screen.getAllByLabelText(new RegExp(`^${kind === 'arrival' ? 'arrive' : 'depart'} at `)) as HTMLInputElement[];
const values = (kind: 'arrival' | 'departure') => inputs(kind).map(i => i.value);
const rows = () => within(screen.getByRole('list', { name: 'stops in order' })).getAllByRole('listitem');
const rowErrors = () => rows().map(row => row.querySelector('[data-field-error]')?.textContent ?? null);
const save = () => screen.getByRole('button', { name: 'save' });
const saveOff = () => save().getAttribute('aria-disabled') === 'true';
async function retype(user: User, input: HTMLInputElement, value: string) {
    await user.clear(input);
    if (value) await user.type(input, value);
}

beforeEach(() => {
    updateTrip.mockClear();
    switchTab.mockClear();
    store.dispatch(closeTripDetail());
    store.dispatch(closeRouteDetail());
    store.dispatch(StopActions.setStops(stops));
    store.dispatch(RouteActions.setRoutes([route, route2]));
    store.dispatch(calendarSlice.actions.setCalendar([{
        id: { value: 'weekday' }, startDate: { value: '2026-01-01' }, endDate: { value: '2026-12-31' }, days: [false, true, true, true, true, true, false], exception: 0,
    }]));
    store.dispatch(tripSlice.actions.setTrips([trip]));
});
afterEach(cleanup);

describe('saved values', () => {
    it('stay the same: the pickers save ids, a time past midnight stays 25:10 (shown as 01:10 (+1 day) only in the list)', async () => {
        const night: Trip = {
            ...trip,
            stopTimes: [
                { stopId: 'a', arrivalTime: time(24, 40), departureTime: time(24, 40) },
                { stopId: 'b', arrivalTime: time(24, 55), departureTime: time(24, 55) },
                { stopId: 'c', arrivalTime: time(25, 10), departureTime: time(25, 10) },
            ],
        };
        store.dispatch(tripSlice.actions.setTrips([night]));
        const user = openTrip(night);
        // The pickers show names and days; the form holds the ids
        expect(screen.getByRole('button', { name: '3 (route_003)' })).toBeTruthy();
        expect(screen.getByRole('button', { name: 'weekday (mon–fri)' })).toBeTruthy();
        expect(values('arrival')).toEqual(['24:40:00', '24:55:00', '25:10:00']);
        await user.type(screen.getByLabelText('trip name'), 'Night');
        await user.click(save());
        await waitFor(() => expect(updateTrip).toHaveBeenCalledTimes(1));
        const sent = updateTrip.mock.calls[0][0] as { trip_id: string, route_id: string, service_id: string, stop_times: Record<string, unknown>[] };
        expect([sent.trip_id, sent.route_id, sent.service_id]).toEqual(['T1', 'route_003', 'weekday']);
        expect(sent.stop_times.map(st => [st.stop_id, st.arrival_time, st.departure_time])).toEqual([
            ['a', '24:40:00', '24:40:00'], ['b', '24:55:00', '24:55:00'], ['c', '25:10:00', '25:10:00'],
        ]);
        // The store keeps the ids and 25:10 too (the list shows it as 01:10 (+1 day))
        const saved = store.getState().tripState.data[0];
        expect([saved.routeId, saved.serviceId]).toEqual(['route_003', 'weekday']);
        expect(saved.stopTimes[2].arrivalTime.value).toEqual({ hour: 25, minute: 10, second: 0 });
    });
});

/** The trip panel's time summary, as seen and as heard */
const summaryTimes = () => {
    const line = screen.getByText(/^08:00:30/);
    return { seen: seenText(line), heard: heardText(line) };
};

describe('rows', () => {
    it("show every stop's times at once, with the summary above and the optional fields closed", () => {
        openTrip();
        expect(rows().map(r => r.getAttribute('aria-label'))).toEqual(['1 of 3: Stop a, a', '2 of 3: Stop b, b', '3 of 3: Stop c, c']);
        expect(values('arrival')).toEqual(['08:00:00', '08:05:00', '08:14:42']);
        expect(values('departure')).toEqual(['08:00:30', '08:05:30', '08:14:42']);
        // Times on one line ("–" seen, "to" heard), then duration and stops with a comma
        expect(summaryTimes()).toEqual({ seen: '08:00:30 – 08:14:42', heard: '08:00:30 to 08:14:42' });
        expect(screen.getByText(/^08:00:30/).nextElementSibling?.textContent).toBe('14 min 12 s, 3 stops');
        expect(screen.queryByText('pickup type')).toBeNull();
        // The panel body is the only scroll area
        expect(screen.getByRole('list', { name: 'stops in order' }).closest('[class*="max-h"]')?.tagName).toBe('ASIDE');
    });

    it('an en dash between arrive and depart: muted, the same width as before, hidden from screen readers', () => {
        openTrip();
        for (const row of rows()) {
            const dash = inputs('arrival').find(input => row.contains(input))!.closest('div')!.parentElement!
                .querySelector(':scope span[aria-hidden="true"].w-3');
            expect(dash?.textContent).toBe('–');
            expect(dash?.className).toContain('text-ink-muted');
            expect(dash?.className).toContain('shrink-0');
        }
        expect(document.body.textContent).not.toContain('→');
    });

    it('an end time not typed yet: "no time yet"', async () => {
        const user = openTrip();
        await user.clear(inputs('arrival')[2]);
        await user.clear(inputs('departure')[2]);
        expect(summaryTimes()).toEqual({ seen: '08:00:30 – no time yet', heard: '08:00:30 to no time yet' });
    });

    it('the summary follows the typing', async () => {
        const user = openTrip();
        await retype(user, inputs('arrival')[2], '09:00:30');
        expect(summaryTimes().seen).toBe('08:00:30 – 09:00:30');
        expect(screen.getByText(/^08:00:30/).nextElementSibling?.textContent).toBe('1 h, 3 stops');
    });

    it('optional fields belong to their own stop and are saved', async () => {
        const user = openTrip();
        await user.click(screen.getByRole('button', { name: 'optional fields, Stop b' }));
        await user.type(screen.getByLabelText('stop headsign'), 'Harbour');
        await user.click(save());
        await waitFor(() => expect(updateTrip).toHaveBeenCalledTimes(1));
        const { stop_times } = updateTrip.mock.calls[0][0] as { stop_times: Record<string, unknown>[] };
        // Stop a keeps the pickup type it was loaded with
        expect(stop_times.map(st => [st.pickup_type, st.stop_headsign])).toEqual([[1, undefined], [undefined, 'Harbour'], [undefined, undefined]]);
    });

    it('a link opens the route the stops come from', async () => {
        const user = openTrip();
        await user.click(within(screen.getByText(/^stops from/)).getByRole('button', { name: 'route_003' }));
        expect(switchTab).toHaveBeenCalledWith('routes', expect.any(Function));
        expect(store.getState().appState.isRouteDetailOpen).toBe(true);
        expect(store.getState().appState.selectedRoute?.id?.value).toBe('route_003');
    });

    it("choosing another route shows its stops; the trip's own route brings its times back", async () => {
        const user = openTrip();
        // The select shows the route's name and id ("3 (route_003)"); the link under the summary its id
        const pick = async (from: string, to: string) => {
            await user.click(screen.getByRole('button', { name: `3 (${from})` }));
            await user.click(screen.getByText(`3 (${to})`, { selector: 'li' }));
        };
        await pick('route_003', 'route_004');
        expect(rows().map(r => r.getAttribute('aria-label'))).toEqual(['1 of 2: Stop c, c', '2 of 2: Stop b, b']);
        expect(values('arrival')).toEqual(['', '']);
        await pick('route_004', 'route_003');
        expect(values('arrival')).toEqual(['08:00:00', '08:05:00', '08:14:42']);
    });
});

describe('times that go backwards', () => {
    it('show an error under the row once left, and block save', async () => {
        const user = openTrip();
        await retype(user, inputs('arrival')[1], '07:59:00');
        expect(rowErrors()).toEqual([null, null, null]);
        expect(saveOff()).toBe(true);
        await user.tab();
        expect(rowErrors()).toEqual([null, "arrival can't be before the previous stop's departure", null]);
        await user.click(save());
        expect(updateTrip).not.toHaveBeenCalled();

        await retype(user, inputs('arrival')[1], '08:04:00');
        expect(rowErrors()).toEqual([null, null, null]);
        expect(saveOff()).toBe(false);
    });

    it('a departure before its arrival too, after a save attempt', async () => {
        const user = openTrip();
        await retype(user, inputs('departure')[1], '08:04:59');
        await user.click(save());
        expect(rowErrors()).toEqual([null, "departure can't be before arrival", null]);
        expect(updateTrip).not.toHaveBeenCalled();
    });
});

describe('fill in times', () => {
    const open = (user: User) => user.click(screen.getByRole('button', { name: 'fill in times' }));
    const calculate = (user: User) => user.click(within(screen.getByRole('dialog', { name: 'fill in times' })).getByRole('button', { name: 'fill in times' }));

    it('asks before overwriting, then fills the rows with times in order, by the distance along the shape', async () => {
        const user = openTrip();
        await open(user);
        // 20 km/h unless changed
        expect((screen.getByLabelText('average speed (km/h)') as HTMLInputElement).value).toBe('20');
        await retype(user, screen.getByLabelText('arrival at first stop') as HTMLInputElement, '23:59:00');
        await calculate(user);
        const question = screen.getByRole('dialog', { name: 'overwrite existing times?' });
        expect(values('arrival')[0]).toBe('08:00:00');
        await user.click(within(question).getByRole('button', { name: 'overwrite' }));

        const all = inputs('arrival').flatMap((input, i) => [input, inputs('departure')[i]]).map(i => timeToSeconds(i.value)!);
        expect(all).toEqual([...all].sort((x, y) => x - y));
        expect(values('arrival')[0]).toBe('23:59:00');
        expect(values('arrival')[2]).toMatch(/^24:0/);
        // a → b: about 1.2 km by road at 20 km/h (about 3.5 min), not the 111 m (20 s) in a straight line
        expect(all[2] - all[1]).toBeGreaterThan(200);
        expect(saveOff()).toBe(false);
        expect(screen.queryByLabelText('arrival at first stop')).toBeNull();
    });

    it('says how many stops get times; the note about replacing them only when there are some', async () => {
        const note = /This replaces the times shown now/;
        const user = openTrip();
        await open(user);
        const dialog = screen.getByRole('dialog', { name: 'fill in times' });
        expect(within(dialog).getByText('Estimates times for all 3 stops from the distance between them.')).toBeTruthy();
        expect(within(dialog).getByText(note)).toBeTruthy();
        expect(document.activeElement).toBe(screen.getByLabelText('arrival at first stop'));
        await user.click(within(dialog).getByRole('button', { name: 'cancel' }));
        for (const input of [...inputs('arrival'), ...inputs('departure')]) await user.clear(input);
        await open(user);
        expect(screen.queryByText(note)).toBeNull();
    });

    it('cancelling the question keeps the times', async () => {
        const user = openTrip();
        await open(user);
        await calculate(user);
        await user.click(within(screen.getByRole('dialog', { name: 'overwrite existing times?' })).getByRole('button', { name: 'cancel' }));
        expect(values('arrival')).toEqual(['08:00:00', '08:05:00', '08:14:42']);
    });

    it('without existing times it does not ask; a route without a shape says so', async () => {
        const user = openTrip();
        for (const input of [...inputs('arrival'), ...inputs('departure')]) await user.clear(input);
        store.dispatch(RouteActions.setRoutes([{ ...route, path: [] }]));
        await open(user);
        await calculate(user);
        expect(await screen.findByText(/route_003 has no shape/)).toBeTruthy();
        expect(values('arrival')).toEqual(['', '', '']);
    });
});

it('times past 24:00:00 are saved as typed', async () => {
    const user = openTrip();
    await retype(user, inputs('arrival')[2], '25:10:07');
    await retype(user, inputs('departure')[2], '25:11:08');
    await user.click(save());
    await waitFor(() => expect(store.getState().appState.isTripDetailOpen).toBe(false));
    const { stop_times } = updateTrip.mock.calls[0][0] as { stop_times: Record<string, unknown>[] };
    expect(stop_times.map(st => [st.stop_sequence, st.arrival_time, st.departure_time])).toEqual([
        [1, '08:00:00', '08:00:30'], [2, '08:05:00', '08:05:30'], [3, '25:10:07', '25:11:08'],
    ]);
    expect(store.getState().tripState.data[0].stopTimes[2].departureTime.value).toEqual({ hour: 25, minute: 11, second: 8 });
});

describe('a save the server refuses', () => {
    it("says what the server named (a stop deleted in another tab); the panel keeps the trip", async () => {
        updateTrip.mockImplementationOnce(() => ({
            unwrap: () => Promise.reject({ status: 400, data: { statusCode: 400, message: 'Stop "b" is not in this project.' } }),
        }));
        const user = openTrip();
        await retype(user, inputs('departure')[2], '08:20:00');
        await user.click(save());
        expect(await screen.findByText('Couldn\'t save the trip. Stop "b" is not in this project. Your changes are still here.')).toBeTruthy();
        expect(store.getState().appState.isTripDetailOpen).toBe(true);
        expect(values('departure')[2]).toBe('08:20:00');
    });

    it('other failures can be retried', async () => {
        updateTrip.mockImplementationOnce(() => ({
            unwrap: () => Promise.reject({ status: 'FETCH_ERROR', error: 'TypeError: Failed to fetch' }),
        }));
        const user = openTrip();
        await retype(user, inputs('departure')[2], '08:20:00');
        await user.click(save());
        expect(await screen.findByText(/^Couldn't save the trip: .*try saving again\.$/)).toBeTruthy();
    });
});

describe('GTFS field names', () => {
    it('the pickers are "route id" and "service id", still showing the route name and the running days', () => {
        openTrip();
        expect(screen.getByText('route id', { selector: 'label' })).toBeTruthy();
        expect(screen.getByText('service id', { selector: 'label' })).toBeTruthy();
        expect(screen.getByRole('button', { name: '3 (route_003)' })).toBeTruthy();
        expect(screen.getByRole('button', { name: 'weekday (mon–fri)' })).toBeTruthy();
    });

    it('arrive / depart show the stop_times field on hover and keyboard focus', async () => {
        const user = openTrip();
        for (const [name, text] of [['arrive', 'GTFS: stop_times.arrival_time'], ['depart', 'GTFS: stop_times.departure_time']] as const) {
            const heading = screen.getByText(name, { selector: 'span[tabindex="0"]' });
            const tip = document.getElementById(heading.getAttribute('aria-describedby')!)!;
            expect([tip.getAttribute('role'), tip.textContent]).toEqual(['tooltip', text]);
            expect(tip.className).toContain('group-has-[:focus-visible]/tip:visible');
        }
        // Reached with Tab, like any control
        screen.getByText('arrive', { selector: 'span[tabindex="0"]' }).focus();
        await user.tab();
        expect(document.activeElement?.textContent).toBe('depart');
    });
});
