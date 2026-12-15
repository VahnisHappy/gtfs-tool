/**
 * After a delete, or cancelling a new unsaved item, the detail panel closes
 * and nothing stays selected; with no panel open the map keeps no room for
 * one. Replays what the panels dispatch, on the real slices.
 */

import { describe, expect, it, vi } from 'vitest';
import appSlice, {
    closeCalendarDetail, closeRouteDetail, closeStopDetail, closeTripDetail, isAnyDetailOpen,
    openCalendarDetail, openRouteDetail, openStopDetail, openTripDetail,
} from '../../store/slices/appSlice';
import stopSlice from '../../store/slices/stopSlice';
import routeSlice from '../../store/slices/routeSlice';
import type { AppState, RouteState, StopState } from '../../store/states';
import type { Calendar, Route, Stop, Trip } from '../../types';
import { followContainerSize } from '../followContainerSize';
import { panelPadding } from '../mapFocus';

const app0 = appSlice.reducer(undefined, { type: 'init' });
const stop = (id: string): Stop => ({ id: { value: id }, name: { value: id }, lat: 60, lng: 24 });
const route = (id: string, stopIds: string[], extra: Partial<Route> = {}): Route => ({
    id: { value: id }, name: { value: id }, routeType: 3, stopIds, path: [], color: '#000', edit: false, ...extra,
});

const calendar: Calendar = { id: { value: 'weekday' }, startDate: { value: '2026-01-01' }, endDate: { value: '2026-12-31' }, days: [false, true, true, true, true, true, false], exception: [] } as unknown as Calendar;
const trip: Trip = { id: { value: 't1' }, routeId: 'R1', serviceId: 'weekday', stopTimes: [] } as unknown as Trip;

function expectAllClosed(app: AppState) {
    expect(isAnyDetailOpen(app)).toBe(false);
    expect([app.selectedStop, app.selectedRoute, app.selectedCalendar, app.selectedTrip]).toEqual([null, null, null, null]);
    expect(app.mode).toBe('view');
}

describe('isAnyDetailOpen', () => {
    it('is true while any one detail panel is open', () => {
        expect(isAnyDetailOpen(app0)).toBe(false);
        const opened = [
            openStopDetail({ mode: 'edit', ...stop('s1') }),
            openRouteDetail({ mode: 'edit', ...route('R1', []) }),
            openCalendarDetail({ mode: 'edit', ...calendar }),
            openTripDetail({ mode: 'edit', ...trip }),
        ];
        for (const action of opened) expect(isAnyDetailOpen(appSlice.reducer(app0, action))).toBe(true);
    });
});

describe('after a successful delete', () => {
    it('stop: panel closed, no stop selected, routes no longer use it', () => {
        let app = appSlice.reducer(app0, openStopDetail({ mode: 'edit', ...stop('s2'), stopIndex: 1 }));
        let stops: StopState = { data: ['s1', 's2', 's3'].map(stop), selectedIndex: 1 };
        let routes: RouteState = { data: [route('R1', ['s1', 's2', 's3'])], currentRoute: null };

        // StopContentDetail's onDeleted
        stops = stopSlice.reducer(stops, stopSlice.actions.removeStopByIndex(1));
        stops = stopSlice.reducer(stops, stopSlice.actions.selectStop(null));
        routes = routeSlice.reducer(routes, routeSlice.actions.stopDeleted({ stopId: 's2', deletedRouteIds: [] }));
        app = appSlice.reducer(app, closeStopDetail());

        expectAllClosed(app);
        expect(stops.selectedIndex).toBeNull();
        expect(routes.data[0].stopIds).toEqual(['s1', 's3']);
    });

    it('route: panel closed, nothing left in edit mode', () => {
        let app = appSlice.reducer(app0, openRouteDetail({ mode: 'edit', ...route('R1', ['s1', 's2']), routeIndex: 0 }));
        let routes: RouteState = { data: [route('R1', ['s1', 's2'], { edit: true }), route('R2', ['s1', 's2'])], currentRoute: null };

        routes = routeSlice.reducer(routes, routeSlice.actions.removeRoute(0));
        routes = routeSlice.reducer(routes, routeSlice.actions.cancelEditingRoute());
        app = appSlice.reducer(app, closeRouteDetail());

        expectAllClosed(app);
        expect(routes.data.map(r => [r.id.value, r.edit])).toEqual([['R2', false]]);
    });

    it('calendar and trip: panel closed', () => {
        expectAllClosed(appSlice.reducer(appSlice.reducer(app0, openCalendarDetail({ mode: 'edit', ...calendar })), closeCalendarDetail()));
        expectAllClosed(appSlice.reducer(appSlice.reducer(app0, openTripDetail({ mode: 'edit', ...trip })), closeTripDetail()));
    });
});

describe('cancelling a new unsaved item', () => {
    it('stop: the placeholder is removed and the panel closed', () => {
        let app = appSlice.reducer(app0, openStopDetail({ mode: 'new' }));
        expect(app.mode).toBe('mark');
        let stops: StopState = { data: [stop('s1'), stop('stop_002')], selectedIndex: null };
        app = appSlice.reducer(app, appSlice.actions.updateStopCoordinates({ lat: 60, lng: 24, stopIndex: 1 }));

        // StopContentDetail's discard
        stops = stopSlice.reducer(stops, stopSlice.actions.removeStopByIndex(1));
        stops = stopSlice.reducer(stops, stopSlice.actions.selectStop(null));
        app = appSlice.reducer(app, closeStopDetail());

        expectAllClosed(app);
        expect(stops.data.map(s => s.id.value)).toEqual(['s1']);
    });

    it('route: the unfinished route is removed and the panel closed', () => {
        let app = appSlice.reducer(app0, openRouteDetail({ mode: 'new' }));
        let routes: RouteState = { data: [route('R1', ['s1', 's2'])], currentRoute: null };
        routes = routeSlice.reducer(routes, routeSlice.actions.createRoute('#000'));
        routes = routeSlice.reducer(routes, routeSlice.actions.addStopToRoute('s1'));
        // The new route is a draft: the list (and its count) never had it
        expect(routes.data.map(r => r.id.value)).toEqual(['R1']);

        routes = routeSlice.reducer(routes, routeSlice.actions.cancelEditingRoute());
        app = appSlice.reducer(app, closeRouteDetail());

        expectAllClosed(app);
        expect(routes.draft).toBeNull();
        expect(routes.data.map(r => r.id.value)).toEqual(['R1']);
    });
});

describe('followContainerSize', () => {
    it('resizes the map whenever its container changes size, until stopped', () => {
        let notify: () => void = () => undefined;
        const observe = vi.fn();
        const disconnect = vi.fn();
        class FakeObserver {
            constructor(cb: () => void) { notify = cb; }
            observe = observe;
            disconnect = disconnect;
            unobserve = vi.fn();
        }
        const onResize = vi.fn();
        const element = {} as Element;

        const stop = followContainerSize(element, onResize, FakeObserver as unknown as typeof ResizeObserver);
        expect(observe).toHaveBeenCalledWith(element);
        notify();
        notify();
        expect(onResize).toHaveBeenCalledTimes(2);
        stop();
        expect(disconnect).toHaveBeenCalledOnce();
    });

    it('does nothing where ResizeObserver is missing', () => {
        expect(() => followContainerSize({} as Element, () => undefined, undefined)()).not.toThrow();
    });
});

describe('panelPadding', () => {
    it('keeps the map clear of the left panel, plus an open right panel (gap + width + gap)', () => {
        expect(panelPadding(false)).toEqual({ top: 0, bottom: 0, left: 344, right: 0 });
        // Detail panels and the planner share one width
        expect(panelPadding(true)).toEqual({ top: 0, bottom: 0, left: 344, right: 362 });
    });
});
