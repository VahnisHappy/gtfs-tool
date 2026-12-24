import { formatElapsed, useElapsed } from '../../../hooks/useElapsed';
import { LINK_BUTTON } from '../../../theme/styles';

/** A running POI scan: spinner, label, elapsed time and cancel */
export default function ScanProgress({ label, startedAt, onCancel }: { label: string, startedAt: number | null, onCancel: () => void }) {
    const elapsed = useElapsed(startedAt);
    return (
        <div role="status" className="flex items-center justify-center gap-2 py-3">
            <div aria-hidden="true" className="size-5 animate-spin rounded-full border-b-2 border-spinner" />
            <span className="text-sm text-ink-muted">
                {label}... <span className="tabular-nums">{formatElapsed(elapsed)}</span>
            </span>
            <button type="button" onClick={onCancel} className={LINK_BUTTON}>cancel</button>
        </div>
    );
}
