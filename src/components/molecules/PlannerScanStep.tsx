import { useState } from 'react';
import type { ScanAreaKind } from '../../services/scanArea';
import { SCAN_CORRIDOR_METERS } from '../../services/scanArea';
import PlannerAreaStep from './PlannerAreaStep';

import type { ScanStatus } from '../../hooks/usePoiScan';
import { formatElapsed, useElapsed } from '../../hooks/useElapsed';

interface Props {
    kind: ScanAreaKind;
    /** The custom area is the explored area (nothing to draw) */
    customFromExplore?: boolean;
    /** The POIs were taken from the explored area instead of fetched */
    reused?: boolean;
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
    /** Use the explored area as the custom area (omit when there is none) */
    onUseExploredArea?: () => void;
    /** Draw a new custom area / back to the corridor (omit to hide the switch) */
    onDrawArea?: () => void;
    onUseCorridor?: () => void;
}

const linkClass = 'rounded text-xs font-medium text-primary-ink underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-edge';

/** Planner step 3: the area POIs are fetched from, and the fetch's progress */
export default function PlannerScanStep({
    kind, customFromExplore = false, reused = false, status, error, poiCount, onRetry, onCancel, startedAt,
    pointCount, polygonClosed, onDone, onClear, onUseExploredArea, onDrawArea, onUseCorridor,
}: Props) {
    const elapsed = useElapsed(status === 'loading' ? startedAt : null);
    // "use a custom area instead" with an explored area: choose it or draw a new one
    const [choosingArea, setChoosingArea] = useState(false);
    const handleUseCustomArea = () => {
        if (onUseExploredArea) setChoosingArea(true);
        else onDrawArea?.();
    };
    const choose = (pick: (() => void) | undefined) => {
        setChoosingArea(false);
        pick?.();
    };
    return (
        <>
            {kind === 'corridor' ? (
                <p className="text-sm text-ink-soft">scan area: {SCAN_CORRIDOR_METERS} m around the route</p>
            ) : (
                customFromExplore ? (
                    <p className="text-sm text-ink-soft">scan area: the explored area</p>
                ) : (
                    <>
                        <p className="mb-1 text-sm text-ink-soft">scan area: custom area</p>
                        <PlannerAreaStep pointCount={pointCount} closed={polygonClosed} onDone={onDone} onClear={onClear} />
                    </>
                )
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
                    {reused && ' · taken from the explored area'}
                </p>
            )}

            {kind === 'corridor' && onDrawArea && !choosingArea && (
                <button type="button" onClick={handleUseCustomArea} className={`mt-2 ${linkClass}`}>use a custom area instead</button>
            )}
            {kind === 'corridor' && choosingArea && (
                <div role="group" aria-label="custom area" className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                    {onUseExploredArea && (
                        <button type="button" onClick={() => choose(onUseExploredArea)} className={linkClass}>use the explored area</button>
                    )}
                    <button type="button" onClick={() => choose(onDrawArea)} className={linkClass}>draw a new area</button>
                    <button type="button" onClick={() => setChoosingArea(false)} className={linkClass}>keep the corridor</button>
                </div>
            )}
            {kind === 'custom' && (
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                    {customFromExplore && onDrawArea && (
                        <button type="button" onClick={onDrawArea} className={linkClass}>draw a new area</button>
                    )}
                    {onUseCorridor && (
                        <button type="button" onClick={onUseCorridor} className={linkClass}>use the route corridor</button>
                    )}
                </div>
            )}
        </>
    );
}
