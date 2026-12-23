import type { AreaStep } from '../../store/states';
import type { ScanStatus } from '../../hooks/usePoiScan';
import type { ScanFailure } from '../../services/scanArea';
import { poiCategoryColor, poiCategoryLabel } from '../../services/poiCategories';
import PlannerAreaStep from './PlannerAreaStep';
import ScanProgress from './ScanProgress';
import StatusIcon from '../atoms/StatusIcon';

interface Props {
    step: AreaStep;
    pointCount: number;
    /** The area's POIs are loaded (complete) */
    loaded: boolean;
    /** The area's POI scan */
    status: ScanStatus;
    failure: ScanFailure | null;
    startedAt: number | null;
    /** Places per category in the area, most first */
    counts: { category: string, count: number }[];
    /** The categories that count */
    selected: string[];
    /** Categories marked as priority (star) */
    priority: string[];
    /** Dark theme: the categories' dark colors */
    dark: boolean;
    /** Start drawing (the first time) */
    onDraw: () => void;
    /** Finish the area and scan its POIs */
    onScan: () => void;
    /** Clear the corners while drawing */
    onClearCorners: () => void;
    /** Draw the area again (clears its POIs and everything after; asks first when there is any) */
    onRedraw: () => void;
    onCancel: () => void;
    onRetry: () => void;
    onSelectedChange: (categories: string[]) => void;
    onTogglePriority: (category: string) => void;
}

const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-focus';
const linkClass = `rounded text-xs font-medium text-primary-ink underline-offset-2 hover:underline ${focusRing}`;

function StarIcon({ filled }: { filled: boolean }) {
    return (
        <svg aria-hidden="true" viewBox="0 0 256 256" fill="currentColor" className="size-3.5">
            {filled
                ? <path d="M234.29,114.85l-45,38.83L203,211.75a16.4,16.4,0,0,1-24.5,17.82L128,198.49,77.47,229.57A16.4,16.4,0,0,1,53,211.75l13.76-58.07-45-38.83A16.46,16.46,0,0,1,31.08,86l59-4.76,22.76-55.08a16.36,16.36,0,0,1,30.27,0l22.75,55.08,59,4.76a16.46,16.46,0,0,1,9.37,28.86Z" />
                : <path d="M239.18,97.26A16.38,16.38,0,0,0,224.92,86l-59-4.76L143.14,26.15a16.36,16.36,0,0,0-30.27,0L90.11,81.23,31.08,86a16.46,16.46,0,0,0-9.37,28.86l45,38.83L53,211.75a16.38,16.38,0,0,0,24.5,17.82L128,198.49l50.53,31.08A16.4,16.4,0,0,0,203,211.75l-13.76-58.07,45-38.83A16.43,16.43,0,0,0,239.18,97.26Zm-15.34,5.47-48.7,42a8,8,0,0,0-2.56,7.91l14.88,62.8a.37.37,0,0,1-.17.48c-.18.14-.23.11-.38,0l-54.72-33.65a8,8,0,0,0-8.38,0L69.09,215.94c-.15.09-.19.12-.38,0a.37.37,0,0,1-.17-.48l14.88-62.8a8,8,0,0,0-2.56-7.91l-48.7-42c-.12-.1-.23-.19-.13-.5s.18-.27.33-.29l63.92-5.16A8,8,0,0,0,103,91.86l24.62-59.61c.08-.17.11-.25.35-.25s.27.08.35.25L153,91.86a8,8,0,0,0,6.75,4.92l63.92,5.16c.15,0,.24,0,.33.29S224,102.63,223.84,102.73Z" />}
        </svg>
    );
}

/**
 * Planner step 1, "area & POIs": draw an area, scan its POIs once (the batch
 * fetch rules: complete or an error, de-duplicated, cancel and a time limit),
 * see them on the map, and choose which categories count (a star marks a
 * priority category).
 */
export default function PlannerAreaPoisStep({
    step, pointCount, loaded, status, failure, startedAt, counts, selected, priority, dark,
    onDraw, onScan, onClearCorners, onRedraw, onCancel, onRetry, onSelectedChange, onTogglePriority,
}: Props) {
    const total = counts.reduce((sum, c) => sum + c.count, 0);
    const counted = counts.filter(c => selected.includes(c.category)).reduce((sum, c) => sum + c.count, 0);
    const toggle = (category: string) => onSelectedChange(
        selected.includes(category) ? selected.filter(c => c !== category) : [...selected, category],
    );

    if (step === 'pending') {
        return (
            <>
                <p className="mb-2 text-xs text-ink-muted">draw the area to plan in; its places are scanned once</p>
                <button
                    type="button"
                    onClick={onDraw}
                    className={`h-9 w-full rounded-md bg-primary text-sm font-medium text-white transition-colors hover:bg-primary-hover ${focusRing}`}
                >
                    draw area
                </button>
            </>
        );
    }

    if (step === 'drawing') {
        return <PlannerAreaStep pointCount={pointCount} closed={false} doneLabel="scan" onDone={onScan} onClear={onClearCorners} />;
    }

    // drawn: scanning, failed or loaded
    return (
        <>
            {status === 'loading' && <ScanProgress label="scanning places" startedAt={startedAt} onCancel={onCancel} />}

            {(status === 'error' || status === 'cancelled') && failure && (
                <div role={status === 'error' ? 'alert' : 'status'} className={status === 'error'
                    ? 'rounded border border-danger-ink/40 bg-danger/10 p-3 text-sm text-danger-ink'
                    : 'text-sm text-ink-muted'}
                >
                    {status === 'error' && <StatusIcon kind="error" />}
                    {failure.kind === 'truncated' ? 'too many places to load completely; draw a smaller area' : failure.message}
                    <span className="ml-2 inline-flex gap-2">
                        {failure.kind !== 'truncated' && <button type="button" onClick={onRetry} className={linkClass}>try again</button>}
                        <button type="button" onClick={onRedraw} className={linkClass}>redraw area</button>
                    </span>
                </div>
            )}

            {loaded && (
                <>
                    <div className="mb-2 flex items-baseline justify-between gap-2">
                        <p aria-live="polite" className="text-xs text-ink-muted">
                            {total > 0
                                ? `${counted} of ${total} place${total !== 1 ? 's' : ''}`
                                : 'no important places found in this area'}
                        </p>
                        {counts.length > 1 && (
                            <span className="flex shrink-0 gap-1 text-xs">
                                <button type="button" onClick={() => onSelectedChange(counts.map(c => c.category))} className={linkClass}>all</button>
                                <span aria-hidden="true" className="text-ink-muted">|</span>
                                <button type="button" onClick={() => onSelectedChange([])} className={linkClass}>none</button>
                            </span>
                        )}
                    </div>
                    {counts.length > 0 && (
                        <ul aria-label="POI categories" className="mb-2 flex flex-wrap gap-1.5">
                            {counts.map(({ category, count }) => {
                                const color = poiCategoryColor(category, dark);
                                const label = poiCategoryLabel(category);
                                const on = selected.includes(category);
                                const starred = priority.includes(category);
                                return (
                                    <li
                                        key={category}
                                        className={`flex items-center rounded-full border text-xs transition-colors ${on
                                            ? 'border-primary bg-field text-ink'
                                            : 'border-line text-ink-muted'}`}
                                    >
                                        <button
                                            type="button"
                                            aria-pressed={on}
                                            onClick={() => toggle(category)}
                                            className={`flex items-center gap-1.5 rounded-full py-1 pl-2.5 ${on ? 'pr-1 font-medium' : 'pr-2.5 hover:bg-glass-hover'} ${focusRing}`}
                                        >
                                            <svg aria-hidden="true" viewBox="0 0 10 10" className="size-2.5 shrink-0">
                                                <circle cx="5" cy="5" r="4.5" fill={on ? color : 'none'} stroke={color} />
                                            </svg>
                                            {label}
                                            <span className="tabular-nums text-ink-muted">{count}</span>
                                        </button>
                                        {/* Priority: only for a category that counts */}
                                        {on && (
                                            <button
                                                type="button"
                                                aria-pressed={starred}
                                                aria-label={`priority: ${label}`}
                                                title={starred ? 'priority (click to remove)' : 'mark as priority'}
                                                onClick={() => onTogglePriority(category)}
                                                className={`mr-1 flex size-5 items-center justify-center rounded-full transition-colors hover:bg-glass-hover ${starred ? 'text-primary-ink' : 'text-ink-muted'} ${focusRing}`}
                                            >
                                                <StarIcon filled={starred} />
                                            </button>
                                        )}
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                    <button type="button" onClick={onRedraw} className={linkClass}>redraw area</button>
                </>
            )}
        </>
    );
}
