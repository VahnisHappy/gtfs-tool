/** Web Worker around runStationPlan; started by services/stationPlanWorker.ts */

import { runStationPlan } from '../services/stationPlanRunner';
import type { PlanWorkerMessage, PlanWorkerRequest } from '../services/stationPlanWorker';

/** The worker's global scope (the app is type-checked with the page's DOM types) */
const scope = self as unknown as {
    postMessage: (message: PlanWorkerMessage) => void,
    onmessage: ((event: MessageEvent<PlanWorkerRequest>) => void) | null,
};

scope.onmessage = async ({ data: { runId, input } }) => {
    try {
        const { count, stationCount, plan, beta } = await runStationPlan(
            input, progress => scope.postMessage({ runId, type: 'progress', progress }),
        );
        scope.postMessage({
            runId, type: 'done',
            result: { count, stationCount, plan, ...(beta !== undefined ? { beta } : {}) },
        });
    } catch (err) {
        console.error('Failed to calculate stations:', err);
        scope.postMessage({ runId, type: 'error', message: err instanceof Error ? err.message : 'Station planning failed' });
    }
};
