import { formatElapsed, useElapsed } from '../../../hooks/useElapsed';
import { planProgressLabel, planProgressStage } from '../../../services/planProgress';
import type { PlanProgress } from '../../../services/planProgress';
import { LINK_BUTTON } from '../../../theme/styles';

/** A running plan: its current stage (and share of the distances measured), the elapsed time and cancel */
export default function PlanProgressRow({ progress, startedAt, onCancel }: {
    progress: PlanProgress | null, startedAt: number, onCancel: () => void,
}) {
    const elapsed = useElapsed(startedAt);
    return (
        <div className="mt-2 flex items-center gap-2">
            <div aria-hidden="true" className="size-4 shrink-0 animate-spin rounded-full border-b-2 border-spinner" />
            {/* The percentage changes several times a second: screen readers hear only the stage */}
            <span role="status" className="sr-only">{planProgressStage(progress)}</span>
            <span aria-hidden="true" className="min-w-0 flex-1 text-xs tabular-nums text-ink-muted">{planProgressLabel(progress)}</span>
            <span className="text-xs tabular-nums text-ink-muted">{formatElapsed(elapsed)}</span>
            <button
                type="button"
                onClick={onCancel}
                className={LINK_BUTTON}
            >
                cancel
            </button>
        </div>
    );
}
