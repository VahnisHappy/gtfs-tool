import type { ExploreStep } from '../../store/states';
import type { ScanStatus } from '../../hooks/usePoiScan';
import type { ScanFailure } from '../../services/scanArea';
import { POI_CATEGORIES } from '../../services/poiSearch';
import PlannerAreaStep from './PlannerAreaStep';
import { formatElapsed, useElapsed } from '../../hooks/useElapsed';
import type { HexClass } from '../../services/exploreHexagons';
import { HEX_ACROSS_LABEL } from '../../services/exploreHexagons';

interface Props {
    step: ExploreStep;
    pointCount: number;
    /** The explored area's POIs are loaded */
    loaded: boolean;
    /** The fetch of the explored area's POIs */
    status: ScanStatus;
    failure: ScanFailure | null;
    startedAt: number | null;
    /** Places per category in the explored area, most first */
    counts: { category: string, count: number }[];
    /** Categories shown on the map */
    shown: string[];
    /** Colour classes of the hexagon grid (places per hexagon), light to dark */
    legend: HexClass[];
    onStart: () => void;
    onDone: () => void;
    onClear: () => void;
    onSkip: () => void;
    /** Draw the explored area again (after asking, when there is a plan) */
    onRedraw: () => void;
    onCancel: () => void;
    onRetry: () => void;
    onShownChange: (categories: string[]) => void;
}

const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-accent-edge';
const linkClass = `rounded text-xs font-medium text-primary-ink underline-offset-2 hover:underline ${focusRing}`;
const buttonClass = `flex-1 rounded-md py-1.5 text-sm transition-colors ${focusRing}`;

/** Planner step "explore" (optional): draw an area and see where its places are */
export default function PlannerExploreStep({
    step, pointCount, loaded, status, failure, startedAt, counts, shown, legend,
    onStart, onDone, onClear, onSkip, onRedraw, onCancel, onRetry, onShownChange,
}: Props) {
    const elapsed = useElapsed(status === 'loading' ? startedAt : null);
    const total = counts.reduce((sum, c) => sum + c.count, 0);
    const toggle = (category: string) => onShownChange(
        shown.includes(category) ? shown.filter(c => c !== category) : [...shown, category],
    );

    if (step === 'pending' || step === 'skipped') {
        return (
            <>
                <p className="mb-2 text-xs text-ink-muted">
                    {step === 'skipped'
                        ? 'skipped'
                        : 'optional: draw an area to see where the places are before setting the route'}
                </p>
                {step === 'pending' ? (
                    <div className="flex gap-2">
                        <button type="button" onClick={onStart} className={`${buttonClass} bg-primary font-medium text-white hover:bg-primary-hover`}>
                            draw area
                        </button>
                        <button type="button" onClick={onSkip} className={`${buttonClass} border border-glass-rule text-ink-soft hover:bg-glass-hover hover:text-ink`}>
                            skip
                        </button>
                    </div>
                ) : (
                    <button type="button" onClick={onRedraw} className={linkClass}>explore an area</button>
                )}
            </>
        );
    }

    if (step === 'drawing') {
        return (
            <>
                <PlannerAreaStep pointCount={pointCount} closed={false} onDone={onDone} onClear={onClear} />
                <button type="button" onClick={onSkip} className={`mt-2 ${linkClass}`}>skip</button>
            </>
        );
    }

    // drawn: loading, failed or loaded
    return (
        <>
            {status === 'loading' && (
                <div className="flex items-center justify-center gap-2 py-4">
                    <div className="h-6 w-6 animate-spin rounded-full border-b-2 border-primary"></div>
                    <span className="text-sm text-ink-muted">
                        loading places... <span className="tabular-nums">{formatElapsed(elapsed)}</span>
                    </span>
                    <button type="button" onClick={onCancel} className={linkClass}>cancel</button>
                </div>
            )}

            {(status === 'error' || status === 'cancelled') && failure && (
                <div role={status === 'error' ? 'alert' : 'status'} className={status === 'error'
                    ? 'rounded border border-red-500/30 bg-red-500/10 p-3 text-sm text-danger-ink'
                    : 'text-sm text-ink-muted'}
                >
                    {failure.kind === 'truncated' ? 'too many places to load completely; draw a smaller area' : failure.message}
                    <span className="ml-2 inline-flex gap-2">
                        {failure.kind !== 'truncated' && <button type="button" onClick={onRetry} className={linkClass}>try again</button>}
                        <button type="button" onClick={onClear} className={linkClass}>
                            {failure.kind === 'truncated' ? 'draw a smaller area' : 'redraw'}
                        </button>
                        <button type="button" onClick={onSkip} className={linkClass}>skip</button>
                    </span>
                </div>
            )}

            {loaded && (
                <>
                    <p aria-live="polite" className="mb-2 text-xs text-ink-muted">
                        {total > 0
                            ? `${total} place${total !== 1 ? 's' : ''} in the area · shown on the map:`
                            : 'no important places found in this area'}
                    </p>
                    {counts.length > 0 && (
                        <ul aria-label="categories on the map" className="mb-2 flex flex-wrap gap-1.5">
                            {counts.map(({ category, count }) => {
                                const cat = POI_CATEGORIES.find(c => c.id === category);
                                const on = shown.includes(category);
                                return (
                                    <li key={category}>
                                        <button
                                            type="button"
                                            aria-pressed={on}
                                            onClick={() => toggle(category)}
                                            className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors ${focusRing} ${on
                                                ? 'border-primary bg-field font-medium text-ink'
                                                : 'border-dashed border-glass-rule text-ink-muted hover:bg-glass-hover'}`}
                                        >
                                            <svg aria-hidden="true" viewBox="0 0 10 10" className="size-2.5 shrink-0">
                                                <circle cx="5" cy="5" r="4.5" fill={on ? cat?.color ?? '#999999' : 'none'} stroke={cat?.color ?? '#999999'} />
                                            </svg>
                                            {cat?.label ?? category}
                                            <span className="tabular-nums text-ink-muted">{count}</span>
                                        </button>
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                    {legend.length > 0 && (
                        <figure className="mb-2">
                            <ul aria-label="colour classes" className="flex gap-1">
                                {legend.map(c => (
                                    <li key={c.max} className="flex flex-1 flex-col items-center gap-0.5">
                                        <svg aria-hidden="true" viewBox="0 0 20 8" preserveAspectRatio="none" className="h-2 w-full rounded-sm">
                                            <rect width="20" height="8" fill={c.color} />
                                        </svg>
                                        <span className="text-[10px] tabular-nums text-ink-muted">
                                            {c.min === c.max ? c.min : `${c.min}–${c.max}`}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                            <figcaption className="mt-0.5 text-[10px] text-ink-muted">places per hexagon ({HEX_ACROSS_LABEL})</figcaption>
                        </figure>
                    )}
                    <button type="button" onClick={onRedraw} className={linkClass}>redraw area</button>
                </>
            )}
        </>
    );
}
