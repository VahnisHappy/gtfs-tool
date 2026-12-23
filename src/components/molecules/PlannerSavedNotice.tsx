import { useEffect } from 'react';
import { SAVED_NOTICE_MS, savedNoticeText } from '../../services/plannerSavedNotice';
import type { SavedNotice } from '../../services/plannerSavedNotice';

const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-focus';

/**
 * A short banner after the planner saved: what was saved, with a close
 * button. It goes after SAVED_NOTICE_MS; a new save (a new notice object)
 * starts the time again. The live region stays mounted so the text is
 * announced when it appears.
 */
export default function PlannerSavedNotice({ notice, onDismiss }: { notice: SavedNotice | null, onDismiss: () => void }) {
    useEffect(() => {
        if (!notice) return;
        const timer = setTimeout(onDismiss, SAVED_NOTICE_MS);
        return () => clearTimeout(timer);
    }, [notice, onDismiss]);

    return (
        <div aria-live="polite" className="px-4 pt-3 empty:hidden">
            {notice && (
                <div className="flex items-center gap-2 rounded-md border border-ink-fixed/15 bg-success-soft py-1.5 pl-3 pr-1.5 text-sm text-ink-fixed">
                    {/* Phosphor "CheckCircle" (regular) */}
                    <svg aria-hidden="true" viewBox="0 0 256 256" fill="currentColor" className="size-4 shrink-0 text-ink-fixed">
                        <path d="M173.66,98.34a8,8,0,0,1,0,11.32l-56,56a8,8,0,0,1-11.32,0l-24-24a8,8,0,0,1,11.32-11.32L112,148.69l50.34-50.35A8,8,0,0,1,173.66,98.34ZM232,128A104,104,0,1,1,128,24,104.11,104.11,0,0,1,232,128Zm-16,0a88,88,0,1,0-88,88A88.1,88.1,0,0,0,216,128Z" />
                    </svg>
                    <p className="flex-1 font-medium">{savedNoticeText(notice)}</p>
                    <button
                        type="button"
                        onClick={onDismiss}
                        aria-label="close notice"
                        className={`grid size-7 shrink-0 place-items-center rounded text-ink-muted-fixed transition-colors hover:bg-ink-fixed/10 hover:text-ink-fixed ${focusRing}`}
                    >
                        <svg aria-hidden="true" viewBox="0 0 256 256" fill="currentColor" className="size-3.5">
                            <path d="M205.66,194.34a8,8,0,0,1-11.32,11.32L128,139.31,61.66,205.66a8,8,0,0,1-11.32-11.32L116.69,128,50.34,61.66A8,8,0,0,1,61.66,50.34L128,116.69l66.34-66.35a8,8,0,0,1,11.32,11.32L139.31,128Z" />
                        </svg>
                    </button>
                </div>
            )}
        </div>
    );
}
