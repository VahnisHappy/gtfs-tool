// @vitest-environment jsdom
/**
 * A running plan in the planner panel: progress, cancel, and everything that
 * ends it (closing, the route, the area, the settings). After that its result
 * never shows. The Worker is a stand-in the test answers for.
 */

import '../../test/dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import store from '../../store';
import {
    acceptRoute, closePlanner, editRoute, finishArea, addAreaVertex, openPlanner, setAreaCategories, setAreaPOIs, setPlannedStations,
    setPriorityCategoryIds, setRouteOptions, setStationPlanPointA, setStationPlanPointB, startArea,
} from '../../store/slices/appSlice';
import PolygonResultsPanel from '../organisms/planner/PolygonResultsPanel';
import { planDimmed } from '../../services/planner/planMethod';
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
    it('a line each: stations, the share of places within walking reach, the method; a station by its name (id)', async () => {
        const { worker } = await startPlanning();
        worker.finish();
        const list = screen.getByRole('list', { name: 'planned stations' });
        expect([...list.previousElementSibling!.children].map(line => line.textContent))
            .toEqual(['1 station', '50% of places within 500 m', 'method: Gravity-SA']);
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
