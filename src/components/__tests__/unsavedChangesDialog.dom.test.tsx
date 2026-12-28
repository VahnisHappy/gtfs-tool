// @vitest-environment jsdom
/**
 * "save your changes?", asked when an open detail panel has unsaved changes and the user
 * opens another item, changes tab, closes the panel or goes back:
 * - its text names the item (its name, else its id), or says it is new
 * - "discard" (left, danger text), "keep editing" and "save" (right); focus starts on "save"
 *   and stays inside the dialog
 * - "save" runs the panel's own save once ("saving…"), then goes on with what the user did;
 *   with form errors or a failed save the dialog closes, nothing goes on, the panel keeps the
 *   edits and its error, and focus moves to the first field with an error (or to save)
 * - "discard" drops the changes and goes on; "keep editing", Escape and the backdrop go back
 *   to the panel with focus where it was
 * - leaving or reloading the page asks the browser's own question while changes are unsaved
 * Every place that asks is checked: panel close, stops and routes (list and map), new stop,
 * new route, calendars and trips (new, row), "retry" after a failed load, tab switches, the
 * station planner and back to the projects. The delete dialogs share the look: "cancel"
 * (focused first) and a solid danger "delete" on the right, and keep their text.
 */

import '../../test/dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { MemoryRouter, useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';
import store from '../../store';
import {
    closeCalendarDetail, closePlanner, closeRouteDetail, closeStopDetail, closeTripDetail, openStopDetail, setContent,
} from '../../store/slices/appSlice';
import { LoadActions, RouteActions, StopActions } from '../../store/actions';
import calendarSlice from '../../store/slices/calendarSlice';
import tripSlice from '../../store/slices/tripSlice';
import UnsavedChangesProvider from '../organisms/UnsavedChangesProvider';
import EditorNavigationProvider from '../organisms/EditorNavigationProvider';
import StopContentDetail from '../organisms/StopContentDetail';
import RouteContent from '../templates/RouteContent';
import CalendarContent from '../templates/CalendarContent';
import TripContent from '../templates/TripContent';
import LoadFailed from '../molecules/LoadFailed';
import DeleteDialog from '../organisms/DeleteDialog';
import { useGuardedPanel, useUnsavedChanges } from '../../hooks/unsavedChanges';
import type { GuardedPanel } from '../../hooks/unsavedChanges';
import { useEditorNavigation } from '../../hooks/editorNavigation';
import { useOpenStop, useStartNewStop } from '../../hooks/useStopPanel';
import { useOpenRoute } from '../../hooks/useRoutePanel';
import { stopsApi } from '../../services/api';
import type { Calendar, Route, Stop, Trip } from '../../types';

const stop = (id: string, name: string): Stop => ({ id: { value: id }, name: { value: name }, lat: 13.74, lng: 100.53 });
const STOPS = [stop('siam', 'Siam'), stop('asok', 'Asok')];
const ROUTES: Route[] = [{ id: { value: 'R1' }, name: { value: 'Sukhumvit' }, routeType: 3, stopIds: ['siam', 'asok'], path: [], color: '#bf0603', edit: false }];
const CALENDARS: Calendar[] = [{ id: { value: 'weekday' }, startDate: { value: '2026-01-01' }, endDate: { value: '2026-12-31' }, days: [false, true, true, true, true, true, false], exception: 0 }];
const TRIPS: Trip[] = [{ id: { value: 'T1' }, routeId: 'R1', serviceId: 'weekday', stopTimes: [], shortName: 'Express' }];

const app = () => store.getState().appState;
const dialog = () => screen.queryByRole('dialog');
const answer = (name: string) => within(screen.getByRole('dialog')).getByRole('button', { name });
/** A button's label as seen and heard (not the other label that only keeps its width) */
const label = (button: Element) => [...button.querySelectorAll('span:not([aria-hidden="true"]):not(:has(span))')].map(s => s.textContent).join('') || button.textContent;
/** The next animation frame (the dialog moves focus to an error after it has closed) */
const nextFrame = () => act(() => new Promise<void>(resolve => requestAnimationFrame(() => resolve())));

beforeEach(() => {
    store.dispatch(closeStopDetail());
    store.dispatch(closeRouteDetail());
    store.dispatch(closeCalendarDetail());
    store.dispatch(closeTripDetail());
    store.dispatch(closePlanner());
    store.dispatch(RouteActions.cancelEditingRoute());
    store.dispatch(setContent('stops'));
    store.dispatch(StopActions.setStops(STOPS));
    store.dispatch(RouteActions.setRoutes(ROUTES));
    store.dispatch(calendarSlice.actions.setCalendar(CALENDARS));
    store.dispatch(tripSlice.actions.setTrips(TRIPS));
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

/**
 * A stand-in detail panel with unsaved changes, registered like the real ones: a field with
 * an error once `showError` is on, its close button (requestClose) and its save button
 */
function FakePanel({ panel, showError = false }: { panel: Omit<GuardedPanel, 'isDirty'>, showError?: boolean }) {
    const requestClose = useGuardedPanel({ isOpen: true, isDirty: true, ...panel });
    return (
        <aside data-covers-map>
            <input aria-label="stop name" aria-describedby={showError ? 'name-error' : undefined} />
            {showError && <p id="name-error" data-field-error>stop name is required</p>}
            <button type="button" onClick={requestClose}>Close stop panel</button>
            <button type="button" data-panel-save>save</button>
        </aside>
    );
}

/** What the user was doing: a button whose action goes through the guard */
function Trigger({ action }: { action: () => void }) {
    const { guard } = useUnsavedChanges();
    return <button type="button" onClick={() => guard(action)}>open asok</button>;
}

function setup(panel: Partial<Omit<GuardedPanel, 'isDirty'>> = {}, { showError = false, extra }: { showError?: boolean, extra?: ReactNode } = {}) {
    const action = vi.fn();
    const save = vi.fn(async () => true);
    const discard = vi.fn();
    const full = { kind: 'stop' as const, name: 'Siam', save, discard, ...panel };
    const user = userEvent.setup();
    const view = render(
        <Provider store={store}>
            <UnsavedChangesProvider>
                <FakePanel panel={full} showError={showError} />
                <Trigger action={action} />
                {extra}
            </UnsavedChangesProvider>
        </Provider>,
    );
    const rerender = (showErrorNow: boolean) => view.rerender(
        <Provider store={store}>
            <UnsavedChangesProvider>
                <FakePanel panel={full} showError={showErrorNow} />
                <Trigger action={action} />
                {extra}
            </UnsavedChangesProvider>
        </Provider>,
    );
    return { user, action, save: full.save, discard: full.discard, rerender };
}

describe('the dialog', () => {
    it('names the item, offers discard (left), keep editing and save (right), and focuses save', async () => {
        const { user } = setup();
        await user.click(screen.getByRole('button', { name: 'open asok' }));
        const box = screen.getByRole('dialog', { name: 'save your changes?' });
        expect(within(box).getByText('Your changes to Siam are not saved yet.')).toBeTruthy();
        expect(within(box).getAllByRole('button').map(label)).toEqual(['discard', 'keep editing', 'save']);
        expect(answer('discard').className).toContain('text-danger-ink');
        expect(answer('save').className).toContain('bg-primary');
        // No × and no divider lines
        expect(within(box).queryByRole('button', { name: 'Close' })).toBeNull();
        expect(box.querySelector('.border-t, .border-b')).toBeNull();
        expect(document.activeElement).toBe(answer('save'));
    });

    it.each([
        ['stop', 'This new stop is not saved yet.'],
        ['route', 'This new route is not saved yet.'],
        ['calendar', 'This new calendar is not saved yet.'],
        ['trip', 'This new trip is not saved yet.'],
    ] as const)('a new %s: "%s"', async (kind, text) => {
        const { user } = setup({ kind, name: null });
        await user.click(screen.getByRole('button', { name: 'open asok' }));
        expect(within(screen.getByRole('dialog')).getByText(text)).toBeTruthy();
    });

    it('keeps focus inside: Tab from save goes round to discard, Shift+Tab back', async () => {
        const { user } = setup();
        await user.click(screen.getByRole('button', { name: 'open asok' }));
        await user.tab();
        expect(document.activeElement).toBe(answer('discard'));
        await user.tab({ shift: true });
        expect(document.activeElement).toBe(answer('save'));
    });

    it('save: saves with the panel\'s own save, then goes on', async () => {
        const { user, action, save, discard } = setup();
        await user.click(screen.getByRole('button', { name: 'open asok' }));
        await user.click(answer('save'));
        expect(save).toHaveBeenCalledTimes(1);
        expect(action).toHaveBeenCalledTimes(1);
        expect(discard).not.toHaveBeenCalled();
        expect(dialog()).toBeNull();
    });

    it('save: shows "saving…" and a second click does nothing', async () => {
        let finish: (saved: boolean) => void = () => undefined;
        const save = vi.fn(() => new Promise<boolean>(resolve => { finish = resolve; }));
        const { user, action } = setup({ save });
        await user.click(screen.getByRole('button', { name: 'open asok' }));
        await user.dblClick(answer('save'));
        fireEvent.click(answer('saving…'));
        expect(save).toHaveBeenCalledTimes(1);
        // Every answer waits, Escape too
        for (const b of within(screen.getByRole('dialog')).getAllByRole('button')) expect((b as HTMLButtonElement).disabled).toBe(true);
        fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
        expect(dialog()).not.toBeNull();
        await act(async () => finish(true));
        expect(action).toHaveBeenCalledTimes(1);
        expect(dialog()).toBeNull();
    });

    it('save with form errors: closes, stays on the panel and focuses the first field with an error', async () => {
        // The panel's save shows its errors and says it didn't save
        const view = setup({ save: vi.fn(async () => { view.rerender(true); return false; }) });
        const { user, action, discard } = view;
        await user.type(screen.getByLabelText('stop name'), 'Sia');
        await user.click(screen.getByRole('button', { name: 'open asok' }));
        await user.click(answer('save'));
        expect(dialog()).toBeNull();
        await nextFrame();
        expect(document.activeElement).toBe(screen.getByLabelText('stop name'));
        expect(screen.getByText('stop name is required')).toBeTruthy();
        // Nothing went on, nothing was dropped
        expect(action).not.toHaveBeenCalled();
        expect(discard).not.toHaveBeenCalled();
        expect((screen.getByLabelText('stop name') as HTMLInputElement).value).toBe('Sia');
    });

    it('a failed save (no field error): closes, stays on the panel and focuses its save button', async () => {
        const failing = vi.fn(async () => { throw new Error('offline'); });
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const { user, action, discard } = setup({ save: failing });
        await user.click(screen.getByRole('button', { name: 'open asok' }));
        await user.click(answer('save'));
        expect(dialog()).toBeNull();
        await nextFrame();
        expect(document.activeElement?.textContent).toBe('save');
        expect(document.activeElement?.closest('aside')).not.toBeNull();
        expect(action).not.toHaveBeenCalled();
        expect(discard).not.toHaveBeenCalled();
    });

    it('discard: drops the changes and goes on', async () => {
        const { user, action, save, discard } = setup();
        await user.click(screen.getByRole('button', { name: 'open asok' }));
        await user.click(answer('discard'));
        expect(discard).toHaveBeenCalledTimes(1);
        expect(action).toHaveBeenCalledTimes(1);
        expect(save).not.toHaveBeenCalled();
        expect(dialog()).toBeNull();
    });

    it.each([
        ['keep editing', (user: ReturnType<typeof userEvent.setup>) => user.click(answer('keep editing'))],
        ['Escape', (user: ReturnType<typeof userEvent.setup>) => user.keyboard('{Escape}')],
        ['the backdrop', (user: ReturnType<typeof userEvent.setup>) => user.click(document.querySelector('[aria-hidden="true"].absolute.inset-0')!)],
    ])('%s: back to the panel, nothing saved or dropped, focus where it was', async (_, leave) => {
        const { user, action, save, discard } = setup();
        const trigger = screen.getByRole('button', { name: 'open asok' });
        await user.click(trigger);
        await leave(user);
        expect(dialog()).toBeNull();
        expect(document.activeElement).toBe(trigger);
        expect(action).not.toHaveBeenCalled();
        expect(save).not.toHaveBeenCalled();
        expect(discard).not.toHaveBeenCalled();
    });

    it('leaving or reloading the page: the browser asks while changes are unsaved, not after', async () => {
        const unload = () => {
            const event = new Event('beforeunload', { cancelable: true });
            window.dispatchEvent(event);
            return event.defaultPrevented;
        };
        const { user } = setup({ discard: vi.fn() });
        expect(unload()).toBe(true);
        // Discarded: the panel is gone (unregistered), nothing to lose
        await user.click(screen.getByRole('button', { name: 'open asok' }));
        await user.click(answer('discard'));
        cleanup();
        render(<Provider store={store}><UnsavedChangesProvider><div /></UnsavedChangesProvider></Provider>);
        expect(unload()).toBe(false);
    });
});

describe('the real stop panel', () => {
    /** Siam open for editing, and asok to open next (the stops list and map use useOpenStop) */
    function OpenAsok() {
        const openStop = useOpenStop();
        return <button type="button" onClick={() => openStop(1)}>open asok</button>;
    }
    function show() {
        store.dispatch(StopActions.selectStop(0));
        store.dispatch(openStopDetail({ mode: 'edit', ...STOPS[0], stopIndex: 0 }));
        const user = userEvent.setup();
        render(<Provider store={store}><UnsavedChangesProvider><StopContentDetail /><OpenAsok /></UnsavedChangesProvider></Provider>);
        return user;
    }
    const name = () => screen.getByLabelText('stop name') as HTMLInputElement;
    const selected = () => {
        const s = app().selectedStop;
        return s?.mode === 'edit' ? s.id.value : null;
    };

    it('save then continue: the stop is saved as typed, then asok opens', async () => {
        const update = vi.spyOn(stopsApi, 'update').mockResolvedValue({} as never);
        const user = show();
        await user.clear(name());
        await user.type(name(), 'Siam Square');
        await user.click(screen.getByRole('button', { name: 'open asok' }));
        expect(within(screen.getByRole('dialog')).getByText('Your changes to Siam are not saved yet.')).toBeTruthy();
        await user.click(answer('save'));
        await waitFor(() => expect(selected()).toBe('asok'));
        expect(update).toHaveBeenCalledWith('siam', expect.objectContaining({ stop_name: 'Siam Square' }));
        expect(store.getState().stopState.data[0].name.value).toBe('Siam Square');
        expect(dialog()).toBeNull();
    });

    it('save with an error: nothing is sent, the panel stays with its error and focus is on the field', async () => {
        const update = vi.spyOn(stopsApi, 'update');
        const user = show();
        await user.clear(name());
        await user.click(screen.getByRole('button', { name: 'open asok' }));
        await user.click(answer('save'));
        expect(dialog()).toBeNull();
        await waitFor(() => expect(document.activeElement).toBe(name()));
        expect(screen.getByText(/stop name is required/)).toBeTruthy();
        expect(update).not.toHaveBeenCalled();
        expect(selected()).toBe('siam');
        expect(app().isStopDetailOpen).toBe(true);
    });

    it('a failed save: the panel stays with the edits and the error, focus is on its save button', async () => {
        vi.spyOn(stopsApi, 'update').mockRejectedValue(new Error('the server is offline'));
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const user = show();
        await user.clear(name());
        await user.type(name(), 'Siam Square');
        await user.click(screen.getByRole('button', { name: 'open asok' }));
        await user.click(answer('save'));
        await waitFor(() => expect(dialog()).toBeNull());
        expect(screen.getByText(/Couldn't save the stop: .*the server is offline/)).toBeTruthy();
        await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'save' })));
        expect(name().value).toBe('Siam Square');
        expect(selected()).toBe('siam');
    });

    it('discard: the stop keeps its saved name, asok opens', async () => {
        const update = vi.spyOn(stopsApi, 'update');
        const user = show();
        await user.type(name(), ' Square');
        await user.click(screen.getByRole('button', { name: 'open asok' }));
        await user.click(answer('discard'));
        expect(update).not.toHaveBeenCalled();
        expect(store.getState().stopState.data[0].name.value).toBe('Siam');
        expect(selected()).toBe('asok');
    });

    it('its close button asks too; save closes it', async () => {
        vi.spyOn(stopsApi, 'update').mockResolvedValue({} as never);
        const user = show();
        await user.type(name(), ' Square');
        await user.click(screen.getByRole('button', { name: 'Close stop panel' }));
        await user.click(answer('save'));
        await waitFor(() => expect(app().isStopDetailOpen).toBe(false));
    });
});

describe('every place that asks, then goes on after "save"', () => {
    function Hooks() {
        const openStop = useOpenStop();
        const openRoute = useOpenRoute();
        const newStop = useStartNewStop();
        return <>
            <button type="button" onClick={() => openStop(1)}>stop row</button>
            <button type="button" onClick={() => openRoute(0)}>route row</button>
            <button type="button" onClick={newStop}>new stop</button>
        </>;
    }
    function Navigation() {
        const { switchTab, openPlanner, leaveEditor } = useEditorNavigation();
        const where = useLocation().pathname;
        return <>
            <button type="button" onClick={() => switchTab('calendar')}>calendar tab</button>
            <button type="button" onClick={openPlanner}>station planner</button>
            <button type="button" onClick={leaveEditor}>back to projects</button>
            <p data-testid="path">{where}</p>
        </>;
    }
    function render_(tab: ReactNode) {
        const save = vi.fn(async () => true);
        const user = userEvent.setup();
        render(
            <Provider store={store}>
                <MemoryRouter initialEntries={['/editor']}>
                    <UnsavedChangesProvider>
                        <EditorNavigationProvider>
                            <FakePanel panel={{ kind: 'stop', name: 'Siam', save, discard: vi.fn() }} />
                            {tab}
                        </EditorNavigationProvider>
                    </UnsavedChangesProvider>
                </MemoryRouter>
            </Provider>,
        );
        return { user, save };
    }

    /** How many retries the stops had been asked for before the test's own */
    let retriesBefore = 0;

    it.each<[string, () => ReactNode, (user: ReturnType<typeof userEvent.setup>) => Promise<void>, () => void]>([
        ['the panel\'s close button', () => null, u => u.click(screen.getByRole('button', { name: 'Close stop panel' })), () => undefined],
        ['a stop in the list or on the map', () => <Hooks />, u => u.click(screen.getByRole('button', { name: 'stop row' })),
            () => expect(app().selectedStop).toMatchObject({ mode: 'edit', stopIndex: 1 })],
        ['a route in the list or on the map', () => <Hooks />, u => u.click(screen.getByRole('button', { name: 'route row' })),
            () => expect(app().selectedRoute).toMatchObject({ mode: 'edit', routeIndex: 0 })],
        ['new stop', () => <Hooks />, u => u.click(screen.getByRole('button', { name: 'new stop' })),
            () => expect(app().selectedStop).toMatchObject({ mode: 'new' })],
        ['new route', () => <RouteContent />, u => u.click(screen.getByRole('button', { name: 'new route' })),
            () => expect(app().selectedRoute).toMatchObject({ mode: 'new' })],
        ['new calendar', () => <CalendarContent />, u => u.click(screen.getByRole('button', { name: 'new calendar' })),
            () => expect(app().selectedCalendar).toMatchObject({ mode: 'new' })],
        ['a calendar row', () => <CalendarContent />, u => u.click(screen.getByRole('button', { name: /^weekday/ })),
            () => expect(app().selectedCalendar).toMatchObject({ mode: 'edit', calendarIndex: 0 })],
        ['new trip', () => <TripContent />, u => u.click(screen.getByRole('button', { name: 'new trip' })),
            () => expect(app().selectedTrip).toMatchObject({ mode: 'new' })],
        ['a trip row', () => <TripContent />, u => u.click(screen.getByRole('button', { name: /Express/ })),
            () => expect(app().selectedTrip).toMatchObject({ mode: 'edit', tripIndex: 0 })],
        ['retry after a failed load', () => <LoadFailed kind="stops" />, u => u.click(screen.getByRole('button', { name: 'retry' })),
            () => expect(store.getState().loadState.stops.request).toBe(retriesBefore + 1)],
        ['another tab', () => <Navigation />, u => u.click(screen.getByRole('button', { name: 'calendar tab' })),
            () => expect(app().content).toBe('calendar')],
        ['the station planner', () => <Navigation />, u => u.click(screen.getByRole('button', { name: 'station planner' })),
            () => expect(app().isPolygonPanelOpen).toBe(true)],
        ['back to the projects', () => <Navigation />, u => u.click(screen.getByRole('button', { name: 'back to projects' })),
            () => expect(screen.getByTestId('path').textContent).toBe('/')],
    ])('%s', async (_, tab, trigger, wentOn) => {
        if (_ === 'retry after a failed load') {
            store.dispatch(LoadActions.loadStarted({ kind: 'stops', agencyId: 'a1' }));
            store.dispatch(LoadActions.loadFailed({ kind: 'stops', reason: 'offline' }));
            retriesBefore = store.getState().loadState.stops.request;
        }
        const { user, save } = render_(tab());
        await trigger(user);
        expect(screen.getByRole('dialog', { name: 'save your changes?' })).toBeTruthy();
        await user.click(answer('save'));
        expect(save).toHaveBeenCalledTimes(1);
        expect(dialog()).toBeNull();
        wentOn();
    });
});

describe('the delete dialog (same look)', () => {
    const state = (blockingTrips: string[] = []) => ({ isOpen: true, busy: false, error: null, impact: { blockingTrips, routesUpdated: [], routesDeleted: [] } });

    it('cancel (focused) and a solid danger delete on the right; its text says how many trips use it', () => {
        render(<DeleteDialog itemLabel="calendar weekday" state={state()} tripCount onConfirm={vi.fn()} onCancel={vi.fn()} />);
        const box = screen.getByRole('dialog', { name: 'delete calendar weekday?' });
        expect(within(box).getAllByRole('button').map(label)).toEqual(['cancel', 'delete']);
        expect(answer('delete').className).toContain('bg-danger');
        expect(document.activeElement).toBe(answer('cancel'));
        expect(within(box).getByText('No trips use it.')).toBeTruthy();
        expect(within(box).queryByRole('button', { name: 'Close' })).toBeNull();
        // Wraps at narrow widths instead of squeezing
        expect(answer('cancel').parentElement!.className).toContain('flex-wrap');
    });

    it('blocked: only close, with the trips that use it', () => {
        render(<DeleteDialog itemLabel="calendar weekday" state={state(['T1', 'T2'])} tripCount onConfirm={vi.fn()} onCancel={vi.fn()} />);
        const box = screen.getByRole('dialog', { name: "can't delete calendar weekday" });
        expect(within(box).getAllByRole('button').map(label)).toEqual(['close']);
        expect(within(box).getByText(/It is used by 2 trips/)).toBeTruthy();
    });
});
