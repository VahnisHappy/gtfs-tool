export type PlannerAreaStepProps = {
    /** Corners placed so far */
    pointCount: number;
    /** The area is finished (POIs are searched in it) */
    closed: boolean;
    /** Label of the button that finishes the area (default "done") */
    doneLabel?: string;
    onDone: () => void;
    onClear: () => void;
};

const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-accent-edge';
const MIN_POINTS = 3;

/** Drawing an area corner by corner: corner count, done and clear */
export default function PlannerAreaStep({ pointCount, closed, doneLabel = 'done', onDone, onClear }: PlannerAreaStepProps) {
    const points = `${pointCount} point${pointCount !== 1 ? 's' : ''}`;
    const canFinish = pointCount >= MIN_POINTS;

    return (
        <>
                    <p aria-live="polite" className="mb-2 text-xs text-ink-muted">
                        {closed
                            ? `area done · ${points}`
                            : `click the map to add corners · ${points}${canFinish ? '' : ` (at least ${MIN_POINTS})`}`}
                    </p>
                    <div className="flex gap-2">
                        {!closed && (
                            <button
                                type="button"
                                onClick={onDone}
                                disabled={!canFinish}
                                className={`flex-1 rounded-md bg-primary py-1.5 text-sm font-medium text-white transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:bg-primary/40 ${focusRing}`}
                            >
                                {doneLabel}
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={onClear}
                            disabled={pointCount === 0}
                            className={`flex-1 rounded-md border border-glass-rule py-1.5 text-sm text-ink-soft transition-colors hover:bg-glass-hover hover:text-ink disabled:cursor-not-allowed disabled:text-ink-muted disabled:hover:bg-transparent ${focusRing}`}
                        >
                            clear
                        </button>
                    </div>
        </>
    );
}
