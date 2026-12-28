// @vitest-environment jsdom
/**
 * The routes tab and the routes on the map. A row: the route's colour as an upright bar
 * (one size, no outline), its name with its id below (the id alone without a name), and
 * on the right its stops and trips ("no line drawn" in their place without a shape). Hovering a row brings the
 * route forward and fades the others, without moving the map; leaving restores them.
 * Opening a route keeps it forward and fits the map once. A click on a line opens the top
 * route there, only with no drawing or placing mode on. A new route gets the first unused
 * colour. None of this changes the stored routes or what a save sends.
 * The real components on a stand-in for Mapbox (test/fakeMapbox).
 */

import { heardText, seenText } from '../../test/dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import store from '../../store';
import { AppActions, RouteActions, StopActions } from '../../store/actions';
import { closeRouteDetail, closeStopDetail, closeTripDetail } from '../../store/slices/appSlice';
import tripSlice from '../../store/slices/tripSlice';
import Map from '../Map';
import RouteContent from '../templates/RouteContent';
import RouteContentDetail from '../organisms/RouteContentDetail';
import RouteShapeWarning from '../molecules/RouteShapeWarning';
import UnsavedChangesProvider from '../organisms/UnsavedChangesProvider';
import { routeFocus } from '../../services/stopHighlight';
import { ROUTE_LAYERS, routeLineFeatures } from '../../services/routeLines';
import { routesApi } from '../../services/api';
import { fake } from '../../test/fakeMapbox';
import type { Route, Stop, Trip } from '../../types';

vi.mock('react-map-gl/mapbox', () => import('../../test/fakeMapbox'));

const stop = (id: string, lat: number, lng: number): Stop => ({ id: { value: id }, name: { value: `Stop ${id}` }, lat, lng });
const stops = [stop('a', 13.70, 100.50), stop('b', 13.70, 100.52), stop('c', 13.72, 100.52), stop('z', 13.80, 100.60)];
const route = (id: string, name: string, stopIds: string[], color: string, withLine = true): Route => ({
    id: { value: id }, name: { value: name }, routeType: 3, stopIds, color, edit: false,
    path: withLine ? stopIds.map(s => stops.find(x => x.id.value === s)!).map(({ lat, lng }) => ({ lat, lng })) : [],
});
const ROUTES = [
    // Right-angle corners away from its stops: drawn rounded, stored as they are
    { ...route('R1', 'Sukhumvit', ['a', 'b', 'c'], '#FF3B30'), path: [{ lat: 13.70, lng: 100.50 }, { lat: 13.70, lng: 100.51 }, { lat: 13.71, lng: 100.51 }, { lat: 13.72, lng: 100.52 }] },
    route('R2', '', ['c', 'z'], '#FFCC00'),
    route('R3', 'Night owl', ['a', 'z'], '#007AFF', false),
];
const trip = (id: string, routeId: string): Trip => ({ id: { value: id }, routeId, serviceId: 'wk', stopTimes: [] });

const opacity = (layerId: string) => fake.layers.get(layerId)?.paint?.['line-opacity'];
const focusFilter = () => fake.layers.get(ROUTE_LAYERS.focusLine)?.filter;
const fadedExcept = (key: string) => ['case', ['==', ['get', 'key'], key], 0, 0.25];
const list = () => within(screen.getByTestId('list'));
const row = (text: RegExp) => list().getByRole('button', { name: text });
/** The stored routes, deep-copied, to compare with after */
const snapshot = () => JSON.parse(JSON.stringify(store.getState().routeState.data));

function show() {
    const user = userEvent.setup();
    render(
        <Provider store={store}><UnsavedChangesProvider>
            <Map />
            <div data-testid="list"><RouteContent /></div>
            <RouteContentDetail />
        </UnsavedChangesProvider></Provider>,
    );
    // The store is shared between tests: a fit left from an earlier one runs as the map mounts
    fake.fitBounds.mockClear();
    return user;
}

beforeEach(() => {
    store.dispatch(closeRouteDetail());
    store.dispatch(closeTripDetail());
    store.dispatch(closeStopDetail());
    store.dispatch(AppActions.setMode('view'));
    store.dispatch(StopActions.setStops(stops));
    store.dispatch(RouteActions.setRoutes(ROUTES));
    store.dispatch(tripSlice.actions.setTrips([trip('t1', 'R1'), trip('t2', 'R1'), trip('t3', 'R2')]));
    fake.hits = [];
    fake.canvas.style.cursor = '';
});
afterEach(cleanup);

describe('the routes list', () => {
    it('shows each route: colour bar, name and id (the id alone without a name), stops and trips', () => {
        show();
        const rows = [...screen.getByTestId('list').querySelectorAll('li button')];
        // Screen readers hear the parts with commas (they are visible only as layout)
        expect(rows.map(b => b.textContent)).toEqual([
            'Sukhumvit, R1, 3 stops, 2 trips',
            'R2, 2 stops, 1 trip',
            // No shape: said on the right, in place of the trip count
            'Night owl, R3, 2 stops, no line drawn',
        ]);
        // Seen: name and id on the left, stops and trips (or no line) on the right; no dots
        const seen = (b: Element) => [...b.querySelectorAll('span.block')].map(s => s.textContent!.replace(/^, /, ''));
        expect(rows.map(seen)).toEqual([
            ['Sukhumvit', 'R1', '3 stops', '2 trips'],
            ['R2', '2 stops', '1 trip'],
            ['Night owl', 'R3', '2 stops', 'no line drawn'],
        ]);
        expect(rows.some(b => /[·•]/.test(b.textContent!))).toBe(false);
        const bars = [...screen.getByTestId('list').querySelectorAll<HTMLElement>('li span[aria-hidden]')];
        expect(bars.map(b => b.style.backgroundColor)).toEqual(['rgb(255, 59, 48)', 'rgb(255, 204, 0)', 'rgb(0, 122, 255)']);
        // Every colour, even the pale yellow, gets the same bar: one size, no outline
        expect(new Set(bars.map(b => b.className)).size).toBe(1);
        expect(bars[0].className).toContain('h-4 w-1');
        expect(bars[0].className).not.toContain('outline');
    });

    it('empty: says what a route is', () => {
        store.dispatch(RouteActions.setRoutes([]));
        show();
        expect(list().getByText('no routes yet')).toBeTruthy();
        expect(list().getByText('A route is the line a bus follows, through its stops.')).toBeTruthy();
    });

    it('a new route gets the first colour no route uses yet', async () => {
        const user = show();
        await user.click(list().getByRole('button', { name: 'new route' }));
        // Red (#FF3B30) and blue (#007AFF) are taken; orange, yellow, green and teal are under 3:1 on the light map
        expect(store.getState().routeState.draft?.color).toBe('#5856D6');
    });
});

describe('hovering a row', () => {
    it('brings its route forward and fades the others, without moving the map; leaving restores them', async () => {
        const user = show();
        expect(opacity(ROUTE_LAYERS.line)).toBe(1);
        await user.hover(row(/^R2/));
        expect([opacity(ROUTE_LAYERS.line), opacity(ROUTE_LAYERS.casing)]).toEqual([fadedExcept('R2'), fadedExcept('R2')]);
        expect(focusFilter()).toEqual(['==', ['get', 'key'], 'R2']);
        // No stop is faded for a route (the route panel adds stops)
        expect(screen.queryAllByTestId(/^marker/).some(m => (m.firstElementChild as HTMLElement).dataset.faded)).toBe(false);
        await user.unhover(row(/^R2/));
        expect([opacity(ROUTE_LAYERS.line), opacity(ROUTE_LAYERS.casing)]).toEqual([1, 1]);
        expect(routeFocus.get()).toBeNull();
        expect(fake.fitBounds).not.toHaveBeenCalled();
    });

    it('keyboard focus does the same', async () => {
        const user = show();
        await user.tab();
        while (!row(/^Sukhumvit/).matches(':focus')) await user.tab();
        expect(focusFilter()).toEqual(['==', ['get', 'key'], 'R1']);
        await user.tab();
        expect(focusFilter()).toEqual(['==', ['get', 'key'], 'R2']);
    });
});

describe('an open route', () => {
    it('stays forward, fits the map once (not while its stops change), and everything comes back on close', async () => {
        const user = show();
        await user.click(row(/^Sukhumvit/));
        await user.unhover(row(/^Sukhumvit/));
        expect(store.getState().appState.isRouteDetailOpen).toBe(true);
        expect(focusFilter()).toEqual(['==', ['get', 'key'], 'R1']);
        expect(fake.fitBounds).toHaveBeenCalledTimes(1);
        expect(fake.fitBounds.mock.calls[0][0]).toEqual([100.50, 13.70, 100.52, 13.72]); // its stored shape
        // Hovering another row brings that one forward for as long as it lasts
        await user.hover(row(/^R2/));
        expect(focusFilter()).toEqual(['==', ['get', 'key'], 'R2']);
        await user.unhover(row(/^R2/));
        expect(focusFilter()).toEqual(['==', ['get', 'key'], 'R1']);
        // A stop added: no new fit
        act(() => { store.dispatch(RouteActions.addStopToRoute('z')); });
        expect(fake.fitBounds).toHaveBeenCalledTimes(1);
        act(() => { store.dispatch(RouteActions.cancelEditingRoute()); store.dispatch(closeRouteDetail()); });
        expect(focusFilter()).toEqual(['==', ['get', 'key'], '']);
        expect(opacity(ROUTE_LAYERS.line)).toBe(1);
    });
});

describe('clicking a route line', () => {
    it('opens the top route where lines overlap; the pointer shows lines can be clicked', () => {
        show();
        fake.hits = [{ layer: ROUTE_LAYERS.line, key: 'R2' }, { layer: ROUTE_LAYERS.line, key: 'R1' }];
        act(() => fake.emit('mousemove', {}));
        expect(fake.canvas.style.cursor).toBe('pointer');
        act(() => fake.emit('click', {}));
        expect(store.getState().appState.isRouteDetailOpen).toBe(true);
        expect(store.getState().appState.selectedRoute?.id?.value).toBe('R2');
        // Off the lines: the pointer goes back
        fake.hits = [];
        act(() => { store.dispatch(RouteActions.cancelEditingRoute()); store.dispatch(closeRouteDetail()); store.dispatch(AppActions.setMode('view')); });
        act(() => fake.emit('mousemove', {}));
        expect(fake.canvas.style.cursor).toBe('');
    });

    it('a click on a stop marker is the stop\'s, not the line\'s', () => {
        show();
        fake.hits = [{ layer: ROUTE_LAYERS.line, key: 'R1' }];
        act(() => fake.emit('click', { originalEvent: { target: document.body } }));
        expect(store.getState().appState.isRouteDetailOpen).toBe(false);
    });

    it.each(['draw', 'mark', 'area', 'pickA', 'pickB', 'addVia'] as const)('does nothing while %s mode is on', mode => {
        show();
        act(() => { store.dispatch(AppActions.setMode(mode)); });
        fake.hits = [{ layer: ROUTE_LAYERS.line, key: 'R1' }];
        act(() => fake.emit('mousemove', {}));
        act(() => fake.emit('click', {}));
        expect(store.getState().appState.isRouteDetailOpen).toBe(false);
        expect(fake.canvas.style.cursor).not.toBe('pointer');
    });
});

describe('stored and saved data', () => {
    it('stay as they were: the drawn line is rounded, the stored path and what a save sends are not', async () => {
        const before = snapshot();
        const update = vi.spyOn(routesApi, 'update').mockResolvedValue({} as never);
        const user = show();
        // Drawn: its corners are rounded (more points than the 4 stored); while open, as stored
        const drawn = (edited: Route | null) => routeLineFeatures(store.getState().routeState.data, edited, null, stops).features[0].geometry.coordinates.length;
        expect(drawn(null)).toBeGreaterThan(3);
        expect(drawn(store.getState().routeState.data[0])).toBe(4);
        await user.hover(row(/^R2/));
        await user.unhover(row(/^R2/));
        expect(snapshot()).toEqual(before);
        // Open, rename and save: the path and colour go as stored
        await user.click(row(/^Sukhumvit/));
        const name = screen.getByLabelText(/route short name|route name/i);
        await user.type(name, ' line');
        await user.click(screen.getByRole('button', { name: 'save' }));
        expect(update).toHaveBeenCalledTimes(1);
        const sent = update.mock.calls[0][1] as { route_path: unknown, route_color: string, route_stop_ids: string[] };
        expect(sent.route_path).toEqual(before[0].path);
        expect([sent.route_color, sent.route_stop_ids]).toEqual(['FF3B30', ['a', 'b', 'c']]);
        update.mockRestore();
    });
});

describe('a segment that couldn\'t be routed', () => {
    it('names its two stops with an en dash ("to" for screen readers), and the route when given', () => {
        render(<RouteShapeWarning segments={[{ from: 'station_003', to: 'station_004' }, { from: 'a', to: 'b', route: 'R2' }]} routing={false} onRetry={() => undefined} />);
        const [one, two] = screen.getAllByRole('listitem');
        expect(seenText(one)).toBe("couldn't route station_003 – station_004");
        expect(heardText(one)).toBe("couldn't route station_003 to station_004");
        expect(seenText(two)).toBe("couldn't route a – b (route R2)");
    });
});
