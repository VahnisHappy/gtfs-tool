/**
 * Regression: opening a new stop or a new route crashed the editor
 * ("Cannot read properties of undefined (reading 'value')"): a new item's
 * selection holds only what's known so far (a new stop: its free id; a new
 * route: its index; a new calendar or trip: nothing), and the panels read
 * `selected?.name.value`. Each panel is rendered, new and editing, with the
 * real store. renderToString runs every component's render (where the crash
 * was), not effects.
 */

import { describe, expect, it, beforeEach, vi } from 'vitest';

// The store reads the saved map view from localStorage when it's created: an in-memory one
vi.hoisted(() => {
    const items = new Map<string, string>();
    globalThis.localStorage = {
        getItem: (key: string) => items.get(key) ?? null,
        setItem: (key: string, value: string) => { items.set(key, String(value)); },
        removeItem: (key: string) => { items.delete(key); },
        clear: () => items.clear(),
        key: (i: number) => [...items.keys()][i] ?? null,
        get length() { return items.size; },
    };
});
import { renderToString } from 'react-dom/server';
import { Provider } from 'react-redux';
import { FormProvider, useForm } from 'react-hook-form';
import type { ReactElement } from 'react';
import store from '../../store';
import {
    closeCalendarDetail, closeRouteDetail, closeStopDetail, closeTripDetail,
    openCalendarDetail, openRouteDetail, openStopDetail, openTripDetail,
} from '../../store/slices/appSlice';
import { StopActions, RouteActions } from '../../store/actions';
import calendarSlice from '../../store/slices/calendarSlice';
import tripSlice from '../../store/slices/tripSlice';
import StopContentDetail from '../organisms/StopContentDetail';
import RouteContentDetail from '../organisms/RouteContentDetail';
import CalendarContentDetail from '../organisms/CalendarContentDetail';
import TripContentDetail from '../organisms/TripContentDetail';
import SelectInput from '../atoms/SelectInput';
import FormSelectInput from '../molecules/FormSelectInput';
import { routeTypeOptions } from '../../data';
import type { Calendar, Route, Stop, Trip } from '../../types';

const stop: Stop = { id: { value: 'siam' }, name: { value: 'Siam' }, lat: 13.7455, lng: 100.5341 };
const route: Route = {
    id: { value: 'R1' }, name: { value: 'Sukhumvit' }, routeType: 3, stopIds: ['siam'], path: [], color: '#bf0603', edit: false,
};
const calendar: Calendar = {
    id: { value: 'weekday' }, startDate: { value: '2026-01-01' }, endDate: { value: '2026-12-31' },
    days: [false, true, true, true, true, true, false], exception: 0,
};
const trip: Trip = { id: { value: 'T1' }, routeId: 'R1', serviceId: 'weekday', stopTimes: [] };

const render = (panel: ReactElement) => renderToString(<Provider store={store}>{panel}</Provider>);

beforeEach(() => {
    store.dispatch(closeStopDetail());
    store.dispatch(closeRouteDetail());
    store.dispatch(closeCalendarDetail());
    store.dispatch(closeTripDetail());
    store.dispatch(StopActions.setStops([stop]));
    store.dispatch(RouteActions.setRoutes([route]));
    store.dispatch(calendarSlice.actions.setCalendar([calendar]));
    store.dispatch(tripSlice.actions.setTrips([trip]));
});

describe('detail panels open without crashing', () => {
    it('new stop (only its free id, no name or position yet)', () => {
        store.dispatch(openStopDetail({ mode: 'new', id: { value: 'stop_002' }, lat: null, lng: null }));
        // (its id field is filled by an effect, which renderToString doesn't run)
        expect(render(<StopContentDetail />)).toContain('new stop');
    });

    it('editing a stop', () => {
        store.dispatch(openStopDetail({ mode: 'edit', ...stop, stopIndex: 0 }));
        expect(render(<StopContentDetail />)).toContain('Siam');
    });

    it('new route (only its index)', () => {
        store.dispatch(RouteActions.createRoute('#bf0603'));
        store.dispatch(openRouteDetail({ mode: 'new', routeIndex: 1 }));
        const html = render(<RouteContentDetail />);
        expect(html).toContain('new route');
        // The route type defaults to bus, matched on its stored value (3)
        expect(html).toContain('bus');
    });

    it('editing a route', () => {
        store.dispatch(RouteActions.startEditingRoute(0));
        store.dispatch(openRouteDetail({ mode: 'edit', ...route, routeIndex: 0 }));
        expect(() => render(<RouteContentDetail />)).not.toThrow();
    });

    it('new calendar (nothing known yet)', () => {
        store.dispatch(openCalendarDetail({ mode: 'new' }));
        expect(render(<CalendarContentDetail />)).toContain('new calendar');
    });

    it('editing a calendar', () => {
        store.dispatch(openCalendarDetail({ mode: 'edit', ...calendar, calendarIndex: 0 }));
        expect(() => render(<CalendarContentDetail />)).not.toThrow();
    });

    it('new trip (nothing known yet)', () => {
        store.dispatch(openTripDetail({ mode: 'new' }));
        const html = render(<TripContentDetail />);
        expect(html).toContain('new trip');
        expect(html).toContain('select route');
    });

    it('editing a trip', () => {
        store.dispatch(openTripDetail({ mode: 'edit', ...trip, tripIndex: 0 }));
        expect(() => render(<TripContentDetail />)).not.toThrow();
    });
});

describe('selects show the option for the stored value, never matched on the label', () => {
    const shown = (value: string | number | null) =>
        renderToString(<SelectInput label="route type" value={value as never} onChange={() => {}} options={routeTypeOptions} placeholder="select type" />);

    it('the stored route_type picks its (lowercase) label, as a number or a string', () => {
        expect(shown(3)).toContain('bus');
        expect(shown('3')).toContain('bus');
    });

    it('an empty or unknown value shows the placeholder instead of crashing', () => {
        expect(shown(null)).toContain('select type');
        expect(shown('')).toContain('select type');
        expect(shown(99)).toContain('select type');
    });

    it('a form select (the trip\'s route and calendar) shows the stored id', () => {
        function TripSelects() {
            const methods = useForm({ defaultValues: { routeId: 'R1', serviceId: 'weekday' } });
            return (
                <FormProvider {...methods}>
                    <FormSelectInput name="routeId" label="route id" options={[{ value: 'R1', label: 'R1' }, { value: 'R2', label: 'R2' }]} placeholder="select route" />
                    <FormSelectInput name="serviceId" label="service id" options={[{ value: 'weekday', label: 'weekday' }]} placeholder="select" />
                </FormProvider>
            );
        }
        const html = renderToString(<TripSelects />);
        expect(html).toContain('R1');
        expect(html).not.toContain('select route');
        expect(html).toContain('weekday');
    });
});

describe('a failing part of the editor shows a small notice, not a crash', () => {
    it('the boundary renders "… failed to load" with a reload button and logs the error', async () => {
        const { default: SectionErrorBoundary } = await import('../organisms/SectionErrorBoundary');
        const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
        const Broken = () => { throw new Error('boom'); };
        // Server rendering doesn't run error boundaries: check the fallback the boundary renders after an error
        const boundary = new SectionErrorBoundary({ what: 'the map', placement: 'fill', children: <Broken /> });
        boundary.state = { ...boundary.state, ...SectionErrorBoundary.getDerivedStateFromError() };
        // (React's server output separates text pieces with <!-- --> markers)
        const html = renderToString(boundary.render() as ReactElement).replaceAll('<!-- -->', '');
        expect(html).toContain('the map failed to load');
        expect(html).toContain('reload');
        boundary.componentDidCatch(new Error('boom'), { componentStack: '' });
        expect(logged).toHaveBeenCalled();
        logged.mockRestore();
    });

    it('another tab or another open item tries the part again', async () => {
        const { default: SectionErrorBoundary } = await import('../organisms/SectionErrorBoundary');
        const failed = { failed: true, resetKey: 'stops' };
        expect(SectionErrorBoundary.getDerivedStateFromProps({ what: 'x', placement: 'inline', resetKey: 'routes', children: null }, failed))
            .toEqual({ failed: false, resetKey: 'routes' });
        expect(SectionErrorBoundary.getDerivedStateFromProps({ what: 'x', placement: 'inline', resetKey: 'stops', children: null }, failed))
            .toBeNull();
    });
});
