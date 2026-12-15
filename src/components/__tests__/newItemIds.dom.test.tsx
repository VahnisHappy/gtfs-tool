// @vitest-environment jsdom
/**
 * New items' ids (stop, route, calendar, trip): the id field is empty with
 * the next free id in the project's pattern as placeholder; left empty, save
 * uses it; a typed duplicate shows "… is already used" in red under the field
 * at once (aria-invalid, aria-describedby) and turns save off; a typed unique
 * id is saved as typed.
 */

import '../../test/dom';
import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import type { ReactElement } from 'react';
import store from '../../store';
import {
    closeCalendarDetail, closeRouteDetail, closeStopDetail, closeTripDetail,
    openCalendarDetail, openRouteDetail, openStopDetail, openTripDetail,
} from '../../store/slices/appSlice';
import { RouteActions, StopActions, CalendarActions } from '../../store/actions';
import tripSlice from '../../store/slices/tripSlice';
import StopContentDetail from '../organisms/StopContentDetail';
import RouteContentDetail from '../organisms/RouteContentDetail';
import CalendarContentDetail from '../organisms/CalendarContentDetail';
import TripContentDetail from '../organisms/TripContentDetail';
import UnsavedChangesProvider from '../organisms/UnsavedChangesProvider';
import { ApiError, routesApi, stopsApi } from '../../services/api';
import { suggestStopId } from '../../services/uniqueIds';
import type { Calendar, Route, Stop, Trip } from '../../types';

const pad = (n: number) => String(n).padStart(3, '0');
/** station_001 … station_037 */
const stations: Stop[] = Array.from({ length: 37 }, (_, i) => ({
    id: { value: `station_${pad(i + 1)}` }, name: { value: `station ${i + 1}` }, lat: 13.7 + i * 0.001, lng: 100.5,
}));
const routes: Route[] = Array.from({ length: 3 }, (_, i) => ({
    id: { value: `route_${pad(i + 1)}` }, name: { value: `${i + 1}` }, routeType: 3, stopIds: ['station_001', 'station_002'], path: [], color: '#000000', edit: false,
}));
const calendars: Calendar[] = ['weekday_01', 'weekday_02'].map(id => ({
    id: { value: id }, startDate: { value: '2026-01-01' }, endDate: { value: '2026-12-31' }, days: [false, true, true, true, true, true, false], exception: 0,
}));
const trips: Trip[] = ['t_0007', 't_0008'].map(id => ({ id: { value: id }, routeId: 'route_001', serviceId: 'weekday_01', stopTimes: [] }));

const notFound = () => Promise.reject(new ApiError(404, 'not found'));
const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const save = () => screen.getByRole('button', { name: 'save' }) as HTMLButtonElement;
const open = (panel: ReactElement) => {
    const user = userEvent.setup();
    render(<Provider store={store}><UnsavedChangesProvider>{panel}</UnsavedChangesProvider></Provider>);
    return user;
};

/** A typed duplicate: red text under the field, linked to it, and save off */
async function expectDuplicateBlocksSave(user: ReturnType<typeof userEvent.setup>, label: string, id: string, message: string) {
    await user.type(field(label), id);
    const error = screen.getByText(message);
    expect(error.className).toContain('text-danger-ink');
    expect(error.className).not.toMatch(/border|bg-/);
    expect(field(label).getAttribute('aria-invalid')).toBe('true');
    expect(field(label).getAttribute('aria-describedby')).toContain(error.id);
    expect(save().getAttribute('aria-disabled')).toBe('true');
    // No boxed error for it
    expect(screen.queryByRole('alert')).toBeNull();
}

beforeEach(() => {
    store.dispatch(closeStopDetail());
    store.dispatch(closeRouteDetail());
    store.dispatch(closeCalendarDetail());
    store.dispatch(closeTripDetail());
    store.dispatch(StopActions.setStops(stations));
    store.dispatch(RouteActions.setRoutes(routes));
    store.dispatch(CalendarActions.setCalendar(calendars));
    store.dispatch(tripSlice.actions.setTrips(trips));
    vi.spyOn(stopsApi, 'getById').mockImplementation(notFound);
    vi.spyOn(routesApi, 'getById').mockImplementation(notFound);
});
afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
});

describe('new stop id', () => {
    /** "new stop", placed on the map */
    const openNewStop = () => {
        store.dispatch(openStopDetail({ mode: 'new', id: { value: suggestStopId(stations.map(s => s.id.value)) }, lat: null, lng: null }));
        const user = open(<StopContentDetail />);
        act(() => { store.dispatch({ type: 'appState/updateStopCoordinates', payload: { lat: 13.8, lng: 100.6 } }); });
        return user;
    };

    it('the placeholder is station_038 (an example only): with an empty id save stays off', async () => {
        const create = vi.spyOn(stopsApi, 'create').mockResolvedValue({} as never);
        const user = openNewStop();
        expect(field('stop id').value).toBe('');
        expect(field('stop id').placeholder).toBe('station_038');
        await user.type(field('stop name'), 'Ratchathewi');
        expect(screen.getByText('incomplete: stop id')).toBeTruthy();
        expect(save().getAttribute('aria-disabled')).toBe('true');
        await user.click(save());
        expect(create).not.toHaveBeenCalled();
        expect(screen.getByText('stop id is required')).toBeTruthy();
    });

    it('a typed duplicate turns save off with the message under the field', async () => {
        const user = openNewStop();
        await expectDuplicateBlocksSave(user, 'stop id', 'station_012', 'stop id "station_012" is already used');
    });

    it('a typed unique id is saved as typed', async () => {
        const create = vi.spyOn(stopsApi, 'create').mockResolvedValue({} as never);
        const user = openNewStop();
        await user.type(field('stop id'), 'rtw');
        await user.type(field('stop name'), 'Ratchathewi');
        await user.click(save());
        expect(create).toHaveBeenCalledWith(expect.objectContaining({ stop_id: 'rtw' }));
    });
});

describe('new route id', () => {
    const openNewRoute = () => {
        store.dispatch(RouteActions.createRoute('#bf0603'));
        store.dispatch(RouteActions.addStopToRoute('station_001'));
        store.dispatch(RouteActions.addStopToRoute('station_002'));
        store.dispatch(openRouteDetail({ mode: 'new', routeIndex: 3 }));
        return open(<RouteContentDetail />);
    };

    it('the placeholder is route_004 (an example only): with an empty id save stays off', async () => {
        const create = vi.spyOn(routesApi, 'create').mockResolvedValue({} as never);
        const user = openNewRoute();
        expect(field('route id').value).toBe('');
        expect(field('route id').placeholder).toBe('route_004');
        await user.type(field('route name'), '4');
        expect(screen.getByText('incomplete: route id')).toBeTruthy();
        expect(save().getAttribute('aria-disabled')).toBe('true');
        await user.click(save());
        expect(create).not.toHaveBeenCalled();

        // Typed (here the suggestion itself): saved as typed
        await user.type(field('route id'), 'route_004');
        await user.click(save());
        expect(create).toHaveBeenCalledWith(expect.objectContaining({ route_id: 'route_004' }));
        expect(store.getState().routeState.data.map(r => r.id.value)).toEqual(['route_001', 'route_002', 'route_003', 'route_004']);
    });

    it('a typed duplicate turns save off with the message under the field', async () => {
        const user = openNewRoute();
        await expectDuplicateBlocksSave(user, 'route id', 'route_002', 'route id "route_002" is already used');
    });

    it('a typed unique id is saved as typed', async () => {
        const create = vi.spyOn(routesApi, 'create').mockResolvedValue({} as never);
        const user = openNewRoute();
        await user.type(field('route id'), 'express');
        await user.type(field('route name'), 'X');
        await user.click(save());
        expect(create).toHaveBeenCalledWith(expect.objectContaining({ route_id: 'express' }));
    });
});

describe('new calendar and trip ids', () => {
    it('calendar: placeholder weekday_03 (the pattern\'s padding), a typed duplicate turns save off', async () => {
        store.dispatch(openCalendarDetail({ mode: 'new' }));
        const user = open(<CalendarContentDetail />);
        expect(field('service id').value).toBe('');
        expect(field('service id').placeholder).toBe('weekday_03');
        await expectDuplicateBlocksSave(user, 'service id', 'weekday_01', 'service id "weekday_01" is already used');
    });

    it('trip: placeholder t_0009, a typed duplicate turns save off', async () => {
        store.dispatch(openTripDetail({ mode: 'new' }));
        const user = open(<TripContentDetail />);
        expect(field('trip id').value).toBe('');
        expect(field('trip id').placeholder).toBe('t_0009');
        await expectDuplicateBlocksSave(user, 'trip id', 't_0007', 'trip id "t_0007" is already used');
    });
});

describe('field errors', () => {
    it('a required field shows "… is required" under it once left empty, before any save', async () => {
        store.dispatch(openStopDetail({ mode: 'edit', ...stations[0], stopIndex: 0 }));
        const user = open(<StopContentDetail />);
        await user.clear(field('stop name'));
        await user.tab();
        expect(screen.getByText('stop name is required')).toBeTruthy();
        expect(field('stop name').getAttribute('aria-invalid')).toBe('true');
    });

    it('a read-only id: solid border, muted fill and text, and the helper text', () => {
        store.dispatch(openStopDetail({ mode: 'edit', ...stations[0], stopIndex: 0 }));
        open(<StopContentDetail />);
        const id = field('stop id');
        expect(id.readOnly).toBe(true);
        expect(id.className).not.toContain('border-dashed');
        expect(id.className).toContain('bg-field-readonly');
        expect(id.className).toContain('text-ink-muted');
        expect(screen.getByText("ID can't be changed after creation")).toBeTruthy();
    });
});
