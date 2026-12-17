/**
 * Runs a station plan in a Web Worker (workers/stationPlan.worker.ts), so the
 * page stays responsive. The worker calls the same runStationPlan as the batch
 * scripts: the same seed and inputs give the same plan.
 *
 * One worker per run, terminated when the run ends or is cancelled. Every
 * message carries its run's id; once a run has ended, nothing is reported.
 */

import type { PlanProgress } from './planProgress';
import type { PlanRunInput, PlanRunResult } from './stationPlanRunner';

export type PlanWorkerRequest = { runId: number, input: PlanRunInput };

export type PlanWorkerMessage = { runId: number } & (
    | { type: 'progress', progress: PlanProgress }
    /** The result without `input` and `route`: the page has them */
    | { type: 'done', result: Omit<PlanRunResult, 'input' | 'route'> }
    | { type: 'error', message: string }
);

/** The parts of Worker a run uses */
export type PlanWorker = Pick<Worker, 'postMessage' | 'terminate' | 'onmessage' | 'onerror'>;

export type PlanRunHandlers = {
    onProgress: (progress: PlanProgress) => void,
    onDone: (result: PlanRunResult) => void,
    onError: (message: string) => void,
};

const createPlanWorker = (): PlanWorker =>
    new Worker(new URL('../workers/stationPlan.worker.ts', import.meta.url), { type: 'module' });

let lastRunId = 0;

/** Start a plan; returns its cancel (safe to call at any time, also after the run ended) */
export function startPlanRun(
    input: PlanRunInput, handlers: PlanRunHandlers, createWorker: () => PlanWorker = createPlanWorker,
): () => void {
    const runId = ++lastRunId;
    const worker = createWorker();
    let ended = false;
    const end = () => {
        ended = true;
        worker.terminate();
    };

    worker.onmessage = ({ data }: MessageEvent<PlanWorkerMessage>) => {
        if (ended || data.runId !== runId) return;
        if (data.type === 'progress') {
            handlers.onProgress(data.progress);
            return;
        }
        end();
        if (data.type === 'done') handlers.onDone({ ...data.result, input, route: input.route });
        else handlers.onError(data.message);
    };
    // The worker script couldn't load, or failed outside a run
    worker.onerror = event => {
        if (ended) return;
        console.error('Station planning worker failed:', event);
        end();
        handlers.onError('Station planning stopped unexpectedly. Try again.');
    };
    worker.postMessage({ runId, input } satisfies PlanWorkerRequest);
    return end;
}
