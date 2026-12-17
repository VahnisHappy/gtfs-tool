import { formatElapsed, useElapsed } from '../../hooks/useElapsed';
import { planProgressLabel } from '../../services/planProgress';
import type { PlanProgress } from '../../services/planProgress';

/** A running plan: its current step, the elapsed time and cancel */
export default function PlanProgressRow({ progress, startedAt, onCancel }: {
    progress: PlanProgress | null, startedAt: number, onCancel: () => void,
}) {
    const elapsed = useElapsed(startedAt);
    return (
        <div className="mt-2 flex items-center gap-2">
            <div aria-hidden="true" className="size-4 shrink-0 animate-spin rounded-full border-b-2 border-primary" />
            {/* The step changes several times a second: screen readers hear only that planning runs */}
            <span role="status" className="sr-only">planning stations</span>
            <span className="min-w-0 flex-1 text-xs tabular-nums text-ink-muted">{planProgressLabel(progress)}</span>
            <span className="text-xs tabular-nums text-ink-muted">{formatElapsed(elapsed)}</span>
            <button
                type="button"
                onClick={onCancel}
                className="rounded text-xs font-medium text-primary-ink underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-accent-edge"
            >
                cancel
            </button>
        </div>
    );
}
