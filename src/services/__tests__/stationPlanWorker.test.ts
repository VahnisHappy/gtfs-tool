/**
 * Planning in the worker: the same seed and inputs give the same result as on
 * the main thread, and nothing arrives from a cancelled or older run. The real
 * worker module runs here behind a stand-in Worker that copies every message
 * (structuredClone), as a browser does. No OSRM: fetch is a synthetic network.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlanRoute, Point, POI } from '../../types';
import { haversine } from '../../factory';
import { APP_PLAN_SETTINGS } from '../../constants/plannerMethod';
import { buildComparisonExport, runStationPlan } from '../stationPlanRunner';
import type { PlanRunInput, PlanRunResult } from '../stationPlanRunner';
import type { PlanProgress } from '../planProgress';
import { planProgressLabel, planProgressStage } from '../planProgress';
import { startPlanRun } from '../stationPlanWorker';
import type { PlanWorker, PlanWorkerMessage } from '../stationPlanWorker';
import { clearWalkingDistanceCache } from '../walkingDistanceMatrix';

const path: Point[] = [{ lat: 60.17, lng: 24.94 }, { lat: 60.185, lng: 24.95 }, { lat: 60.2, lng: 24.94 }];
const route: PlanRoute = { path, source: 'adjusted', viaPoints: [path[1]], imported: null };
/** 90 POIs scattered around the route, the same every time */
const pois: POI[] = Array.from({ length: 90 }, (_, i) => ({
    id: String(i), name: `poi ${i}`, categoryLabel: ['food', 'education', 'healthcare'][i % 3],
    coordinates: [24.938 + ((i * 37) % 100) * 0.00014, 60.169 + ((i * 61) % 100) * 0.00032],
    weight: 1 + (i % 3),
}));

function input(overrides: Partial<PlanRunInput> = {}): PlanRunInput {
    return {
        route, pois, method: 'gravity-sa', priorityCategories: ['food'], allCategories: ['food', 'education', 'healthcare'],
        seed: 1234, customStationCount: null, ...APP_PLAN_SETTINGS, ...overrides,
    };
}

/** An OSRM /table answer: 1.2 × the straight line plus a small pair-dependent detour */
async function osrmTable(url: string) {
    const coords = url.split('/foot/')[1].split('?')[0].split(';').map(c => { const [lng, lat] = c.split(',').map(Number); return { lat, lng }; });
    const sources = new URL(url).searchParams.get('sources')!.split(';').map(Number);
    const destinations = new URL(url).searchParams.get('destinations')!.split(';').map(Number);
    const distances = sources.map(s => destinations.map(d => haversine(coords[s], coords[d]) * 1.2 + ((coords[d].lng * 1e6) % 7)));
    return new Response(JSON.stringify({ code: 'Ok', distances }));
}

/** Runs workers/stationPlan.worker.ts behind copied, asynchronous messages */
class ThreadlessWorker implements PlanWorker {
    onmessage: Worker['onmessage'] = null;
    onerror: Worker['onerror'] = null;
    terminated = false;
    private ready: Promise<{ onmessage: (event: { data: unknown }) => void }>;
    constructor() {
        const scope = {
            onmessage: null as never,
            postMessage: (data: unknown) => {
                const copy = structuredClone(data);
                setTimeout(() => { if (!this.terminated) this.onmessage?.call(this as never, { data: copy } as MessageEvent); });
            },
        };
        vi.stubGlobal('self', scope);
        vi.resetModules(); // a worker has its own copy of every module (and its caches)
        this.ready = import('../../workers/stationPlan.worker').then(() => scope);
    }
    postMessage(data: unknown) {
        const copy = structuredClone(data);
        void this.ready.then(scope => scope.onmessage({ data: copy }));
    }
    terminate() { this.terminated = true; }
}

const inWorker = (runInput: PlanRunInput, onProgress: (p: PlanProgress) => void = () => {}) =>
    new Promise<PlanRunResult>((resolve, reject) => {
        startPlanRun(runInput, { onProgress, onDone: resolve, onError: message => reject(new Error(message)) }, () => new ThreadlessWorker());
    });

beforeEach(async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn(osrmTable));
    vi.stubEnv('VITE_OSRM_INTER_CHUNK_PAUSE_MS', '0');
    await clearWalkingDistanceCache();
});
afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
});

describe('worker and main thread give the same plan', () => {
    it.each([
        ['Gravity-SA, auto count', input()],
        ['Grid-SA, auto count', input({ method: 'grid-sa', seed: 99 })],
        ['Gravity-SA, 6 stations', input({ customStationCount: 6 })],
        ['Grid-SA, 6 stations', input({ method: 'grid-sa', customStationCount: 6, priorityCategories: [] })],
    ])('%s', async (_, runInput) => {
        const direct = await runStationPlan(runInput);
        const worker = await inWorker(runInput);
        expect(direct.plan.stations.length).toBeGreaterThan(1);
        expect(direct.plan.diagnostics.fallbackCellCount).toBe(0); // the distances came from the network
        expect(worker).toEqual(direct);
        // The exported file too, to the last digit
        expect(JSON.stringify(buildComparisonExport(worker, runInput.method, { withInputs: true })))
            .toBe(JSON.stringify(buildComparisonExport(direct, runInput.method, { withInputs: true })));
        // The page keeps its own route and inputs, not copies
        expect(worker.route).toBe(runInput.route);
        expect(worker.input).toBe(runInput);
    }, 30_000);

    it('reporting progress does not change the plan', async () => {
        const silent = await runStationPlan(input());
        const steps: PlanProgress[] = [];
        expect(await runStationPlan(input(), p => steps.push(p))).toEqual(silent);
        expect(steps.length).toBeGreaterThan(3);
    }, 30_000);

    it('reports distances, then every count it tests, then the refinement', async () => {
        const steps: PlanProgress[] = [];
        const { count } = await inWorker(input(), p => steps.push(p));
        const distances = steps.filter(s => s.step === 'distances');
        expect(distances[0].done).toBe(0);
        expect(distances.at(-1)!.done).toBe(distances[0].total);
        expect(steps.filter(s => s.step === 'testing')).toHaveLength(count!.scores.length * 3);
        expect(steps.at(-1)).toEqual({ step: 'refining', stations: count!.optimalP });
    }, 30_000);

    it('a failed plan reports its reason', async () => {
        await expect(inWorker(input({ route: { ...route, path: [path[0]] } }))).rejects.toThrow('no usable shape');
    });
});

describe('cancelled and older runs', () => {
    const fakeWorker = () => ({ postMessage: vi.fn(), terminate: vi.fn(), onmessage: null, onerror: null }) as unknown as PlanWorker & { terminate: ReturnType<typeof vi.fn> };
    const handlers = () => ({ onProgress: vi.fn(), onDone: vi.fn(), onError: vi.fn() });
    const send = (worker: PlanWorker, data: unknown) => worker.onmessage!.call(worker as never, { data } as MessageEvent<PlanWorkerMessage>);
    const runIdOf = (worker: PlanWorker) => vi.mocked(worker.postMessage).mock.calls[0][0].runId as number;
    const done = (runId: number) => ({ runId, type: 'done', result: { count: null, stationCount: 0, plan: {} } });

    it('cancel terminates the worker, and a message already on its way is ignored', () => {
        const worker = fakeWorker();
        const h = handlers();
        const cancel = startPlanRun(input(), h, () => worker);
        cancel();
        expect(worker.terminate).toHaveBeenCalled();
        send(worker, done(runIdOf(worker)));
        send(worker, { runId: runIdOf(worker), type: 'progress', progress: { step: 'refining', stations: 1 } });
        send(worker, { runId: runIdOf(worker), type: 'error', message: 'late' });
        for (const handler of Object.values(h)) expect(handler).not.toHaveBeenCalled();
    });

    it('a result with another run\'s id is ignored; its own ends the run', () => {
        const [first, second] = [fakeWorker(), fakeWorker()];
        const h = handlers();
        startPlanRun(input(), handlers(), () => first);
        startPlanRun(input(), h, () => second);
        expect(runIdOf(second)).toBeGreaterThan(runIdOf(first));
        send(second, done(runIdOf(first)));
        expect(h.onDone).not.toHaveBeenCalled();
        send(second, done(runIdOf(second)));
        expect(h.onDone).toHaveBeenCalledOnce();
        expect(second.terminate).toHaveBeenCalled();
    });
});

it('progress lines: the stage, and the share of walking distances rounded down', () => {
    expect(planProgressLabel(null)).toBe('getting ready…');
    expect(planProgressLabel({ step: 'distances', done: 0, total: 21 })).toBe('measuring walking distances… 0%');
    expect(planProgressLabel({ step: 'distances', done: 8, total: 21 })).toBe('measuring walking distances… 38%');
    expect(planProgressLabel({ step: 'distances', done: 199, total: 200 })).toBe('measuring walking distances… 99%');
    expect(planProgressLabel({ step: 'distances', done: 21, total: 21 })).toBe('measuring walking distances… 100%');
    for (const progress of [
        { step: 'testing', stations: 5, run: 2, runs: 3 },
        { step: 'refining', stations: 5 },
        { step: 'placing', stations: 1 },
    ] as const) expect(planProgressLabel(progress)).toBe('choosing the best stations…');
    expect(planProgressStage(null)).toBe('getting ready');
    expect(planProgressStage({ step: 'distances', done: 8, total: 21 })).toBe('measuring walking distances');
    expect(planProgressStage({ step: 'placing', stations: 3 })).toBe('choosing the best stations');
});
