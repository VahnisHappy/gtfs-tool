// @vitest-environment jsdom
/**
 * Failed loads and deletes are shown: each list says why its items couldn't be
 * loaded and offers "retry"; the dashboard says why a project wasn't deleted.
 */

import '../../test/dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import store from '../../store';
import { AgencyActions, StopActions } from '../../store/actions';
import { gtfsApi } from '../../services/gtfsApi';
import { useLoadStops } from '../../hooks/useLoadStops';
import { useLoadRoutes } from '../../hooks/useLoadRoutes';
import { useLoadCalendars } from '../../hooks/useLoadCalendars';
import { useLoadTrips } from '../../hooks/useLoadTrips';
import StopContent from '../templates/StopContent';
import RouteContent from '../templates/RouteContent';
import CalendarContent from '../templates/CalendarContent';
import TripContent from '../templates/TripContent';
import EmptyProjectStart from '../organisms/EmptyProjectStart';
import Dashboard from '../pages/Dashboard';

const DATA: Record<string, unknown> = {
    stops: { type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [24.9, 60.1] }, properties: { id: 'S1', name: 'Harbour' } }] },
    routes: [{ route_id: 'R1', route_short_name: '12', route_type: 3 }],
    calendars: [{ service_id: 'weekday', monday: 1, tuesday: 1, wednesday: 1, thursday: 1, friday: 1, saturday: 0, sunday: 0, start_date: '20260101', end_date: '20261231' }],
    'calendar-dates': [],
    trips: [{ trip_id: 'T1', route_id: 'R1', service_id: 'weekday', stop_times: [] }],
    agencies: [{ agency_id: 'p1', agency_name: 'City bus', agency_url: 'https://example.com', agency_timezone: 'UTC' }],
};
/** Endpoints that fail now: an HTTP status, or 'offline' */
let failing: Record<string, number | 'offline'> = {};
let project = 0;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
async function server(request: string | URL | Request) {
    const path = new URL(request instanceof Request ? request.url : request).pathname;
    const endpoint = path.split('/')[1];
    const failure = failing[endpoint];
    if (failure === 'offline') throw new TypeError('Failed to fetch');
    if (failure) return json({ message: 'database is down' }, failure);
    // The projects page's route maps
    if (path === '/agencies/previews') return json([{ agency_id: 'p1', route_count: 1, stop_count: 1, trip_count: 0, routes: [] }]);
    return json(DATA[endpoint]);
}

/** RTK Query builds a Request with jsdom's AbortSignal, which Node's Request refuses */
const NodeRequest = Request;
class SignallessRequest extends NodeRequest {
    constructor(url: string | URL | Request, init?: RequestInit) { super(url, { ...init, signal: undefined }); }
}

function Editor() {
    useLoadStops();
    useLoadRoutes();
    useLoadCalendars();
    useLoadTrips();
    return <><StopContent /><RouteContent /><CalendarContent /><TripContent /><EmptyProjectStart /></>;
}
const openProject = (id: string) => act(() => { store.dispatch(AgencyActions.setActiveAgency(id)); });
const alerts = () => screen.queryAllByRole('alert').map(a => a.querySelector('p')?.textContent ?? a.textContent);

beforeEach(() => {
    failing = {};
    vi.stubGlobal('fetch', vi.fn(server));
    vi.stubGlobal('Request', SignallessRequest);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    store.dispatch(gtfsApi.util.resetApiState());
    openProject(`project-${++project}`);
});
afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

describe('lists that failed to load', () => {
    it('each says why instead of "none yet", and retry loads it', async () => {
        failing = { stops: 500, routes: 'offline', 'calendar-dates': 500, trips: 500 };
        const user = userEvent.setup();
        render(<Provider store={store}><Editor /></Provider>);
        const network = 'network error — check the connection and that the server is running';
        await waitFor(() => expect(alerts()).toEqual([
            'Couldn\'t load the stops: database is down',
            `Couldn't load the routes: ${network}`,
            'Couldn\'t load the calendars: database is down',
            'Couldn\'t load the trips: database is down',
        ]));
        expect(screen.queryByText(/no stops created yet|no route created yet|no calendars yet|no trips available/)).toBeNull();
        expect(screen.queryByText('This project has no stops yet')).toBeNull();

        failing = {};
        for (const heading of ['1 stop', '1 route', '1 calendar', '1 trip']) {
            await user.click(screen.getAllByRole('button', { name: 'retry' })[0]);
            await screen.findByRole('heading', { name: heading });
        }
        expect(alerts()).toEqual([]);
    });

    it('a retry that fails again keeps the message', async () => {
        failing = { stops: 500, trips: 'offline' };
        const user = userEvent.setup();
        render(<Provider store={store}><Editor /></Provider>);
        await waitFor(() => expect(alerts()).toHaveLength(2));
        failing = { stops: 'offline', trips: 500 };
        for (const button of screen.getAllByRole('button', { name: 'retry' })) await user.click(button);
        await waitFor(() => expect(alerts()).toEqual([
            expect.stringContaining('Couldn\'t load the stops: network error'),
            'Couldn\'t load the trips: database is down',
        ]));
        expect(screen.getAllByRole('button', { name: 'retry' })).toHaveLength(2);
    });

    it('the previous project\'s items don\'t stay when the next one fails to load', async () => {
        render(<Provider store={store}><Editor /></Provider>);
        await screen.findByRole('heading', { name: '1 trip' });
        await screen.findByRole('heading', { name: '1 stop' });
        failing = { stops: 500, routes: 500, calendars: 500, trips: 500 };
        openProject(`project-${++project}`);
        await waitFor(() => expect(alerts()).toHaveLength(4));
        const { stopState, routeState, calendarState, tripState } = store.getState();
        for (const { data } of [stopState, routeState, calendarState, tripState]) expect(data).toEqual([]);
    });

    it('an empty project still says so, and shows the start screen', async () => {
        const stops = DATA.stops;
        DATA.stops = { type: 'FeatureCollection', features: [] };
        render(<Provider store={store}><Editor /></Provider>);
        await screen.findByText('This project has no stops yet');
        screen.getByText('no stops created yet.');
        DATA.stops = stops;
        store.dispatch(StopActions.setStops([]));
    });
});

describe('deleting a project', () => {
    it('a failure is shown and the project stays; a successful retry clears it', async () => {
        const user = userEvent.setup();
        render(<Provider store={store}><MemoryRouter><Dashboard /></MemoryRouter></Provider>);
        const tile = () => screen.queryByRole('button', { name: /^City bus/ });
        await waitFor(() => expect(tile()).not.toBeNull());
        /** "…", then "delete", then the dialog's "delete" */
        const remove = async () => {
            await user.click(screen.getByRole('button', { name: 'project actions, City bus' }));
            await user.click(screen.getByRole('menuitem', { name: 'delete' }));
            await user.click(within(screen.getByRole('dialog', { name: 'delete project City bus?' })).getByRole('button', { name: 'delete' }));
        };
        failing = { agencies: 500 };
        await remove();
        expect((await screen.findByRole('alert')).textContent).toBe('Couldn\'t delete "City bus": database is down. The project is still here.');
        expect(tile()).not.toBeNull();

        failing = {};
        await remove();
        await waitFor(() => expect(tile()).toBeNull());
        expect(screen.queryByRole('alert')).toBeNull();
    });
});
