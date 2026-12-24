import { useEffect, useRef, useState } from 'react';
import { SCAN_TIMEOUT_MS, scanFailure } from '../services/planner/scanArea';
import type { ScanAbortReason, ScanFailure } from '../services/planner/scanArea';

export type ScanStatus = 'idle' | 'loading' | 'error' | 'cancelled' | 'done';

export type PoiScan<T> = {
    status: ScanStatus,
    /** Why the last scan failed or stopped (null while loading, done or idle) */
    failure: ScanFailure | null,
    /** When the running scan started (Date.now()), for the elapsed time; null when none runs */
    startedAt: number | null,
    /** The last successful scan's result; null while there is none for the current source */
    result: T | null,
    /** Stop the running scan */
    cancel: () => void,
    /** Run the scan of the current source again */
    retry: () => void,
};

/**
 * A POI scan of `source` (null: nothing to scan). A new source, cancel or the
 * 3-minute limit aborts the running scan; until a scan succeeds there is no
 * result, so a stopped, failed or truncated scan is never used. `runScan` must
 * honour the signal; the latest `runScan` is used without restarting the scan.
 */
export function usePoiScan<S, T>(source: S | null, runScan: (source: S, signal: AbortSignal) => Promise<T>): PoiScan<T> {
    const [request, setRequest] = useState(0);
    /** The state of the last started scan, tagged with what it scanned */
    const [run, setRun] = useState<{
        source: S | null, request: number, status: ScanStatus,
        failure: ScanFailure | null, startedAt: number | null, result: T | null,
    } | null>(null);
    const abort = useRef<AbortController | null>(null);
    const runRef = useRef(runScan);
    useEffect(() => { runRef.current = runScan; }, [runScan]);

    useEffect(() => {
        if (source === null) return;
        const controller = new AbortController();
        abort.current = controller;
        let superseded = false;
        const timer = setTimeout(() => controller.abort('timeout' satisfies ScanAbortReason), SCAN_TIMEOUT_MS);
        const base = { source, request, failure: null, result: null };
        const update = (next: Partial<NonNullable<typeof run>>) => {
            if (!superseded) setRun(prev => ({ ...base, status: 'loading', startedAt: null, ...(prev?.source === source && prev.request === request ? prev : {}), ...next }));
        };
        queueMicrotask(() => update({ status: 'loading', startedAt: Date.now() }));
        runRef.current(source, controller.signal)
            .then(value => update({ status: 'done', result: value, startedAt: null }))
            .catch(err => {
                if (superseded) return;
                const reason = controller.signal.aborted ? controller.signal.reason as ScanAbortReason : undefined;
                const failed = scanFailure(err, reason);
                if (failed.kind !== 'cancelled') console.error('POI scan failed:', err);
                update({ status: failed.kind === 'cancelled' ? 'cancelled' : 'error', failure: failed, startedAt: null });
            })
            .finally(() => clearTimeout(timer));
        return () => {
            superseded = true;
            clearTimeout(timer);
            controller.abort();
        };
    }, [source, request]);

    // Only the run of the current source and request counts; until it reports, it is loading
    const current = run !== null && source !== null && run.source === source && run.request === request ? run : null;
    const status: ScanStatus = source === null ? 'idle' : current?.status ?? 'loading';
    const failure = current?.failure ?? null;
    const startedAt = current?.startedAt ?? null;
    const result = current?.result ?? null;

    return {
        status, failure, startedAt, result,
        cancel: () => abort.current?.abort('cancelled' satisfies ScanAbortReason),
        retry: () => setRequest(n => n + 1),
    };
}
