import { useEffect, useRef, useState, type ReactNode } from "react";
import { listRowClass } from "../../theme/styles";
import Tooltip, { type TooltipAnchor } from "../atoms/Tooltip";

/** Room a tooltip of up to three lines needs below a row, in px; with less, it opens above */
const TOOLTIP_ROOM = 72;
const TOOLTIP_GAP = 6;

/** Where a row's tooltip opens: below it, or above it near the window's bottom */
function anchorBelow(button: HTMLElement): TooltipAnchor {
    const row = button.getBoundingClientRect();
    const above = row.bottom + TOOLTIP_ROOM > window.innerHeight;
    return { x: row.left + 8, y: above ? row.top - TOOLTIP_GAP : row.bottom + TOOLTIP_GAP, above };
}

export type ListRowProps = {
    /** The item's ID, in bold (the default content) */
    id?: string;
    name?: string;
    isSelected: boolean;
    onSelect: () => void;
    /** Content of its own instead of the ID and name (a trip's times, name, days and stops) */
    children?: ReactNode;
    /**
     * Text shown by the row while it is hovered or focused (a name cut short), outside the
     * list so its scrolling edges don't cut it off; `show` false: none
     */
    tooltip?: { id: string, text: string, show: boolean };
    /** The row is hovered or focused (to check whether its text is cut short, to show it on the map) */
    onReveal?: () => void;
    /** The pointer left the row, or focus did */
    onConceal?: () => void;
}

/**
 * One item in an editor list (stops, routes, trips): its ID and name, or content of
 * its own; selecting it opens it, selecting it again closes it (listRowClass: hover,
 * focus, and the selected row's tint and edge bar)
 */
export default function ListRow({ id, name, isSelected, onSelect, children, tooltip, onReveal, onConceal }: ListRowProps) {
    // Where the tooltip opens while the row is hovered or focused; null: closed
    const [at, setAt] = useState<TooltipAnchor | null>(null);
    const buttonRef = useRef<HTMLButtonElement>(null);
    const open = at !== null;
    const reveal = () => {
        onReveal?.();
        if (tooltip) setAt(anchorBelow(buttonRef.current!));
    };
    const hide = () => { setAt(null); onConceal?.(); };
    // The list or the page scrolls (focus scrolls a row into view): the tooltip moves with its row
    useEffect(() => {
        if (!open) return;
        const follow = () => { if (buttonRef.current) setAt(anchorBelow(buttonRef.current)); };
        window.addEventListener('scroll', follow, { capture: true, passive: true });
        return () => window.removeEventListener('scroll', follow, { capture: true });
    }, [open]);
    const described = tooltip?.show && at ? tooltip.id : undefined;

    const button = (
        <button
            ref={buttonRef}
            type="button"
            onClick={onSelect}
            onPointerEnter={reveal}
            onPointerLeave={hide}
            onFocus={reveal}
            onBlur={hide}
            onKeyDown={event => { if (event.key === 'Escape' && at) { event.stopPropagation(); hide(); } }}
            aria-pressed={!!isSelected}
            aria-describedby={described}
            className={`${listRowClass(isSelected)} min-w-0`}
        >
            {children ?? (
                <div className="flex items-center gap-4">
                    <div className="flex-1">
                        <div className="flex items-baseline gap-4">
                            <span className="font-medium text-ink">{id}</span>
                            <span className="text-ink">{name}</span>
                        </div>
                    </div>
                </div>
            )}
        </button>
    );
    return (
        <li>
            {tooltip ? (
                <Tooltip id={tooltip.id} text={tooltip.text} show={tooltip.show} at={at} className="flex w-full">
                    {button}
                </Tooltip>
            ) : button}
        </li>
    );
}
