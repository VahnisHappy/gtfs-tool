// @vitest-environment jsdom
/**
 * A running plan in the planner panel: progress, cancel, and everything that
 * ends it (closing, the route, the area, the settings). After that its result
 * never shows. The Worker is a stand-in the test answers for.
 */

import '../../test/dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import store from '../../store';
import {
    acceptRoute, closePlanner, editRoute, finishArea, addAreaVertex, openPlanner, setAreaCategories, setAreaPOIs, setPlannedStations,
    setPriorityCategoryIds, setRouteOptions, setStationPlanPointA, setStationPlanPointB, startArea,
} from '../../store/slices/appSlice';
import PolygonResultsPanel from '../organisms/planner/PolygonResultsPanel';
import { planDimmed, planReady } from '../../services/planner/planMethod';
import { userMovedMapAt } from '../../services/mapFocus';
import MapActions from '../../store/slices/mapSlice';
import type { POI } from '../../types';

vi.mock('../../services/planner/routeSuggestion', () => ({
    suggestRoutes: vi.fn(() => new Promise(() => {})),
    routeThrough: vi.fn(() => new Promise(() => {})),
}));

class FakeWorker {
    static all: FakeWorker[] = [];
    onmessage: ((event: { data: unknown }) => void) | null = null;
    onerror = null;
    terminate = vi.fn();
    postMessage = vi.fn();
    constructor() { FakeWorker.all.push(this); }
    get request() { return this.postMessage.mock.calls[0][0]; }
    send(message: object) { act(() => this.onmessage!({ data: { runId: this.request.runId, ...message } })); }
    finish() {
        const station = { position: { lat: 60.18, lng: 24.94 }, index: 1, nearbyPOIs: [] };
        const diagnostics = { methodRequested: 'gravity-sa', methodUsed: 'gravity-sa+fill', seed: 42, objective: 'accessibility' };
        this.send({ type: 'done', result: { count: null, stationCount: 1, plan: { stations: [station], diagnostics } } });
    }
}

const A = { lat: 60.17, lng: 24.94 };
const B = { lat: 60.19, lng: 24.94 };
const pois: POI[] = ['food', 'education'].map((categoryLabel, i) => (
    { id: String(i), name: categoryLabel, categoryLabel, coordinates: [24.941, 60.175 + i * 0.005], weight: 1 }
));
const stations = () => store.getState().appState.plannedStations;

/** The planner with an area, its places and an accepted route; then "plan" */
async function startPlanning() {
    store.dispatch(openPlanner());
    store.dispatch(startArea());
    for (const [lat, lng] of [[60.16, 24.92], [60.2, 24.92], [60.2, 24.96], [60.16, 24.96]]) store.dispatch(addAreaVertex({ lat, lng }));
    store.dispatch(finishArea());
    store.dispatch(setAreaPOIs(pois));
    store.dispatch(setStationPlanPointA(A));
    store.dispatch(setStationPlanPointB(B));
    store.dispatch(setRouteOptions([{ path: [A, B], distanceM: 2200, durationS: 300 }]));
    store.dispatch(acceptRoute());
    const user = userEvent.setup();
    render(<Provider store={store}><PolygonResultsPanel /></Provider>);
    await user.click(screen.getByRole('button', { name: 'plan (2 POIs)' }));
    expect(FakeWorker.all).toHaveLength(1);
    return { user, worker: FakeWorker.all[0] };
}

beforeEach(() => {
    FakeWorker.all = [];
    vi.stubGlobal('Worker', FakeWorker);
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
    cleanup();
    store.dispatch(closePlanner());
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

describe('a running plan', () => {
    it('shows its step and elapsed time, then the stations', async () => {
        const { worker } = await startPlanning();
        expect(worker.request.input).toMatchObject({ minStopSpacing: 150, gravityRadius: 700, method: 'gravity-sa', customStationCount: null });
        screen.getByText('getting ready…');
        screen.getByText('0:00');
        worker.send({ type: 'progress', progress: { step: 'testing', stations: 5, run: 3, runs: 3 } });
        screen.getByText('choosing the best stations…');
        worker.finish();
        expect(stations()).toHaveLength(1);
        expect(screen.queryByRole('button', { name: 'cancel' })).toBeNull();
        expect(worker.terminate).toHaveBeenCalled();
    });

    it('cancel stops it; planning again works and the old result is ignored', async () => {
        const { user, worker } = await startPlanning();
        await user.click(screen.getByRole('button', { name: 'cancel' }));
        expect(worker.terminate).toHaveBeenCalled();
        await user.click(screen.getByRole('button', { name: 'plan (2 POIs)' }));
        worker.finish();
        expect(stations()).toEqual([]);
        screen.getByText('getting ready…'); // the new run goes on
        FakeWorker.all[1].finish();
        expect(stations()).toHaveLength(1);
    });

    it.each([
        ['closing the planner', () => store.dispatch(closePlanner())],
        ['a new route end', () => store.dispatch(setStationPlanPointB({ lat: 60.195, lng: 24.94 }))],
        ['editing the route', () => store.dispatch(editRoute())],
        ['redrawing the area', () => store.dispatch(startArea())],
        ['other categories', () => store.dispatch(setAreaCategories(['food']))],
        ['a priority category', () => store.dispatch(setPriorityCategoryIds(['food']))],
    ])('%s stops it', async (_, change) => {
        const { worker } = await startPlanning();
        act(() => { change(); });
        expect(worker.terminate).toHaveBeenCalled();
        worker.finish();
        expect(stations()).toEqual([]);
    });

    it('a changed setting stops it', async () => {
        const { user, worker } = await startPlanning();
        await user.type(screen.getByPlaceholderText('number of stations'), '7');
        expect(worker.terminate).toHaveBeenCalled();
        worker.finish();
        expect(stations()).toEqual([]);

        await user.click(screen.getByRole('button', { name: 'plan (2 POIs)' }));
        expect(FakeWorker.all[1].request.input.customStationCount).toBe(7);
        await user.click(screen.getByRole('button', { name: 'Grid-SA' }));
        expect(FakeWorker.all[1].terminate).toHaveBeenCalled();
    });

    it('leaving the editor stops it', async () => {
        const { worker } = await startPlanning();
        cleanup();
        expect(worker.terminate).toHaveBeenCalled();
    });

    it('a failed plan shows why, and an earlier plan can\'t be saved while a new one runs', async () => {
        const { user, worker } = await startPlanning();
        worker.send({ type: 'error', message: 'no distances' });
        expect(screen.getByRole('alert').textContent).toBe('no distances');
        act(() => { store.dispatch(setPlannedStations([{ position: A, index: 1, nearbyPOIs: [] }])); });
        const save = () => screen.getByRole<HTMLButtonElement>('button', { name: 'save stops & route' });
        expect(save().disabled).toBe(false);
        await user.click(screen.getByRole('button', { name: 'plan (2 POIs)' }));
        expect(save().disabled).toBe(true);
    });

    it('screen readers hear the stage, not the count', async () => {
        const { worker } = await startPlanning();
        const status = () => screen.getAllByRole('status').map(s => s.textContent);
        expect(status()).toContain('getting ready');
        worker.send({ type: 'progress', progress: { step: 'distances', done: 8, total: 21 } });
        screen.getByText('measuring walking distances… 38%');
        expect(status()).toContain('measuring walking distances');
        expect(status().join(' ')).not.toContain('%');
    });

    it('a new plan dims the plan it replaces after a moment; cancel or an error brings it back', async () => {
        const { user, worker } = await startPlanning();
        await user.click(screen.getByRole('button', { name: 'cancel' }));
        act(() => { store.dispatch(setPlannedStations([{ position: A, index: 1, nearbyPOIs: [] }])); });
        const results = () => screen.getByRole('list', { name: 'planned stations' }).parentElement!;
        const wait = (ms: number) => act(() => new Promise(resolve => setTimeout(resolve, ms)));

        await user.click(screen.getByRole('button', { name: 'plan (2 POIs)' }));
        expect(results().className).not.toContain('opacity-40'); // not at once: a quick plan never flickers
        await wait(350);
        expect(results().className).toContain('opacity-40');
        expect(planDimmed.get()).toBe(true);
        await user.click(screen.getByRole('button', { name: 'cancel' }));
        expect(results().className).not.toContain('opacity-40');
        expect(planDimmed.get()).toBeNull();

        await user.click(screen.getByRole('button', { name: 'plan (2 POIs)' }));
        await wait(350);
        expect(planDimmed.get()).toBe(true);
        FakeWorker.all[2].send({ type: 'error', message: 'no distances' });
        expect(results().className).not.toContain('opacity-40');
        expect(planDimmed.get()).toBeNull();
        expect(worker.terminate).toHaveBeenCalled();
    });
});

describe('the results', () => {
    it('"N stations ready" in large text, the share of places, the method, stop naming, "also save route", save and clear, then the stations', async () => {
        const { worker } = await startPlanning();
        worker.finish();
        const heading = screen.getByRole('heading', { name: '1 station ready' });
        expect(heading.className).toContain('text-lg');
        const after = (el: Element, n: number): Element[] => n === 0 || !el.nextElementSibling ? [] : [el.nextElementSibling, ...after(el.nextElementSibling, n - 1)];
        const [coverage, method, naming, saveRoute, save, list] = after(heading, 6);
        expect([coverage.textContent, method.textContent]).toEqual(['50% of places within 500 m', 'method: Gravity-SA']);
        // What decides what is saved comes before the save button
        expect(naming.contains(screen.getByLabelText('ID prefix'))).toBe(true);
        expect(saveRoute.contains(screen.getByRole('checkbox', { name: 'also save route' }))).toBe(true);
        expect([...save.querySelectorAll('button')].map(b => b.textContent)).toEqual(['save stops & route', 'clear']);
        expect(list).toBe(screen.getByRole('list', { name: 'planned stations' }));
        expect(list.querySelector('span.truncate')?.textContent).toBe('station 1 (station_001)');
        expect(/[·•]/.test(list.parentElement!.textContent!)).toBe(false);
    });

    it('"why these stations?" says, a line each, the method by its UI name and the random seed stored with the result; not the objective', async () => {
        const { user, worker } = await startPlanning();
        worker.finish();
        await user.click(screen.getByRole('button', { name: 'why these stations?' }));
        const lines = [...screen.getByText('random seed: 42').parentElement!.children].map(line => line.textContent);
        expect(lines.slice(0, 2)).toEqual(['method: Gravity-SA (topped up with evenly spaced candidates)', 'random seed: 42']);
        expect(lines.join(' ')).not.toMatch(/[·•]|requested|objective|accessibility/);
    });
});

describe('when a plan is ready', () => {
    const scrolls = () => vi.mocked(Element.prototype.scrollIntoView).mock.contexts as Element[];
    const heading = () => screen.getByRole('heading', { name: '1 station ready' });
    const announced = () => screen.getAllByRole('status').map(s => s.textContent).includes('1 station ready');
    const viewResults = () => screen.queryByRole('button', { name: 'view results' });
    const bounds = () => store.getState().mapState.bounds;
    const hidden = (value: boolean) => Object.defineProperty(document, 'hidden', { configurable: true, get: () => value });
    beforeEach(() => {
        vi.spyOn(Element.prototype, 'scrollIntoView');
        planReady.set(null);
        userMovedMapAt.set(null);
        store.dispatch(MapActions.actions.setBound([0, 0, 0, 0]));
    });
    afterEach(() => { hidden(false); document.title = 'GTFS editor'; });

    it('scrolls the panel to the heading, announces it, fits the map to the route and stations, and moves focus there from "plan"', async () => {
        const { worker } = await startPlanning();
        expect(document.activeElement?.textContent).toBe('planning...');
        worker.finish();
        expect(scrolls()).toEqual([heading()]);
        // Reduced motion (the test default): a jump, not a smooth scroll
        expect(vi.mocked(Element.prototype.scrollIntoView).mock.calls[0][0]).toEqual({ block: 'start', behavior: 'auto' });
        expect(announced()).toBe(true);
        expect(document.activeElement).toBe(heading());
        // The route A → B and the station, clear of both panels (MapDisplay pads by them)
        expect(bounds()).toEqual([24.94, 60.17, 24.94, 60.19]);
        expect(viewResults()).toBeNull();
        // Nothing else: no dialog, no saving
        expect(screen.queryByRole('dialog')).toBeNull();
        expect(screen.queryByText(/saved/)).toBeNull();
        // The stations are shown in order on the map for this finish
        expect(planReady.get()).toEqual({ stations: stations(), finish: expect.any(Number), viewResults: false });
    });

    it('with motion, scrolls smoothly', async () => {
        vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: false } as MediaQueryList);
        const { worker } = await startPlanning();
        worker.finish();
        expect(vi.mocked(Element.prototype.scrollIntoView).mock.calls[0][0]).toEqual({ block: 'start', behavior: 'smooth' });
    });

    it('leaves focus where the user put it when that is not "plan" or "cancel"', async () => {
        const { worker } = await startPlanning();
        const close = screen.getByRole('button', { name: 'Close station planner' });
        close.focus();
        worker.finish();
        expect(document.activeElement).toBe(close);
        expect(scrolls()).toEqual([heading()]);
    });

    it('re-planning takes the last feedback away while it runs and gives it again when it finishes', async () => {
        const { user, worker } = await startPlanning();
        worker.finish();
        const first = planReady.get()!.finish;
        await user.click(screen.getByRole('button', { name: 'plan (2 POIs)' }));
        expect(announced()).toBe(false);
        expect(planReady.get()).toBeNull();
        FakeWorker.all[1].finish();
        expect(announced()).toBe(true);
        expect(scrolls()).toHaveLength(2);
        expect(planReady.get()!.finish).toBe(first + 1);
        // The 40% fade of the replaced plan is gone
        expect(screen.getByRole('list', { name: 'planned stations' }).parentElement!.className).not.toContain('opacity-40');
    });

    it('a cancelled or failed plan gives none of it', async () => {
        const { user, worker } = await startPlanning();
        hidden(true);
        await user.click(screen.getByRole('button', { name: 'cancel' }));
        await user.click(screen.getByRole('button', { name: 'plan (2 POIs)' }));
        FakeWorker.all[1].send({ type: 'error', message: 'no distances' });
        worker.finish(); // a cancelled run's result is ignored
        expect(scrolls()).toEqual([]);
        expect(announced()).toBe(false);
        expect(bounds()).toEqual([0, 0, 0, 0]);
        expect(document.title).toBe('GTFS editor');
        expect(planReady.get()).toBeNull();
        expect(viewResults()).toBeNull();
    });

    it('in a hidden tab, the page title says so until the tab is back', async () => {
        const { worker } = await startPlanning();
        hidden(true);
        worker.finish();
        expect(document.title).toBe('1 station ready');
        hidden(false);
        act(() => { document.dispatchEvent(new Event('visibilitychange')); });
        expect(document.title).toBe('GTFS editor');
    });

    it('when the user scrolled or typed in the panel in the last 2 s: no scroll, a "view results" button at the bottom instead', async () => {
        const now = vi.spyOn(Date, 'now');
        const { user, worker } = await startPlanning();
        const panel = screen.getByRole('complementary', { name: 'Station planner' });
        now.mockReturnValue(10_000);
        fireEvent.wheel(panel.querySelector('[data-plan-controls]')!);
        now.mockReturnValue(11_500);
        worker.finish();
        expect(scrolls()).toEqual([]);
        expect(announced()).toBe(true);
        await user.click(viewResults()!);
        expect(scrolls()).toEqual([heading()]);
        expect(document.activeElement).toBe(heading());
        expect(viewResults()).toBeNull();

        // Typing counts the same; an older one doesn't
        await user.click(screen.getByRole('button', { name: 'plan (2 POIs)' }));
        fireEvent.keyDown(screen.getByLabelText('ID prefix'), { key: 'a' });
        now.mockReturnValue(12_000);
        FakeWorker.all[1].finish();
        expect(viewResults()).not.toBeNull();
        await user.click(screen.getByRole('button', { name: 'plan (2 POIs)' }));
        now.mockReturnValue(20_000);
        FakeWorker.all[2].finish();
        expect(viewResults()).toBeNull();
        expect(scrolls()).toHaveLength(2);
    });

    it('does not move the map when the user moved it while the plan ran', async () => {
        const { worker } = await startPlanning();
        userMovedMapAt.set(Date.now() + 1);
        worker.finish();
        expect(bounds()).toEqual([0, 0, 0, 0]);
        // The rest of the feedback still comes
        expect(scrolls()).toEqual([heading()]);
    });
});
