import { useEffect } from 'react';
import { SAVED_NOTICE_MS, savedNoticeText } from '../../services/plannerSavedNotice';
import type { SavedNotice } from '../../services/plannerSavedNotice';

const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-focus';

/**
 * A short banner after the planner saved: what was saved, with a close
 * button. It goes after SAVED_NOTICE_MS; a new save (a new notice object)
 * starts the time again. The live region stays mounted so the text is
 * announced when it appears. `autoHide={false}`: it stays until closed (the
 * dev preview of the planner's states only).
 */
export default function PlannerSavedNotice({ notice, onDismiss, autoHide = true }: { notice: SavedNotice | null, onDismiss: () => void, autoHide?: boolean }) {
    useEffect(() => {
        if (!notice || !autoHide) return;
        const timer = setTimeout(onDismiss, SAVED_NOTICE_MS);
        return () => clearTimeout(timer);
    }, [notice, onDismiss, autoHide]);

    return (
        <div aria-live="polite" className="px-4 pt-3 empty:hidden">
            {notice && (
                <div className="flex items-center gap-2 rounded-md bg-success-soft py-1.5 pl-3 pr-1.5 text-sm text-ink-fixed">
                    <p className="flex-1 font-medium">{savedNoticeText(notice)}</p>
                    <button
                        type="button"
                        onClick={onDismiss}
                        aria-label="Close"
                        className={`grid size-7 shrink-0 place-items-center rounded text-ink-muted-fixed transition-colors hover:bg-ink-fixed/10 hover:text-ink-fixed ${focusRing}`}
                    >
                        <span aria-hidden="true" className="text-lg leading-none">×</span>
                    </button>
                </div>
            )}
        </div>
    );
}
