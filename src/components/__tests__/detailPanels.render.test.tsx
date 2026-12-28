// @vitest-environment jsdom
/**
 * Regression: opening a new stop or a new route crashed the editor
 * ("Cannot read properties of undefined (reading 'value')"): a new item's
 * selection holds only what's known so far (a new stop: its free id; a new
 * route: its index; a new calendar or trip: nothing). Each detail panel is
 * rendered in the DOM, effects included, with the real store and the
 * unsaved-changes provider: opened new and for editing, its form values and
 * selected options checked, the delete dialog opened and cancelled, and the
 * panel closed.
 */

import '../../test/dom';
import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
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
import UnsavedChangesProvider from '../organisms/UnsavedChangesProvider';
import SelectInput from '../atoms/SelectInput';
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
const trip: Trip = { id: { value: 'T1' }, routeId: 'R1', serviceId: 'weekday', stopTimes: [], shortName: 'Express' };

const app = () => store.getState().appState;
const open = (panel: ReactElement) => {
    const user = userEvent.setup();
    render(<Provider store={store}><UnsavedChangesProvider>{panel}</UnsavedChangesProvider></Provider>);
    return user;
};
const title = () => document.querySelector('aside h3')?.textContent;
const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;

/** Open the delete dialog with the panel's delete button, then cancel it: the panel stays open */
async function deleteThenCancel(user: ReturnType<typeof userEvent.setup>, deleteLabel: string, dialogTitle: RegExp) {
    await user.click(screen.getByRole('button', { name: deleteLabel }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(dialogTitle)).toBeTruthy();
    // "cancel", or "close" when something blocks the delete
    await user.click(within(dialog).getByRole('button', { name: /^(cancel|close)$/ }));
    expect(screen.queryByRole('dialog')).toBeNull();
}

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
afterEach(cleanup);

describe('stop panel', () => {
    it('new stop (only its free id, no name or position yet)', async () => {
        store.dispatch(openStopDetail({ mode: 'new', id: { value: 'stop_002' }, lat: null, lng: null }));
        const user = open(<StopContentDetail />);
        expect(title()).toBe('new stop');
        // Empty, with the suggested id as its placeholder (used if it stays empty)
        expect(field('stop id').value).toBe('');
        expect(field('stop id').placeholder).toBe('stop_002');
        expect(field('stop name').value).toBe('');
        // Nothing to delete yet
        expect(screen.queryByRole('button', { name: /^delete/ })).toBeNull();

        await user.click(screen.getByRole('button', { name: 'Close stop panel' }));
        expect(app().isStopDetailOpen).toBe(false);
    });

    it('editing a stop', async () => {
        store.dispatch(openStopDetail({ mode: 'edit', ...stop, stopIndex: 0 }));
        const user = open(<StopContentDetail />);
        expect(title()).toBe('Siam (edit)');
        expect(field('stop id').value).toBe('siam');
        expect(field('stop id').readOnly).toBe(true);
        expect(field('stop name').value).toBe('Siam');
        expect(field('stop lat').value).toBe('13.745500');
        expect(field('stop lon').value).toBe('100.534100');

        await deleteThenCancel(user, 'delete stop siam (Siam)', /stop siam \(Siam\)/);
        expect(app().isStopDetailOpen).toBe(true);

        await user.click(screen.getByRole('button', { name: 'Close stop panel' }));
        expect(app().isStopDetailOpen).toBe(false);
    });

    it('a stop saved with 7 decimals opens with all of them, unchanged', async () => {
        const precise = { ...stop, lat: 13.7512345, lng: 100.5312345 };
        store.dispatch(StopActions.setStops([precise]));
        store.dispatch(openStopDetail({ mode: 'edit', ...precise, stopIndex: 0 }));
        const user = open(<StopContentDetail />);
        expect(field('stop lat').value).toBe('13.7512345');
        expect(field('stop lon').value).toBe('100.5312345');
        // Nothing changed: closing asks nothing
        await user.click(screen.getByRole('button', { name: 'Close stop panel' }));
        expect(screen.queryByRole('button', { name: 'discard' })).toBeNull();
        expect(app().isStopDetailOpen).toBe(false);
    });
});

describe('route panel', () => {
    it('new route (only its index)', async () => {
        store.dispatch(RouteActions.createRoute('#bf0603'));
        store.dispatch(openRouteDetail({ mode: 'new', routeIndex: 1 }));
        const user = open(<RouteContentDetail />);
        expect(title()).toBe('new route');
        expect(field('route name').value).toBe('');
        // The route type defaults to bus, picked by its stored value (3)
        expect(screen.getByRole('button', { name: 'bus' })).toBeTruthy();
        expect(screen.queryByRole('button', { name: /^delete/ })).toBeNull();

        await user.click(screen.getByRole('button', { name: 'Close route panel' }));
        expect(app().isRouteDetailOpen).toBe(false);
        // The unsaved new route is dropped
        expect(store.getState().routeState.data.map(r => r.id.value)).toEqual(['R1']);
    });

    it('a new route: placeholders in the muted placeholder colour', async () => {
        store.dispatch(RouteActions.createRoute('#bf0603'));
        store.dispatch(openRouteDetail({ mode: 'new' }));
        const user = open(<RouteContentDetail />);
        expect(field('route name').className).toContain('placeholder:text-placeholder');
        await user.click(screen.getByRole('button', { name: 'Close route panel' }));
    });

    it('editing a route', async () => {
        store.dispatch(RouteActions.startEditingRoute(0));
        store.dispatch(openRouteDetail({ mode: 'edit', ...route, routeIndex: 0 }));
        const user = open(<RouteContentDetail />);
        expect(title()).toBe('Sukhumvit (edit)');
        expect(field('route id').value).toBe('R1');
        expect(field('route name').value).toBe('Sukhumvit');
        expect(screen.getByRole('button', { name: 'bus' })).toBeTruthy();
        expect(screen.getByRole('button', { name: 'remove siam from route' })).toBeTruthy();

        await deleteThenCancel(user, 'delete route R1 (Sukhumvit)', /route R1 \(Sukhumvit\)/);
        expect(app().isRouteDetailOpen).toBe(true);

        await user.click(screen.getByRole('button', { name: 'Close route panel' }));
        expect(app().isRouteDetailOpen).toBe(false);
    });
});

describe('calendar panel', () => {
    const pressed = () => ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
        .map(day => screen.getByRole('button', { name: day }).getAttribute('aria-pressed') === 'true');

    it('new calendar (nothing known yet)', async () => {
        store.dispatch(openCalendarDetail({ mode: 'new' }));
        const user = open(<CalendarContentDetail />);
        expect(title()).toBe('new calendar');
        expect(field('service id').value).toBe('');
        expect(pressed()).toEqual([false, false, false, false, false, false, false]);
        expect(screen.queryByRole('button', { name: /^delete/ })).toBeNull();

        await user.click(screen.getByRole('button', { name: 'Close calendar panel' }));
        expect(app().isCalendarDetailOpen).toBe(false);
    });

    it('day toggles read sun … sat (full names for assistive tech); "exception date" is a plain secondary button', async () => {
        store.dispatch(openCalendarDetail({ mode: 'new' }));
        const user = open(<CalendarContentDetail />);
        const shown = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
            
            // The short label sits above its toggle
            .map(day => screen.getByRole('button', { name: day }).parentElement?.querySelector('span')?.textContent);
        expect(shown).toEqual(['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']);

        // The shared secondary action (theme/styles.ts SECONDARY_ACTION): primary text and border
        const add = screen.getByRole('button', { name: 'add date' });
        expect(add.className).toContain('border-primary-ink');
        expect(add.className).toContain('text-primary-ink');
        expect(add.querySelector('svg')).toBeTruthy();
        // No dashed borders anywhere in the panel
        expect(document.querySelector('aside [class*="border-dashed"]')).toBeNull();

        await user.click(screen.getByRole('button', { name: 'Close calendar panel' }));
    });

    it('editing a calendar', async () => {
        store.dispatch(openCalendarDetail({ mode: 'edit', ...calendar, calendarIndex: 0 }));
        const user = open(<CalendarContentDetail />);
        expect(title()).toBe('weekday (edit)');
        expect(field('service id').value).toBe('weekday');
        expect(pressed()).toEqual([false, true, true, true, true, true, false]);
        expect(screen.getByRole('button', { name: '01 Jan 2026' })).toBeTruthy();
        expect(screen.getByRole('button', { name: '31 Dec 2026' })).toBeTruthy();

        await deleteThenCancel(user, 'delete calendar weekday', /calendar weekday/);
        expect(app().isCalendarDetailOpen).toBe(true);

        await user.click(screen.getByRole('button', { name: 'Close calendar panel' }));
        expect(app().isCalendarDetailOpen).toBe(false);
    });
});

describe('trip panel', () => {
    it('new trip (nothing known yet)', async () => {
        store.dispatch(openTripDetail({ mode: 'new' }));
        const user = open(<TripContentDetail />);
        expect(title()).toBe('new trip');
        expect(field('trip id').value).toBe('');
        expect(screen.getByRole('button', { name: 'select route' })).toBeTruthy();
        // Select placeholders name what to pick, in the muted placeholder colour
        const calendarSelect = screen.getByRole('button', { name: 'select service' });
        expect(calendarSelect.querySelector('.text-placeholder')).toBeTruthy();
        expect(screen.queryByRole('button', { name: /^delete/ })).toBeNull();

        await user.click(screen.getByRole('button', { name: 'Close trip panel' }));
        expect(app().isTripDetailOpen).toBe(false);
    });

    it('editing a trip', async () => {
        store.dispatch(openTripDetail({ mode: 'edit', ...trip, tripIndex: 0 }));
        const user = open(<TripContentDetail />);
        // Its trip_short_name is the trip name (and the title)
        expect(title()).toBe('Express (edit)');
        expect(field('trip id').value).toBe('T1');
        expect(field('trip name').value).toBe('Express');
        // The route and service pickers show the stored ids: the route by name and its colour
        // line, the service with its days
        const routePicker = screen.getByRole('button', { name: 'Sukhumvit (R1)' });
        expect(routePicker.querySelector('span[aria-hidden="true"][style]')).toBeTruthy();
        expect(screen.getByRole('button', { name: 'weekday (mon–fri)' })).toBeTruthy();
        // The id can't be changed: said under it, the same words as in the route and calendar panels
        expect(screen.getByText("can't be changed")).toBeTruthy();

        await deleteThenCancel(user, 'delete trip T1', /trip T1/);
        expect(app().isTripDetailOpen).toBe(true);

        await user.click(screen.getByRole('button', { name: 'Close trip panel' }));
        expect(app().isTripDetailOpen).toBe(false);
    });
});

describe('selects show the option for the stored value, never matched on the label', () => {
    const shown = (value: string | number | null) => {
        render(<SelectInput label="route type" value={value as never} onChange={() => {}} options={routeTypeOptions} placeholder="select type" />);
        const text = screen.getAllByRole('button')[0].textContent ?? '';
        cleanup();
        return text;
    };

    it('the stored route_type picks its (lowercase) label, as a number or a string', () => {
        expect(shown(3)).toContain('bus');
        expect(shown('3')).toContain('bus');
    });

    it('an empty or unknown value shows the placeholder instead of crashing', () => {
        for (const value of [null, '', 99]) expect(shown(value)).toContain('select type');
    });
});

describe('a failing part of the editor shows a small notice, not a crash', () => {
    function Broken({ fail }: { fail: boolean }): ReactElement {
        if (fail) throw new Error('boom');
        return <p>the map</p>;
    }

    it('shows "… failed to load" with a reload button, logs the error, and tries again on another key', async () => {
        const { default: SectionErrorBoundary } = await import('../organisms/SectionErrorBoundary');
        const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
        const ui = (fail: boolean, resetKey: string) => (
            <SectionErrorBoundary what="the stops tab" placement="inline" resetKey={resetKey}>
                <Broken fail={fail} />
            </SectionErrorBoundary>
        );
        const { rerender } = render(ui(true, 'stops'));
        expect(screen.getByRole('alert').textContent).toContain('the stops tab failed to load');
        expect(screen.getByRole('button', { name: 'reload' })).toBeTruthy();
        expect(logged.mock.calls.some(call => String(call[0]).includes('the stops tab failed'))).toBe(true);

        // Same key: still the notice; another tab: tried again
        rerender(ui(false, 'stops'));
        expect(screen.queryByRole('alert')).not.toBeNull();
        rerender(ui(false, 'routes'));
        expect(screen.queryByRole('alert')).toBeNull();
        expect(screen.getByText('the map')).toBeTruthy();
        logged.mockRestore();
    });
});
