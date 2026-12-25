import type { ReactNode } from 'react';

export type TooltipProps = {
    /** id of the tooltip text; give the described control aria-describedby={id} */
    id: string;
    text: string;
    /** false: nothing is shown (e.g. a name that isn't truncated) */
    show?: boolean;
    /** Where the tooltip opens, relative to the control */
    placement?: 'below' | 'below-end';
    /** Classes for the wrapper (e.g. min-w-0 so a truncating child can shrink) */
    className?: string;
    children: ReactNode;
};

/**
 * A small text tooltip, shown while the control is hovered or has keyboard
 * focus (a title attribute shows neither on focus nor on touch).
 */
export default function Tooltip({ id, text, show = true, placement = 'below', className = '', children }: TooltipProps) {
    return (
        <span className={`group/tip relative inline-flex ${className}`}>
            {children}
            <span
                id={id}
                role="tooltip"
                className={`pointer-events-none invisible absolute top-full z-[1100] mt-1.5 w-max max-w-64 rounded-md border border-line bg-white px-2 py-1 text-xs font-medium ink-popup shadow-lg ${
                    placement === 'below-end' ? 'right-0' : 'left-0'
                } ${show ? 'group-hover/tip:visible group-has-[:focus-visible]/tip:visible' : ''}`}
            >
                {text}
            </span>
        </span>
    );
}
