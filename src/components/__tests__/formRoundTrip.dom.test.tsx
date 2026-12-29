// @vitest-environment jsdom
/**
 * Each form, every field: filled in, saved, reopened from what the server
 * stores, shown again, and saved again unchanged. A field the form doesn't
 * show is kept; one cleared on purpose is sent as null. The server here keeps
 * rows as the backend does (a field left out is kept, null clears it); the
 * backend's own round trip, through to the export, is test/forms.e2e-spec.ts.
 */

import '../../test/dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import store from '../../store';
import { RouteActions, StopActions } from '../../store/actions';
import {
    closeCalendarDetail, closeRouteDetail, closeStopDetail, closeTripDetail, openCalendarDetail, openStopDetail, openTripDetail,
} from '../../store/slices/appSlice';
import calendarSlice from '../../store/slices/calendarSlice';
import tripSlice from '../../store/slices/tripSlice';
import StopContentDetail from '../organisms/StopContentDetail';
import RouteContentDetail from '../organisms/RouteContentDetail';
import TripContentDetail from '../organisms/TripContentDetail';
import CalendarContentDetail from '../organisms/CalendarContentDetail';
import UnsavedChangesProvider from '../organisms/UnsavedChangesProvider';
import { EditorNavigationContext } from '../../hooks/editorNavigation';
import { useOpenRoute } from '../../hooks/useRoutePanel';
import { stopsFromGeoJson } from '../../hooks/useLoadStops';
import { fetchCalendars } from '../../hooks/useLoadCalendars';
import { backendRouteToRoute, type BackendRoute } from '../../services/routeMapper';
import { backendTripToTrip, type BackendTrip } from '../../services/tripMapper';
import { ApiError, calendarDatesApi, calendarsApi, routesApi, stopsApi } from '../../services/api';
import type { Stop } from '../../types';

type Row = Record<string, unknown>;
type User = ReturnType<typeof userEvent.setup>;

const addTrip = vi.hoisted(() => vi.fn<(body: Row) => { unwrap: () => Promise<unknown> }>(() => ({ unwrap: () => Promise.resolve({}) })));
const updateTrip = vi.hoisted(() => vi.fn<(body: Row) => { unwrap: () => Promise<unknown> }>(() => ({ unwrap: () => Promise.resolve({}) })));
vi.mock('../../services/gtfsApi', async importOriginal => ({
    ...await importOriginal<typeof import('../../services/gtfsApi')>(),
    useAddTripMutation: () => [addTrip],
    useUpdateTripMutation: () => [updateTrip],
}));

/** What the backend does with an update: a field left out is kept, null clears it */
const merged = (row: Row, update: Row): Row => ({
    ...row,
    ...Object.fromEntries(Object.entries(JSON.parse(JSON.stringify(update)) as Row)),
});
/** The JSON a call sent (undefined fields are not sent) */
const sent = (body: unknown): Row => JSON.parse(JSON.stringify(body));

/** A select of a form, found by its label */
const selectOf = (label: string) =>
    screen.getAllByText(label, { selector: 'label' })[0].parentElement!.querySelector('button')!;
async function pick(user: User, label: string, option: string | RegExp) {
    await user.click(selectOf(label));
    const list = selectOf(label).parentElement!;
    await user.click(within(list).getByText(option, { selector: 'li' }));
}
const text = (label: string) => (screen.getByLabelText(label) as HTMLInputElement).value;
async function type(user: User, label: string, value: string) {
    await user.clear(screen.getByLabelText(label));
    await user.type(screen.getByLabelText(label), value);
}
const openOptional = (user: User) => user.click(screen.getByRole('button', { name: 'optional fields' }));
const save = (user: User) => user.click(screen.getByRole('button', { name: 'save' }));

const PARENT: Stop = { id: { value: 'P1' }, name: { value: 'Main Square station' }, lat: 60.17, lng: 24.938 };
const A: Stop = { id: { value: 'a' }, name: { value: 'Stop a' }, lat: 60.17, lng: 24.9 };
const B: Stop = { id: { value: 'b' }, name: { value: 'Stop b' }, lat: 60.17, lng: 24.96 };
const ROUTE_ROW: BackendRoute = {
    route_id: 'R1', route_short_name: '7', route_type: 3, route_color: 'FF3B30',
    route_path: [{ lat: 60.17, lng: 24.9 }, { lat: 60.17, lng: 24.96 }], route_stop_ids: ['a', 'b'],
};
const WEEKDAY = {
    id: { value: 'WK' }, startDate: { value: '2027-01-01' }, endDate: { value: '2027-12-31' },
    days: [false, true, true, true, true, true, false] as [boolean, boolean, boolean, boolean, boolean, boolean, boolean], exception: 0,
};

beforeEach(() => {
    addTrip.mockClear();
    updateTrip.mockClear();
    for (const close of [closeStopDetail, closeRouteDetail, closeTripDetail, closeCalendarDetail]) store.dispatch(close());
    store.dispatch(StopActions.setStops([PARENT, A, B]));
    store.dispatch(RouteActions.setRoutes([backendRouteToRoute(ROUTE_ROW)]));
    store.dispatch(calendarSlice.actions.setCalendar([WEEKDAY]));
    store.dispatch(tripSlice.actions.setTrips([]));
    vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
});

describe('the stop form', () => {
    const STOP_FIELDS = {
        stop_code: 'MS1', tts_stop_name: 'Main Square stop', stop_desc: 'North side', zone_id: 'Z1', stop_url: 'https://example.com/s1',
        location_type: 0, parent_station: 'P1', stop_timezone: 'Europe/Helsinki', wheelchair_boarding: 1, level_id: 'L0',
        platform_code: '3', stop_access: 1,
    };
    /** GET /stops, as the backend builds it from the stored rows */
    const listed = (rows: Row[]) => ({
        type: 'FeatureCollection' as const,
        features: rows.map(r => ({
            type: 'Feature' as const,
            geometry: { type: 'Point' as const, coordinates: [r.stop_lon as number, r.stop_lat as number] as [number, number] },
            properties: { ...r, id: r.stop_id as string, name: r.stop_name as string, code: r.stop_code as string, description: r.stop_desc as string },
        })),
    });
    const renderStop = () => render(<Provider store={store}><UnsavedChangesProvider><StopContentDetail /></UnsavedChangesProvider></Provider>);
    const reopen = (row: Row) => {
        cleanup();
        store.dispatch(closeStopDetail());
        const loaded = stopsFromGeoJson(listed([row]));
        store.dispatch(StopActions.setStops([PARENT, ...loaded]));
        store.dispatch(openStopDetail({ mode: 'edit', ...loaded[0], stopIndex: 1 }));
        renderStop();
    };

    it('every field: saved, shown again, saved again unchanged; one cleared is sent as null', async () => {
        const create = vi.spyOn(stopsApi, 'create').mockResolvedValue({} as never);
        const update = vi.spyOn(stopsApi, 'update').mockResolvedValue({} as never);
        vi.spyOn(stopsApi, 'getById').mockRejectedValue(new ApiError(404, 'Stop not found'));
        store.dispatch(openStopDetail({ mode: 'new' }));
        renderStop();
        const user = userEvent.setup();
        await type(user, 'stop id', 'S1');
        await type(user, 'stop name', 'Main Square');
        await type(user, 'stop lat', '60.1699');
        await type(user, 'stop lon', '24.9384');
        await openOptional(user);
        await type(user, 'stop code', 'MS1');
        await type(user, 'tts stop name', 'Main Square stop');
        await type(user, 'zone id', 'Z1');
        await pick(user, 'location type', 'stop');
        await type(user, 'description', 'North side');
        await type(user, 'stop url', 'https://example.com/s1');
        await pick(user, 'parent station', /^P1 /);
        await pick(user, 'stop timezone', /^Europe\/Helsinki /);
        await pick(user, 'wheelchair boarding', 'Some accessible');
        await pick(user, 'stop access', 'restricted access');
        await type(user, 'level id', 'L0');
        await type(user, 'platform code', '3');
        await save(user);
        await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
        const row = sent(create.mock.calls[0][0]);
        expect(row).toEqual({ stop_id: 'S1', stop_name: 'Main Square', stop_lat: 60.1699, stop_lon: 24.9384, ...STOP_FIELDS });

        // Reopened from the server: every field shows again
        reopen(row);
        await openOptional(user);
        for (const [label, value] of [['stop code', 'MS1'], ['tts stop name', 'Main Square stop'], ['zone id', 'Z1'], ['description', 'North side'],
            ['stop url', 'https://example.com/s1'], ['level id', 'L0'], ['platform code', '3']]) expect(text(label)).toBe(value);
        expect(selectOf('location type').textContent).toBe('stop');
        expect(selectOf('parent station').textContent).toMatch(/^P1 /);
        expect(selectOf('stop timezone').textContent).toMatch(/^Europe\/Helsinki /);
        expect(selectOf('wheelchair boarding').textContent).toBe('Some accessible');
        expect(selectOf('stop access').textContent).toBe('restricted access');

        // Saved again untouched: the same fields; a field cleared on purpose: null
        await type(user, 'stop name', 'Main Square North');
        await save(user);
        await waitFor(() => expect(update).toHaveBeenCalledTimes(1));
        expect(sent(update.mock.calls[0][1])).toEqual({ ...row, stop_name: 'Main Square North' });
        reopen(merged(row, sent(update.mock.calls[0][1])));
        await openOptional(user);
        await user.clear(screen.getByLabelText('zone id'));
        await save(user);
        await waitFor(() => expect(update).toHaveBeenCalledTimes(2));
        expect(sent(update.mock.calls[1][1])).toEqual({ ...row, stop_name: 'Main Square North', zone_id: null });
    });
});

describe('the route form', () => {
    function Opener() {
        const open = useOpenRoute();
        return <button type="button" onClick={() => open(0)}>open route</button>;
    }
    async function openRoute(row: BackendRoute) {
        cleanup();
        store.dispatch(closeRouteDetail());
        store.dispatch(RouteActions.setRoutes([backendRouteToRoute(row)]));
        render(<Provider store={store}><UnsavedChangesProvider><Opener /><RouteContentDetail /></UnsavedChangesProvider></Provider>);
        const user = userEvent.setup();
        await user.click(screen.getByRole('button', { name: 'open route' }));
        return user;
    }

    it('every field: saved, shown again, saved again unchanged; one the form has no field for is kept, one cleared is sent as null', async () => {
        const update = vi.spyOn(routesApi, 'update').mockResolvedValue({} as never);
        let user = await openRoute(ROUTE_ROW);
        await openOptional(user);
        await type(user, 'route long name', 'Harbour – Airport');
        await type(user, 'route url', 'https://example.com/r1');
        await pick(user, 'continuous pickup', 'No continuous stopping pickup');
        await pick(user, 'continuous drop off', 'No continuous stopping drop off');
        await type(user, 'network id', 'N1');
        await pick(user, 'cemv support', 'Supported');
        await type(user, 'route sort order', '4');
        await type(user, 'route desc', 'Every 10 minutes');
        await save(user);
        await waitFor(() => expect(update).toHaveBeenCalledTimes(1));
        const fields = {
            route_long_name: 'Harbour – Airport', route_url: 'https://example.com/r1', continuous_pickup: '1', continuous_drop_off: '1',
            network_id: 'N1', cemv_support: '1', route_sort_order: 4, route_desc: 'Every 10 minutes',
        };
        expect(sent(update.mock.calls[0][1])).toEqual({ ...ROUTE_ROW, ...fields });

        // Reopened from the server (an imported text colour too, which the form has no field for)
        const row = { ...merged(ROUTE_ROW as unknown as Row, sent(update.mock.calls[0][1])), route_text_color: 'FFFFFF' } as BackendRoute;
        user = await openRoute(row);
        await openOptional(user);
        for (const [label, value] of [['route long name', 'Harbour – Airport'], ['route url', 'https://example.com/r1'], ['network id', 'N1'],
            ['route sort order', '4'], ['route desc', 'Every 10 minutes']]) expect(text(label)).toBe(value);
        expect(selectOf('continuous pickup').textContent).toBe('No continuous stopping pickup');
        expect(selectOf('continuous drop off').textContent).toBe('No continuous stopping drop off');
        expect(selectOf('cemv support').textContent).toBe('Supported');

        await user.clear(screen.getByLabelText('route desc'));
        await save(user);
        await waitFor(() => expect(update).toHaveBeenCalledTimes(2));
        expect(sent(update.mock.calls[1][1])).toEqual({ ...ROUTE_ROW, ...fields, route_text_color: 'FFFFFF', route_desc: null });
    });
});

describe('the trip form', () => {
    const renderTrip = () => render(
        <Provider store={store}><UnsavedChangesProvider>
            <EditorNavigationContext.Provider value={{ switchTab: () => undefined, openPlanner: () => undefined, leaveEditor: () => undefined }}>
                <TripContentDetail />
            </EditorNavigationContext.Provider>
        </UnsavedChangesProvider></Provider>,
    );
    const timeInputs = (kind: 'arrive' | 'depart') => screen.getAllByLabelText(new RegExp(`^${kind} at `)) as HTMLInputElement[];
    const reopen = (row: BackendTrip) => {
        cleanup();
        store.dispatch(closeTripDetail());
        const trip = backendTripToTrip(row);
        store.dispatch(tripSlice.actions.setTrips([trip]));
        store.dispatch(openTripDetail({ mode: 'edit', ...trip, tripIndex: 0 }));
        renderTrip();
    };

    it('every field: saved, shown again, saved again unchanged; the direction shows with its help line; one cleared is sent as null', async () => {
        store.dispatch(openTripDetail({ mode: 'new' }));
        renderTrip();
        const user = userEvent.setup();
        await pick(user, 'route id', /^7 \(R1\)$/);
        await pick(user, 'service id', /^WK /);
        await type(user, 'trip id', 'T1');
        await type(user, 'trip name', 'Morning express');
        await user.type(timeInputs('arrive')[0], '08:00:00');
        await user.type(timeInputs('depart')[0], '08:01:00');
        await user.type(timeInputs('arrive')[1], '08:10:00');
        await user.type(timeInputs('depart')[1], '08:10:00');
        await user.click(screen.getByRole('button', { name: 'optional fields, Stop a' }));
        await type(user, 'stop headsign', 'to Airport');
        await pick(user, 'pickup type', 'regular');
        await type(user, 'shape dist (km)', '0');
        await openOptional(user);
        expect(screen.queryByLabelText('shape id')).toBeNull();
        expect(screen.getByText("Stops follow the route's order. For a return trip, make a route with the stops in the other order.")).toBeTruthy();
        await type(user, 'trip headsign', 'Airport');
        await type(user, 'block id', 'B1');
        await pick(user, 'direction', 'inbound');
        await pick(user, 'wheelchair accessible', 'Accessible');
        await pick(user, 'bikes allowed', 'Not allowed');
        await pick(user, 'cars allowed', 'Not allowed');
        await save(user);
        await waitFor(() => expect(addTrip).toHaveBeenCalledTimes(1));
        const fields = {
            trip_id: 'T1', route_id: 'R1', service_id: 'WK', trip_short_name: 'Morning express', direction_id: 1,
            trip_headsign: 'Airport', block_id: 'B1', wheelchair_accessible: 1, bikes_allowed: 2, cars_allowed: 2,
        };
        const created = sent(addTrip.mock.calls[0][0]);
        expect(created).toMatchObject(fields);
        expect((created.stop_times as Row[])[0]).toMatchObject({ stop_id: 'a', stop_headsign: 'to Airport', pickup_type: 0, shape_dist_traveled: 0 });

        // Reopened from the server: every field shows again
        reopen({ ...created, shape_id: 'shape_R1' } as unknown as BackendTrip);
        await openOptional(user);
        expect(text('trip headsign')).toBe('Airport');
        expect(text('block id')).toBe('B1');
        expect(text('trip name')).toBe('Morning express');
        expect(selectOf('direction').textContent).toBe('inbound');
        expect(selectOf('wheelchair accessible').textContent).toBe('Accessible');
        expect(selectOf('bikes allowed').textContent).toBe('Not allowed');
        expect(selectOf('cars allowed').textContent).toBe('Not allowed');

        // Saved again with another time only: every field the same; then the headsign and block cleared
        await user.clear(timeInputs('depart')[0]);
        await user.type(timeInputs('depart')[0], '08:02:00');
        await save(user);
        await waitFor(() => expect(updateTrip).toHaveBeenCalledTimes(1));
        const again = sent(updateTrip.mock.calls[0][0]);
        expect(again).toMatchObject(fields);
        expect(again).not.toHaveProperty('shape_id');
        reopen({ ...merged(created, again), shape_id: 'shape_R1' } as unknown as BackendTrip);
        await openOptional(user);
        await user.clear(screen.getByLabelText('trip headsign'));
        await user.clear(screen.getByLabelText('block id'));
        await save(user);
        await waitFor(() => expect(updateTrip).toHaveBeenCalledTimes(2));
        expect(sent(updateTrip.mock.calls[1][0])).toMatchObject({ ...fields, trip_headsign: null, block_id: null });
    });
});

describe('the calendar form', () => {
    type CalendarRow = Record<string, string | number>;
    it('days, dates and exceptions: saved, shown again, saved again unchanged', async () => {
        const calendars: CalendarRow[] = [];
        const dates: CalendarRow[] = [];
        vi.spyOn(calendarsApi, 'getById').mockRejectedValue(new ApiError(404, 'Calendar not found'));
        const create = vi.spyOn(calendarsApi, 'create').mockImplementation(async row => { calendars.push({ ...row }); return {}; });
        const update = vi.spyOn(calendarsApi, 'update').mockImplementation(async (id, row) => {
            calendars.splice(calendars.findIndex(c => c.service_id === id), 1, { ...row } as CalendarRow);
            return {};
        });
        vi.spyOn(calendarDatesApi, 'create').mockImplementation(async row => { dates.push({ ...row }); return {}; });
        vi.spyOn(calendarDatesApi, 'deleteByServiceId').mockImplementation(async id => {
            dates.splice(0, dates.length, ...dates.filter(d => d.service_id !== id));
            return {};
        });
        vi.spyOn(calendarsApi, 'getAll').mockImplementation(async () => calendars);
        vi.spyOn(calendarDatesApi, 'getAll').mockImplementation(async () => dates);

        store.dispatch(calendarSlice.actions.setCalendar([]));
        store.dispatch(openCalendarDetail({ mode: 'new' }));
        const user = userEvent.setup();
        render(<Provider store={store}><UnsavedChangesProvider><CalendarContentDetail /></UnsavedChangesProvider></Provider>);
        await type(user, 'service id', 'NIGHT');
        for (const day of ['monday', 'friday', 'saturday']) await user.click(screen.getByRole('button', { name: day }));
        const pickDay = async (field: HTMLElement, day: number) => {
            await user.click(field);
            await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: String(day) }));
        };
        await pickDay(screen.getByRole('button', { name: 'select start date' }), 10);
        await pickDay(screen.getByRole('button', { name: 'select end date' }), 20);
        await user.click(screen.getByRole('button', { name: 'add date' }));
        const group = screen.getByRole('radiogroup');
        await pickDay(group.parentElement!.querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]')!, 15);
        await user.click(within(group).getByRole('radio', { name: 'does not run' }));
        await save(user);
        await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
        await waitFor(() => expect(dates).toHaveLength(1));
        const saved = { ...calendars[0] };
        expect(saved).toMatchObject({ service_id: 'NIGHT', monday: 1, tuesday: 0, friday: 1, saturday: 1, sunday: 0 });
        expect(dates[0]).toMatchObject({ service_id: 'NIGHT', exception_type: 2 });
        const exception = { ...dates[0] };

        // Reopened from the server: the same days, dates and exception; saved again unchanged
        cleanup();
        store.dispatch(closeCalendarDetail());
        const loaded = await fetchCalendars();
        act(() => {
            store.dispatch(calendarSlice.actions.setCalendar(loaded));
            store.dispatch(openCalendarDetail({ mode: 'edit', ...loaded[0], calendarIndex: 0 }));
        });
        render(<Provider store={store}><UnsavedChangesProvider><CalendarContentDetail /></UnsavedChangesProvider></Provider>);
        for (const day of ['monday', 'friday', 'saturday']) expect(screen.getByRole('button', { name: day }).getAttribute('aria-pressed')).toBe('true');
        expect(screen.getByRole('button', { name: 'tuesday' }).getAttribute('aria-pressed')).toBe('false');
        expect((within(screen.getByRole('radiogroup')).getByRole('radio', { name: 'does not run' }) as HTMLInputElement).checked).toBe(true);
        await user.click(screen.getByRole('button', { name: 'sunday' }));
        await user.click(screen.getByRole('button', { name: 'sunday' }));
        await save(user);
        await waitFor(() => expect(update).toHaveBeenCalledTimes(1));
        await waitFor(() => expect(dates).toHaveLength(1));
        expect(calendars[0]).toEqual(saved);
        expect(dates[0]).toEqual(exception);
    });
});
