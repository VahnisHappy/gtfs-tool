// @vitest-environment jsdom
/**
 * Trips after their route's stops change in the app. Before saving the route,
 * a note counts the trips that keep their old stops; after saving, the routes
 * list (and the planner, for a replaced route) offers "update N trips" for the
 * trips that had exactly the old stops, with a confirm that says what changes,
 * all or none. A short run or a loop is never changed by it: it stays marked
 * ("The route's stops changed" in the trip list) and its trip panel offers
 * "use the route's stops" (in the form only) or "keep these stops".
 */

import '../../test/dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import store from '../../store';
import { AppActions, RouteActions, StopActions } from '../../store/actions';
import {
    closePlanner, closeRouteDetail, closeTripDetail, offerTripsUpdate, openPlanner, openTripDetail, setPlannedStations, setStationPlanRoutePath,
} from '../../store/slices/appSlice';
import calendarSlice from '../../store/slices/calendarSlice';
import tripSlice from '../../store/slices/tripSlice';
import RouteContent from '../templates/RouteContent';
import RouteContentDetail from '../organisms/RouteContentDetail';
import TripContentDetail from '../organisms/TripContentDetail';
import TripCard from '../molecules/TripCard';
import PolygonResultsPanel from '../organisms/planner/PolygonResultsPanel';
import UnsavedChangesProvider from '../organisms/UnsavedChangesProvider';
import { EditorNavigationContext } from '../../hooks/editorNavigation';
import { routesApi, stopsApi } from '../../services/api';
import type { Route, Stop, Time, Trip } from '../../types';

const updateTrips = vi.hoisted(() => vi.fn<(body: unknown) => { unwrap: () => Promise<unknown> }>(() => ({ unwrap: () => Promise.resolve([]) })));
const keepTripStops = vi.hoisted(() => vi.fn<(id: string) => { unwrap: () => Promise<unknown> }>(() => ({ unwrap: () => Promise.resolve() })));
const updateTrip = vi.hoisted(() => vi.fn<(body: unknown) => { unwrap: () => Promise<unknown> }>(() => ({ unwrap: () => Promise.resolve({}) })));
vi.mock('../../services/gtfsApi', async importOriginal => ({
    ...await importOriginal<typeof import('../../services/gtfsApi')>(),
    useUpdateTripsMutation: () => [updateTrips, { isLoading: false }],
    useKeepTripStopsMutation: () => [keepTripStops, { isLoading: false }],
    useUpdateTripMutation: () => [updateTrip],
}));

const stop = (id: string, lng: number): Stop => ({ id: { value: id }, name: { value: `Stop ${id}` }, lat: 60.17, lng });
const stops = [stop('a', 24.90), stop('b', 24.92), stop('c', 24.94), stop('d', 24.96)];
const ROUTE: Route = {
    id: { value: 'R1' }, name: { value: 'Sukhumvit' }, routeType: 3, stopIds: ['a', 'b', 'c'], color: '#FF3B30', edit: false,
    path: [{ lat: 60.17, lng: 24.90 }, { lat: 60.17, lng: 24.96 }],
};
const at = (hour: number, minute: number): { value: Time } => ({ value: { hour, minute, second: 0 } });
const trip = (id: string, stopIds: string[], extra: Partial<Trip> = {}): Trip => ({
    id: { value: id }, routeId: 'R1', serviceId: 'wk',
    stopTimes: stopIds.map((stopId, i) => ({ stopId, arrivalTime: at(8, i * 10), departureTime: at(8, i * 10) })),
    ...extra,
});
const TRIPS = [
    trip('FULL', ['a', 'b', 'c']),
    trip('SHORT', ['a', 'b']),
    trip('SHORT_C', ['b', 'c']),
    trip('LOOP', ['a', 'b', 'c', 'a']),
];

const note = (text: string | RegExp) => screen.getByText(text);
const sentTrips = () => (updateTrips.mock.calls[0][0] as { trips: { trip_id: string, stop_times: { stop_id: string, arrival_time: string }[] }[] }).trips;

function showRoutes() {
    const user = userEvent.setup();
    render(
        <Provider store={store}><UnsavedChangesProvider>
            <RouteContent />
            <RouteContentDetail />
        </UnsavedChangesProvider></Provider>,
    );
    return user;
}

beforeEach(() => {
    updateTrips.mockClear();
    keepTripStops.mockClear();
    updateTrip.mockClear();
    store.dispatch(closeRouteDetail());
    store.dispatch(closeTripDetail());
    store.dispatch(offerTripsUpdate(null));
    store.dispatch(AppActions.setMode('view'));
    store.dispatch(StopActions.setStops(stops));
    store.dispatch(RouteActions.setRoutes([ROUTE]));
    store.dispatch(tripSlice.actions.setTrips(TRIPS));
    store.dispatch(calendarSlice.actions.setCalendar([{
        id: { value: 'wk' }, startDate: { value: '2027-01-01' }, endDate: { value: '2027-12-31' }, days: [false, true, true, true, true, true, false], exception: 0,
    }]));
});
afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
});

/** Open R1, drop stop c, and save */
async function dropStopC(user: ReturnType<typeof showRoutes>) {
    await user.click(screen.getByRole('button', { name: /^Sukhumvit/ }));
    await user.click(screen.getByRole('button', { name: 'remove c from route' }));
}

describe('saving a route with other stops', () => {
    it('says before saving how many trips keep their old stops; then offers to update only those on exactly the old list', async () => {
        const update = vi.spyOn(routesApi, 'update').mockResolvedValue({} as never);
        const user = showRoutes();
        await dropStopC(user);
        // FULL (the old list), SHORT_C and LOOP (they visit c); SHORT keeps all its stops
        expect(note('3 trips use this route. They keep their old stops until you update them.')).toBeTruthy();
        await user.click(screen.getByRole('button', { name: 'save' }));
        expect(update).toHaveBeenCalledTimes(1);

        expect(note('Route Sukhumvit was saved. 1 trip still has its old stops.')).toBeTruthy();
        expect(note('2 more trips have their own stops. They are marked in the trip list, to check one by one.')).toBeTruthy();
        await user.click(screen.getByRole('button', { name: 'update 1 trip' }));
        const dialog = screen.getByRole('dialog');
        expect(within(dialog).getByText(/Its stops become the 2 stops of route Sukhumvit\. Times at the first and last stop, and at stops that stay, are kept\./)).toBeTruthy();
        expect(within(dialog).getByText('FULL')).toBeTruthy();
        await user.click(within(dialog).getByRole('button', { name: 'update 1 trip' }));

        // Only FULL: the short runs and the loop are never changed by it
        expect(updateTrips).toHaveBeenCalledTimes(1);
        expect(sentTrips().map(t => t.trip_id)).toEqual(['FULL']);
        expect(sentTrips()[0].stop_times.map(st => [st.stop_id, st.arrival_time])).toEqual([['a', '08:00:00'], ['b', '08:20:00']]);
        expect(await screen.findByText('1 trip of route Sukhumvit updated to its new stops.')).toBeTruthy();
    });

    it('a new name only (the same stops): no note and nothing to update', async () => {
        vi.spyOn(routesApi, 'update').mockResolvedValue({} as never);
        const user = showRoutes();
        await user.click(screen.getByRole('button', { name: /^Sukhumvit/ }));
        expect(screen.queryByText(/use this route/)).toBeNull();
        await user.type(screen.getByLabelText('route name'), ' line');
        await user.click(screen.getByRole('button', { name: 'save' }));
        expect(store.getState().appState.tripsUpdateOffer).toBeNull();
        expect(screen.queryByText(/was saved/)).toBeNull();
    });

    it('a trip that cannot take the new stops: none is sent, and the note says which and why', async () => {
        store.dispatch(tripSlice.actions.setTrips([{ ...trip('FULL', ['a', 'b', 'c']), stopTimes: trip('FULL', ['a', 'b', 'c']).stopTimes.map((st, i) => i === 0 ? { ...st, arrivalTime: { value: null }, departureTime: { value: null } } : st) }]));
        store.dispatch(offerTripsUpdate({ routeId: 'R1', tripIds: ['FULL'], ownStops: 0 }));
        const user = showRoutes();
        await user.click(screen.getByRole('button', { name: 'update 1 trip' }));
        await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'update 1 trip' }));
        expect(updateTrips).not.toHaveBeenCalled();
        expect(screen.getByRole('alert').textContent).toBe("Couldn't update the trips. Trip FULL can't take the route's stops: it has no time at its first or last stop. No trip was changed.");
    });

    it('the server refuses one: it says which, and none was changed', async () => {
        updateTrips.mockImplementationOnce(() => ({
            unwrap: () => Promise.reject({ status: 400, data: { message: 'Trip "FULL" couldn\'t be updated: Stop "b" is not in this project. No trip was changed.' } }),
        }));
        store.dispatch(offerTripsUpdate({ routeId: 'R1', tripIds: ['FULL'], ownStops: 2 }));
        const user = showRoutes();
        await user.click(screen.getByRole('button', { name: 'update 1 trip' }));
        await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'update 1 trip' }));
        expect((await screen.findByRole('alert')).textContent).toBe(
            'Couldn\'t update the trips. Trip "FULL" couldn\'t be updated: Stop "b" is not in this project. No trip was changed.',
        );
        expect(note('Route Sukhumvit was saved. 1 trip still has its old stops.')).toBeTruthy();
    });

    it('dismiss: the offer goes', async () => {
        store.dispatch(offerTripsUpdate({ routeId: 'R1', tripIds: ['FULL'], ownStops: 0 }));
        const user = showRoutes();
        await user.click(screen.getByRole('button', { name: 'dismiss' }));
        expect(store.getState().appState.tripsUpdateOffer).toBeNull();
    });
});

describe('a marked trip', () => {
    it('the trips list says so, as plain text', () => {
        render(<TripCard trip={trip('SHORT_C', ['b', 'c'], { routeStopsChanged: true })} index={0} days="mon–fri" isSelected={false} onSelect={() => undefined} />);
        const mark = screen.getByText("The route's stops changed");
        expect(mark.tagName).toBe('SPAN');
        expect(mark.querySelector('svg')).toBeNull();
        cleanup();
        render(<TripCard trip={trip('SHORT', ['a', 'b'])} index={0} days="mon–fri" isSelected={false} onSelect={() => undefined} />);
        expect(screen.queryByText("The route's stops changed")).toBeNull();
    });

    function openTrip(open: Trip) {
        store.dispatch(RouteActions.setRoutes([{ ...ROUTE, stopIds: ['a', 'b', 'd'] }]));
        store.dispatch(tripSlice.actions.setTrips([open]));
        store.dispatch(openTripDetail({ mode: 'edit', ...open, tripIndex: 0 }));
        const user = userEvent.setup();
        render(
            <Provider store={store}><UnsavedChangesProvider>
                <EditorNavigationContext.Provider value={{ switchTab: () => undefined, openPlanner: () => undefined, leaveEditor: () => undefined }}>
                    <TripContentDetail />
                </EditorNavigationContext.Provider>
            </UnsavedChangesProvider></Provider>,
        );
        return user;
    }
    const formStops = () => within(screen.getByRole('list', { name: 'stops in order' })).getAllByRole('listitem').map(li => li.textContent ?? '');

    it("the trip panel: \"use the route's stops\" puts them in the form only; save sends them", async () => {
        const user = openTrip(trip('LOOP', ['a', 'b', 'c', 'a'], { routeStopsChanged: true }));
        expect(note("The route's stops changed.")).toBeTruthy();
        await user.click(screen.getByRole('button', { name: "use the route's stops" }));
        expect(note(/^These are the route's stops now\. .* Check them, then save\.$/)).toBeTruthy();
        expect(formStops().map(text => text.match(/Stop [a-z]/)?.[0])).toEqual(['Stop a', 'Stop b', 'Stop d']);
        expect(updateTrip).not.toHaveBeenCalled();
        await user.click(screen.getByRole('button', { name: 'save' }));
        const sent = updateTrip.mock.calls[0][0] as { stop_times: { stop_id: string, arrival_time: string }[] };
        // The first and last times, and b's own
        expect(sent.stop_times.map(st => [st.stop_id, st.arrival_time])).toEqual([['a', '08:00:00'], ['b', '08:10:00'], ['d', '08:30:00']]);
    });

    it('the trip panel: "keep these stops" unmarks it right away and changes nothing else', async () => {
        const user = openTrip(trip('SHORT_C', ['b', 'c'], { routeStopsChanged: true }));
        await user.click(screen.getByRole('button', { name: 'keep these stops' }));
        expect(keepTripStops).toHaveBeenCalledWith('SHORT_C');
        expect(screen.queryByText("The route's stops changed.")).toBeNull();
        expect(updateTrip).not.toHaveBeenCalled();
    });

    it("a trip in the other direction: the note says the route's stops would follow the route's order", async () => {
        openTrip(trip('BACK', ['c', 'b', 'a'], { routeStopsChanged: true, directionId: 1 }));
        expect(note("This trip runs in the other direction. The route's stops would follow the route's order, not this trip's.")).toBeTruthy();
        expect(screen.getByRole('button', { name: "use the route's stops" })).toBeTruthy();
        cleanup();
        openTrip(trip('OUT', ['a', 'b', 'c'], { routeStopsChanged: true, directionId: 0 }));
        expect(screen.queryByText(/runs in the other direction/)).toBeNull();
    });

    it('an unmarked trip has no note', () => {
        openTrip(trip('SHORT', ['a', 'b']));
        expect(screen.queryByText("The route's stops changed.")).toBeNull();
    });
});

describe('the planner replacing a route', () => {
    afterEach(() => { store.dispatch(closePlanner()); });

    it('says before saving how many trips keep their old stops, and offers the update after', async () => {
        vi.spyOn(console, 'log').mockImplementation(() => {});
        vi.spyOn(stopsApi, 'create').mockResolvedValue({} as never);
        const update = vi.spyOn(routesApi, 'update').mockResolvedValue({} as never);
        const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
        store.dispatch(openPlanner());
        store.dispatch(setStationPlanRoutePath([{ lat: 60.17, lng: 24.90 }, { lat: 60.17, lng: 24.96 }]));
        store.dispatch(setPlannedStations([
            { position: { lat: 60.17, lng: 24.90 }, index: 0, nearbyPOIs: [] },
            { position: { lat: 60.17, lng: 24.96 }, index: 1, nearbyPOIs: [] },
        ]));
        const user = userEvent.setup();
        render(<Provider store={store}><PolygonResultsPanel /></Provider>);
        const id = screen.getByLabelText('route ID');
        await user.clear(id);
        await user.type(id, 'R1');
        // New stops replace every old one: all four trips visit one of them
        expect(screen.getByText(/saving will replace it\. 4 trips use this route\. They keep their old stops until you update them\./)).toBeTruthy();
        await user.click(screen.getByRole('button', { name: 'save stops & route' }));
        expect(confirm.mock.calls[0][0]).toContain('4 trips use this route. They keep their old stops until you update them.');
        expect(update).toHaveBeenCalledTimes(1);
        expect(await screen.findByText(/^Route .* was saved\. 1 trip still has its old stops\.$/)).toBeTruthy();
        expect(screen.getByText('3 more trips have their own stops. They are marked in the trip list, to check one by one.')).toBeTruthy();
        expect(screen.getByRole('button', { name: 'update 1 trip' })).toBeTruthy();
    });

    it("an imported route: trips in both directions keep their old stops; the update leaves out the return trips, and its direction lists go", async () => {
        vi.spyOn(console, 'log').mockImplementation(() => {});
        vi.spyOn(stopsApi, 'create').mockResolvedValue({} as never);
        const update = vi.spyOn(routesApi, 'update').mockResolvedValue({} as never);
        vi.spyOn(window, 'confirm').mockReturnValue(true);
        const line = ROUTE.path;
        const variant = (directionId: number, stopIds: string[]) => ({ directionId, shapeId: `S${directionId}`, tripId: 'x', tripCount: 1, headsign: null, path: line, stopIds });
        store.dispatch(RouteActions.setRoutes([{ ...ROUTE, variants: [variant(0, ['a', 'b', 'c']), variant(1, ['c', 'b', 'a'])] }]));
        store.dispatch(tripSlice.actions.setTrips([
            trip('OUT', ['a', 'b', 'c'], { directionId: 0 }),
            trip('BACK', ['c', 'b', 'a'], { directionId: 1 }),
            trip('BACK2', ['c', 'b', 'a'], { directionId: 1 }),
        ]));
        store.dispatch(openPlanner());
        store.dispatch(setStationPlanRoutePath([{ lat: 60.17, lng: 24.90 }, { lat: 60.17, lng: 24.96 }]));
        store.dispatch(setPlannedStations([
            { position: { lat: 60.17, lng: 24.90 }, index: 0, nearbyPOIs: [] },
            { position: { lat: 60.17, lng: 24.96 }, index: 1, nearbyPOIs: [] },
        ]));
        const user = userEvent.setup();
        render(<Provider store={store}><PolygonResultsPanel /></Provider>);
        const id = screen.getByLabelText('route ID');
        await user.clear(id);
        await user.type(id, 'R1');
        expect(screen.getByText(/saving will replace it\. 3 trips use this route\./)).toBeTruthy();
        await user.click(screen.getByRole('button', { name: 'save stops & route' }));
        expect(update.mock.calls[0][1]).toMatchObject({ drop_direction_stops: true });
        expect(await screen.findByText(/^Route .* was saved\. 1 trip still has its old stops\.$/)).toBeTruthy();
        expect(screen.getByText('2 trips run in the other direction. Check them one by one.')).toBeTruthy();
        expect(screen.queryByText(/have their own stops/)).toBeNull();
        expect(store.getState().appState.tripsUpdateOffer?.tripIds).toEqual(['OUT']);
        // The lines stay for the trips still on them; the stop lists go
        const saved = store.getState().routeState.data.find(r => r.id.value === 'R1');
        expect(saved?.variants?.map(v => [v.directionId, v.shapeId, v.stopIds])).toEqual([[0, 'S0', []], [1, 'S1', []]]);
    });
});
