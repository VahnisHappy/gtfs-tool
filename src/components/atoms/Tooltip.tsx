import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';

/** A point on the screen to open a tooltip at, below it or (near the window's bottom) above it */
export type TooltipAnchor = { x: number, y: number, above: boolean };

export type TooltipProps = {
    /** id of the tooltip text; give the described control aria-describedby={id} */
    id: string;
    text: string;
    /** false: nothing is shown (e.g. a name that isn't truncated) */
    show?: boolean;
    /** Where the tooltip opens, relative to the control (above: the control is last in a scrolling box, whose bottom edge would cut it off) */
    placement?: 'below' | 'below-end' | 'above';
    /** Classes for the wrapper (e.g. min-w-0 so a truncating child can shrink) */
    className?: string;
    /**
     * Open at this point on the screen instead, outside the page's boxes (a row in a
     * scrolling list, whose edges would cut it off); null: closed. The caller opens and
     * closes it (hover and focus), so it is shown only while `at` is set.
     */
    at?: TooltipAnchor | null;
    children: ReactNode;
};

const TIP = 'pointer-events-none z-[1100] w-max max-w-64 rounded-md border border-line bg-white px-2 py-1 text-xs font-medium ink-popup shadow-lg';

/**
 * A small text tooltip, shown while the control is hovered or has keyboard
 * focus (a title attribute shows neither on focus nor on touch).
 */
export default function Tooltip({ id, text, show = true, placement = 'below', className = '', at, children }: TooltipProps) {
    if (at !== undefined) {
        return (
            <span className={`relative inline-flex ${className}`}>
                {children}
                {show && at && createPortal(
                    <span
                        id={id}
                        role="tooltip"
                        style={{ left: at.x, top: at.y }}
                        className={`fixed ${TIP} ${at.above ? '-translate-y-full' : ''}`}
                    >
                        {text}
                    </span>,
                    document.body,
                )}
            </span>
        );
    }
    return (
        <span className={`group/tip relative inline-flex ${className}`}>
            {children}
            <span
                id={id}
                role="tooltip"
                className={`invisible absolute ${placement === 'above' ? 'bottom-full mb-1.5' : 'top-full mt-1.5'} ${TIP} ${
                    placement === 'below-end' ? 'right-0' : 'left-0'
                } ${show ? 'group-hover/tip:visible group-has-[:focus-visible]/tip:visible' : ''}`}
            >
                {text}
            </span>
        </span>
    );
}
