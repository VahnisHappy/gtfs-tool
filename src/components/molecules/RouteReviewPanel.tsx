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
        return <p className="text-[11px] text-gray-400 mb-2">set A and B to get a suggested route</p>;
    }

    return (
        <div className="mb-3 p-2.5 rounded-md border border-gray-200 bg-white">
            <p className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider mb-1.5">route</p>

            {error && (
                <div className="mb-2 text-xs text-red-600">
                    {error}{' '}
                    {review === 'none' && <button onClick={onRetry} className="underline">retry</button>}
                </div>
            )}

            {review === 'none' && loading && <p className="text-xs text-gray-500">finding routes…</p>}

            {review === 'review' && (
                <>
                    <div className="space-y-1 mb-2">
                        {options.map((option, i) => (
                            <label
                                key={i}
                                className={`flex items-center gap-2 px-2 py-1 rounded text-xs cursor-pointer ${i === selected ? 'bg-[#00A8E8]/10 text-gray-800' : 'text-gray-600 hover:bg-gray-50'}`}
                            >
                                <input type="radio" name="route-option" checked={i === selected} onChange={() => onSelect(i)} />
                                <span className="font-medium">{i === 0 ? 'suggested' : `alternative ${i}`}</span>
                                <span className="ml-auto text-gray-500">{km(option.distanceM)} · {min(option.durationS)}</span>
                            </label>
                        ))}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                        <button onClick={onAccept} className="py-1.5 text-xs font-medium rounded-md bg-[#00A8E8] text-white hover:bg-[#0096d1]">
                            Accept route
                        </button>
                        <button onClick={onAdjust} className="py-1.5 text-xs font-medium rounded-md border border-gray-200 text-gray-700 hover:bg-gray-50">
                            Adjust
                        </button>
                    </div>
                </>
            )}

            {review === 'adjusting' && (
                <>
                    <p className="text-xs text-gray-600 mb-1">
                        click the map to add a via point · drag to move · click a via point to remove it
                    </p>
                    <p className="text-xs text-gray-500 mb-2">
                        {viaCount} via point{viaCount !== 1 ? 's' : ''}
                        {loading ? ' · re-routing…' : adjusted && viaCount > 0 ? ` · ${km(adjusted.distanceM)} · ${min(adjusted.durationS)}` : ''}
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                        <button
                            onClick={onAccept}
                            disabled={loading || error !== null}
                            className="py-1.5 text-xs font-medium rounded-md bg-[#00A8E8] text-white hover:bg-[#0096d1] disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                            Accept route
                        </button>
                        <button onClick={onResetAdjust} className="py-1.5 text-xs font-medium rounded-md border border-gray-200 text-gray-700 hover:bg-gray-50">
                            Back to suggestions
                        </button>
                    </div>
                </>
            )}

            {review === 'accepted' && (
                <div className="flex items-center justify-between gap-2">
                    <p className="text-xs text-green-700">
                       {viaCount > 0 ? `adjusted route (${viaCount} via point${viaCount !== 1 ? 's' : ''})` : 'suggested route'} accepted
                    </p>
                    <button onClick={onEdit} className="text-xs text-gray-500 hover:text-gray-700 underline">change</button>
                </div>
            )}
        </div>
    );
}
