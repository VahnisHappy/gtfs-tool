import { useEffect, useState } from 'react';
import type { ScanAreaKind } from '../../services/scanArea';
import { SCAN_CORRIDOR_METERS } from '../../services/scanArea';
import PlannerAreaStep from './PlannerAreaStep';

export type ScanStatus = 'idle' | 'loading' | 'error' | 'cancelled' | 'done';

interface Props {
    kind: ScanAreaKind;
    status: ScanStatus;
    error: string | null;
    poiCount: number;
    onRetry: () => void;
    /** Stop the running scan */
    onCancel: () => void;
    /** When the running scan started (Date.now()), for the elapsed time */
    startedAt: number | null;
    /** Drawing the custom area */
    pointCount: number;
    polygonClosed: boolean;
    onDone: () => void;
    onClear: () => void;
    /** Switch to a drawn area / back to the corridor (omit to hide the switch) */
    onUseCustomArea?: () => void;
    onUseCorridor?: () => void;
}

/** m:ss */
function formatElapsed(ms: number): string {
    const seconds = Math.max(0, Math.floor(ms / 1000));
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/** Time since `startedAt`, updated every second while it is set */
function useElapsed(startedAt: number | null): number {
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        if (startedAt === null) return;
        const tick = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(tick);
    }, [startedAt]);
    return startedAt === null ? 0 : now - startedAt;
}

const linkClass = 'rounded text-xs font-medium text-primary-ink underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-edge';

/** Planner step 2: the area POIs are fetched from, and the fetch's progress */
export default function PlannerScanStep({
    kind, status, error, poiCount, onRetry, onCancel, startedAt, pointCount, polygonClosed, onDone, onClear, onUseCustomArea, onUseCorridor,
}: Props) {
    const elapsed = useElapsed(status === 'loading' ? startedAt : null);
    return (
        <>
            {kind === 'corridor' ? (
                <p className="text-sm text-ink-soft">Scan area: {SCAN_CORRIDOR_METERS} m around the route</p>
            ) : (
                <>
                    <p className="mb-1 text-sm text-ink-soft">Scan area: custom area</p>
                    <PlannerAreaStep pointCount={pointCount} closed={polygonClosed} onDone={onDone} onClear={onClear} />
                </>
            )}

            {status === 'loading' && (
                <div className="flex items-center justify-center gap-2 py-4">
                    <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary"></div>
                    <span className="text-sm text-ink-muted">
                        searching POIs... <span className="tabular-nums">{formatElapsed(elapsed)}</span>
                    </span>
                    <button type="button" onClick={onCancel} className={linkClass}>cancel</button>
                </div>
            )}

            {status === 'error' && error && (
                <div role="alert" className="mt-2 bg-red-500/10 border border-red-500/30 rounded p-3 text-sm text-danger-ink">
                    {error}
                    <button type="button" onClick={onRetry} className={`ml-2 ${linkClass}`}>try again</button>
                </div>
            )}

            {status === 'cancelled' && (
                <p role="status" className="mt-2 text-sm text-ink-muted">
                    {error}
                    <button type="button" onClick={onRetry} className={`ml-2 ${linkClass}`}>try again</button>
                </p>
            )}

            {status === 'done' && (
                <p aria-live="polite" className="mt-1 text-xs text-ink-muted">
                    {poiCount > 0 ? `${poiCount} POI${poiCount !== 1 ? 's' : ''} found` : 'no important places found in this area'}
                </p>
            )}

            {kind === 'corridor' && onUseCustomArea && (
                <button type="button" onClick={onUseCustomArea} className={`mt-2 ${linkClass}`}>Use a custom area instead</button>
            )}
            {kind === 'custom' && onUseCorridor && (
                <button type="button" onClick={onUseCorridor} className={`mt-2 ${linkClass}`}>Use route corridor</button>
            )}
        </>
    );
}
