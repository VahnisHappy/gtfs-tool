const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-accent-edge';

export type RouteShapeWarningProps = {
    /** The segments that couldn't be routed, e.g. "station_003 → station_004" */
    segments: string[];
    /** A retry is running */
    routing: boolean;
    onRetry: () => void;
};

/**
 * Stop-to-stop segments that couldn't be routed: each named, with a retry.
 * Saving stays allowed; those segments are straight lines in the shape (and
 * in shapes.txt).
 */
export default function RouteShapeWarning({ segments, routing, onRetry }: RouteShapeWarningProps) {
    if (segments.length === 0) return null;
    return (
        <div role="status" className="rounded border border-plan-accent bg-panel-tint p-3 text-sm text-ink">
            <ul className="space-y-0.5">
                {segments.map(segment => <li key={segment}>couldn't route {segment}</li>)}
            </ul>
            <p className="mt-1 text-xs text-ink-soft">
                {segments.length === 1 ? 'This segment is' : 'These segments are'} a straight line in shapes.txt until routed.
            </p>
            <button
                type="button"
                onClick={onRetry}
                disabled={routing}
                className={`mt-2 h-8 rounded-md border border-glass-rule px-3 text-sm font-medium text-ink-soft transition-colors hover:bg-glass-hover hover:text-ink disabled:cursor-wait disabled:text-ink-muted ${focusRing}`}
            >
                {routing ? 'routing...' : 'retry'}
            </button>
        </div>
    );
}
