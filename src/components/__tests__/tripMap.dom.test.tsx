// @vitest-environment jsdom
/**
 * The map while a trip's panel is open: the other routes, stops and stop names fade to
 * about 25 %; this trip's route and stops stay at full strength, on top; faded stops can
 * still be clicked; everything comes back when the panel closes. The map fits the trip's
 * route when the panel opens and when another route is chosen, never while times are
 * typed. A stop row hovered or focused highlights its stop.
 * The real Map component on a stand-in for Mapbox (test/fakeMapbox) that records its
 * markers, layers and camera calls.
 */

import '../../test/dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import store from '../../store';
import { RouteActions, StopActions } from '../../store/actions';
import { closeStopDetail, closeTripDetail, openTripDetail } from '../../store/slices/appSlice';
import calendarSlice from '../../store/slices/calendarSlice';
import Map from '../Map';
import TripContentDetail from '../organisms/TripContentDetail';
import UnsavedChangesProvider from '../organisms/UnsavedChangesProvider';
import { stopHighlight, routeFocus } from '../../services/stopHighlight';
import type { Route, Stop, Time, Trip } from '../../types';
import { fake } from '../../test/fakeMapbox';
import { ROUTE_LAYERS } from '../../services/routeLines';

vi.mock('react-map-gl/mapbox', () => import('../../test/fakeMapbox'));

const stop = (id: string, lat: number, lng: number): Stop => ({ id: { value: id }, name: { value: `Stop ${id}` }, lat, lng });
const stops = [stop('a', 13.70, 100.50), stop('b', 13.72, 100.52), stop('z', 13.80, 100.60)];
const route = (id: string, stopIds: string[], color: string): Route => ({
    id: { value: id }, name: { value: id }, routeType: 3, stopIds, color, edit: false,
    path: stopIds.map(s => stops.find(x => x.id.value === s)!).map(({ lat, lng }) => ({ lat, lng })),
});
const routes = [route('R1', ['a', 'b'], '#bf0603'), route('R2', ['z', 'b'], '#0e907f')];
const time = (hour: number, minute: number): { value: Time } => ({ value: { hour, minute, second: 0 } });
const trip: Trip = {
    id: { value: 'T1' }, routeId: 'R1', serviceId: 'wk',
    stopTimes: [
        { stopId: 'a', arrivalTime: time(8, 0), departureTime: time(8, 0) },
        { stopId: 'b', arrivalTime: time(8, 10), departureTime: time(8, 10) },
    ],
};

const opacity = (layerId: string) => fake.layers.get(layerId)?.paint?.['line-opacity'];
const focusFilter = () => fake.layers.get(ROUTE_LAYERS.focusLine)?.filter;
const hitArea = (s: Stop) => screen.getByTestId(`marker ${s.lat},${s.lng}`).firstElementChild as HTMLElement;
const faded = (s: Stop) => hitArea(s).dataset.faded === 'true';
const raised = (s: Stop) => fake.markers.get(`${s.lat},${s.lng}`)?.className === 'z-1';
const [a, b, z] = stops;

function openTrip() {
    const user = userEvent.setup();
    render(<Provider store={store}><UnsavedChangesProvider><Map /><TripContentDetail /></UnsavedChangesProvider></Provider>);
    // The store is shared between tests: a fit left from an earlier one runs as the map mounts
    fake.fitBounds.mockClear();
    act(() => { store.dispatch(openTripDetail({ mode: 'edit', ...trip, tripIndex: 0 })); });
    return user;
}

beforeEach(() => {
    store.dispatch(closeTripDetail());
    store.dispatch(closeStopDetail());
    store.dispatch(StopActions.setStops(stops));
    store.dispatch(RouteActions.setRoutes(routes));
    store.dispatch(calendarSlice.actions.setCalendar([{
        id: { value: 'wk' }, startDate: { value: '2026-01-01' }, endDate: { value: '2026-12-31' }, days: [false, true, true, true, true, true, false], exception: 0,
    }]));
    fake.fitBounds.mockClear();
    fake.markers.clear();
});
afterEach(cleanup);

describe('the map while a trip is open', () => {
    it('fades the other routes and stops, keeps this trip\'s on top, and restores them on close', () => {
        render(<Provider store={store}><UnsavedChangesProvider><Map /><TripContentDetail /></UnsavedChangesProvider></Provider>);
        // Nothing faded without a trip; nothing drawn on top
        expect([opacity(ROUTE_LAYERS.line), opacity(ROUTE_LAYERS.casing)]).toEqual([1, 1]);
        expect(focusFilter()).toEqual(['==', ['get', 'key'], '']);
        expect(stops.map(faded)).toEqual([false, false, false]);

        act(() => { store.dispatch(openTripDetail({ mode: 'edit', ...trip, tripIndex: 0 })); });
        // The other routes and their casings at a quarter; this one drawn again on top at full strength
        const quarter = ['case', ['==', ['get', 'key'], 'R1'], 0, 0.25];
        expect([opacity(ROUTE_LAYERS.line), opacity(ROUTE_LAYERS.casing)]).toEqual([quarter, quarter]);
        expect(focusFilter()).toEqual(['==', ['get', 'key'], 'R1']);
        expect(opacity(ROUTE_LAYERS.focusLine)).toBeUndefined();
        // Its stops above the others, the rest faded
        expect(stops.map(faded)).toEqual([false, false, true]);
        expect([a, b].map(raised)).toEqual([true, true]);
        expect(hitArea(z).className).toContain('opacity-25');
        // The other stops' names fade too
        expect(fake.layers.get('map-labels')?.paint?.['text-opacity']).toEqual(['case', ['coalesce', ['get', 'faded'], false], 0.25, 1]);
        expect(routeFocus.get()).toEqual({ routeId: 'R1', stopIds: new Set(['a', 'b']), fadeStops: true, owner: 'trip' });

        act(() => { store.dispatch(closeTripDetail()); });
        expect([opacity(ROUTE_LAYERS.line), opacity(ROUTE_LAYERS.casing)]).toEqual([1, 1]);
        expect(focusFilter()).toEqual(['==', ['get', 'key'], '']);
        expect(stops.map(faded)).toEqual([false, false, false]);
        expect(routeFocus.get()).toBeNull();
    });

    it('a faded stop can still be clicked', () => {
        openTrip();
        expect(faded(z)).toBe(true);
        fireEvent.click(hitArea(z));
        expect(store.getState().appState.isStopDetailOpen).toBe(true);
        expect(store.getState().appState.selectedStop?.id?.value).toBe('z');
    });

    it('fits the map to the route on opening and on another route, never while times are typed', async () => {
        const user = openTrip();
        expect(fake.fitBounds).toHaveBeenCalledTimes(1);
        // R1's shape: a to b, clear of both side panels (fitBounds padding)
        const [bounds, options] = fake.fitBounds.mock.calls[0] as [number[], { padding: { left: number, right: number } }];
        expect(bounds).toEqual([100.50, 13.70, 100.52, 13.72]);
        expect(options.padding.left).toBeGreaterThan(320);
        expect(options.padding.right).toBeGreaterThan(338);

        const arrive = screen.getByLabelText('arrive at Stop b') as HTMLInputElement;
        await user.clear(arrive);
        await user.type(arrive, '08:12:00');
        await user.tab();
        expect(arrive.value).toBe('08:12:00');
        expect(fake.fitBounds).toHaveBeenCalledTimes(1);

        // The route picker (first; the link under the stop summary has the same name)
        await user.click(screen.getAllByRole('button', { name: 'R1' })[0]);
        await user.click(screen.getByText('R2', { selector: 'li' }));
        expect(fake.fitBounds).toHaveBeenCalledTimes(2);
        expect(fake.fitBounds.mock.calls[1][0]).toEqual([100.52, 13.72, 100.60, 13.80]);
        // The other route is now the faded one
        expect(opacity(ROUTE_LAYERS.line)).toEqual(['case', ['==', ['get', 'key'], 'R2'], 0, 0.25]);
        expect(stops.map(faded)).toEqual([true, false, false]);
    });

    it('a stop row hovered or focused highlights its stop on the map', async () => {
        const user = openTrip();
        const row = within(screen.getByRole('list', { name: 'stops in order' })).getAllByRole('listitem')[1];
        await user.hover(row);
        expect(stopHighlight.get()).toBe('b');
        await user.unhover(row);
        expect(stopHighlight.get()).toBeNull();
        act(() => { (within(row).getByLabelText('depart at Stop b') as HTMLInputElement).focus(); });
        expect(stopHighlight.get()).toBe('b');
        act(() => { store.dispatch(closeTripDetail()); });
        cleanup();
        expect(stopHighlight.get()).toBeNull();
    });
});
