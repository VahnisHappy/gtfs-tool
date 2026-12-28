import { FOCUS_RING, NOTE_BOX } from '../../theme/styles';
import Range from '../atoms/Range';

/** A stop-to-stop segment: its two stop ids, and the route it is on when that needs saying */
export type ShapeSegment = { from: string; to: string; route?: string };
export type RouteShapeWarningProps = {
    /** The segments that couldn't be routed, shown as "station_003 – station_004" */
    segments: ShapeSegment[];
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
        <div role="status" className={NOTE_BOX}>
            <ul className="space-y-0.5">
                {segments.map(({ from, to, route }) => (
                    <li key={`${route ?? ''} ${from} ${to}`}>couldn't route <Range from={from} to={to} />{route && ` (route ${route})`}</li>
                ))}
            </ul>
            <p className="mt-1 text-xs text-ink">
                {segments.length === 1 ? 'This segment is' : 'These segments are'} a straight line in shapes.txt until routed.
            </p>
            <button
                type="button"
                onClick={onRetry}
                disabled={routing}
                className={`mt-2 h-8 rounded-md border border-line px-3 text-sm font-medium text-ink transition-colors hover:bg-glass-hover hover:text-ink disabled:cursor-wait disabled:text-ink-muted ${FOCUS_RING}`}
            >
                {routing ? 'routing...' : 'retry'}
            </button>
        </div>
    );
}
