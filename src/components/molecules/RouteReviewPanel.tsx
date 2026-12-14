import type { RouteOption, RouteReview } from '../../types';

interface Props {
    review: RouteReview;
    /** A and B are both set */
    ready: boolean;
    options: RouteOption[];
    selected: number;
    viaCount: number;
    /** Distance/duration of the route through the via points (adjusting/accepted with via points) */
    adjusted: RouteOption | null;
    loading: boolean;
    error: string | null;
    onSelect: (index: number) => void;
    onAccept: () => void;
    onAdjust: () => void;
    onResetAdjust: () => void;
    onEdit: () => void;
    onRetry: () => void;
}

const km = (m: number) => `${(m / 1000).toFixed(1)} km`;
const min = (s: number) => `${Math.round(s / 60)} min`;

/**
 * Suggested A→B route: pick one of up to 3 OSRM routes, then accept it or
 * adjust it with via points on the map. Planning needs an accepted route.
 */
export default function RouteReviewPanel({
    review, ready, options, selected, viaCount, adjusted, loading, error,
    onSelect, onAccept, onAdjust, onResetAdjust, onEdit, onRetry,
}: Props) {
    if (!ready) {
        return <p className="text-[11px] text-ink-muted mb-2">set A and B to get a suggested route</p>;
    }

    return (
        <div className="mb-3 p-2.5 rounded-md border border-glass-rule bg-panel-tint">
            <p className="text-[11px] font-semibold text-ink-muted uppercase tracking-wider mb-1.5">route</p>

            {error && (
                <div className="mb-2 text-xs text-danger-ink">
                    {error}{' '}
                    {review === 'none' && <button onClick={onRetry} className="underline">retry</button>}
                </div>
            )}

            {review === 'none' && loading && <p className="text-xs text-ink-muted">finding routes…</p>}

            {review === 'review' && (
                <>
                    <div className="space-y-1 mb-2">
                        {options.map((option, i) => (
                            <label
                                key={i}
                                className={`flex items-center gap-2 px-2 py-1 rounded text-xs cursor-pointer ${i === selected ? 'bg-primary/10 text-ink' : 'text-ink-muted hover:bg-panel-hover'}`}
                            >
                                <input type="radio" name="route-option" checked={i === selected} onChange={() => onSelect(i)} />
                                <span className="font-medium">{i === 0 ? 'suggested' : `alternative ${i}`}</span>
                                <span className="ml-auto text-ink-muted">{km(option.distanceM)} · {min(option.durationS)}</span>
                            </label>
                        ))}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                        <button onClick={onAccept} className="py-1.5 text-xs font-medium rounded-md bg-primary text-white hover:bg-primary-hover">
                            Accept route
                        </button>
                        <button onClick={onAdjust} className="py-1.5 text-xs font-medium rounded-md border border-glass-rule text-ink-soft hover:bg-panel-hover">
                            Adjust
                        </button>
                    </div>
                </>
            )}

            {review === 'adjusting' && (
                <>
                    <p className="text-xs text-ink-muted mb-1">
                        click the map to add a via point · drag to move · click a via point to remove it
                    </p>
                    <p className="text-xs text-ink-muted mb-2">
                        {viaCount} via point{viaCount !== 1 ? 's' : ''}
                        {loading ? ' · re-routing…' : adjusted && viaCount > 0 ? ` · ${km(adjusted.distanceM)} · ${min(adjusted.durationS)}` : ''}
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                        <button
                            onClick={onAccept}
                            disabled={loading || error !== null}
                            className="py-1.5 text-xs font-medium rounded-md bg-primary text-white hover:bg-primary-hover disabled:bg-primary/40 disabled:cursor-not-allowed"
                        >
                            Accept route
                        </button>
                        <button onClick={onResetAdjust} className="py-1.5 text-xs font-medium rounded-md border border-glass-rule text-ink-soft hover:bg-panel-hover">
                            Back to suggestions
                        </button>
                    </div>
                </>
            )}

            {review === 'accepted' && (
                <div className="flex items-center justify-between gap-2">
                    <p className="text-xs text-green-700 dark:text-green-300">
                       {viaCount > 0 ? `adjusted route (${viaCount} via point${viaCount !== 1 ? 's' : ''})` : 'suggested route'} accepted
                    </p>
                    <button onClick={onEdit} className="text-xs text-ink-muted hover:text-ink underline">change</button>
                </div>
            )}
        </div>
    );
}
