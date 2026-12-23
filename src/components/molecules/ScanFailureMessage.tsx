import StatusIcon from '../atoms/StatusIcon';
import type { ScanFailure } from '../../services/scanArea';

const linkClass = 'rounded text-xs font-medium text-primary-ink underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-focus';

/**
 * A failed or cancelled POI scan: the reason, "try again" (not for a
 * truncated result) and "redraw area". An error is a red alert; a cancelled
 * scan is plain muted text.
 */
export default function ScanFailureMessage({ status, failure, onRetry, onRedraw }: {
    status: 'error' | 'cancelled', failure: ScanFailure, onRetry: () => void, onRedraw: () => void,
}) {
    return (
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
    );
}
