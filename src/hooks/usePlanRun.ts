import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { PlanProgress } from '../services/planProgress';
import { startPlanRun } from '../services/stationPlanWorker';
import type { PlanRunInput, PlanRunResult } from '../services/stationPlanRunner';

/** What to plan; the seed is drawn per run */
export type PlanRequest = Omit<PlanRunInput, 'seed'>;

/**
 * The planner's running plan, in a worker. A run belongs to the `request` it
 * was started with: when that changes (route, area, categories, settings) or
 * becomes null (planner closed), or on cancel or unmount, its worker is
 * terminated and its result never arrives.
 */
export function usePlanRun(request: PlanRequest | null) {
    const [running, setRunning] = useState<{ startedAt: number, progress: PlanProgress | null } | null>(null);
    const [error, setError] = useState<string | null>(null);
    const stop = useRef<(() => void) | null>(null);

    const cancel = useCallback(() => {
        stop.current?.();
        stop.current = null;
        setRunning(null);
    }, []);

    // A layout effect: the old run ends with the render that changed its request, before any later worker message
    useLayoutEffect(() => cancel, [request, cancel]);

    const start = (seed: number, onDone: (result: PlanRunResult) => void) => {
        if (!request) return;
        cancel();
        setError(null);
        const finish = () => {
            stop.current = null;
            setRunning(null);
        };
        try {
            stop.current = startPlanRun({ ...request, seed }, {
                onProgress: progress => setRunning(run => run && { ...run, progress }),
                onDone: result => { finish(); onDone(result); },
                onError: message => { finish(); setError(message); },
            });
            setRunning({ startedAt: Date.now(), progress: null });
        } catch (err) {
            console.error('Failed to start station planning:', err);
            setError('Station planning could not start in this browser.');
        }
    };

    return { running, error, start, cancel };
}
