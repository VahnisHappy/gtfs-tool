import { useSyncExternalStore } from 'react';
import { routeShapeStatus } from '../../services/routeShapeStatus';

const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-accent-edge';

/**
 * Stop-to-stop segments of the edited route that couldn't be routed: each
 * named, with a retry. Saving stays allowed; those segments are straight
 * lines in the shape (and in shapes.txt).
 */
export default function RouteShapeWarning() {
    const { routing, failed } = useSyncExternalStore(routeShapeStatus.subscribe, routeShapeStatus.get);
    if (failed.length === 0) return null;
    const one = failed.length === 1;
    return (
        <div role="status" className="rounded border border-plan-accent bg-panel-tint p-3 text-sm text-ink">
            <ul className="space-y-0.5">
                {failed.map(f => (
                    <li key={f.index}>couldn't route {f.fromId} → {f.toId}</li>
                ))}
            </ul>
            <p className="mt-1 text-xs text-ink-soft">
                {one ? 'This segment' : 'These segments'} will be a straight line in shapes.txt if you save now.
            </p>
            <button
                type="button"
                onClick={routeShapeStatus.retry}
                disabled={routing}
                className={`mt-2 h-8 rounded-md border border-glass-rule px-3 text-sm font-medium text-ink-soft transition-colors hover:bg-glass-hover hover:text-ink disabled:cursor-wait disabled:text-ink-muted ${focusRing}`}
            >
                {routing ? 'routing...' : 'retry'}
            </button>
        </div>
    );
}
