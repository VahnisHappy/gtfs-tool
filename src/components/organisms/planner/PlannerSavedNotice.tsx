import { useEffect } from 'react';
import { SAVED_NOTICE_MS, savedNoticeText } from '../../../services/planner/plannerSavedNotice';
import type { SavedNotice } from '../../../services/planner/plannerSavedNotice';

/**
 * A short banner after the planner saved: what was saved. It goes after
 * SAVED_NOTICE_MS (onDismiss); a new save (a new notice object) starts the
 * time again. The live region stays mounted so the text is announced when it
 * appears. `autoHide={false}`: it stays (the dev preview of the planner's
 * states only).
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
                <div className="flex items-center gap-2 rounded-md py-3 pl-3 pr-1.5 text-sm text-ink-fixed bg-[#37902b] text-center">
                    <p className="flex-1 font-medium text-[#ffffff] ">{savedNoticeText(notice)}</p>
                </div>
            )}
        </div>
    );
}
