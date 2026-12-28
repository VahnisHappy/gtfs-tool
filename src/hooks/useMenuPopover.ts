import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { usePresence } from './usePresence';
import { usePopoverDismiss } from './usePopoverDismiss';
import { POPOVER_TIMEOUT_MS } from '../theme/styles';

/**
 * A button that opens a menu below it (the map style control, a project tile's "…"), with
 * the keyboard and dismiss rules they share: the button toggles it; ↓/↑ on the button open
 * it on the start / last item; in it ↓/↑ move round, Home/End jump, Tab leaves and closes
 * it; Esc closes it with focus back on the button; a press outside closes it (shieldMap: one
 * on the map doesn't also click the map). Only one such menu is open at a time. Items are
 * reached by the arrow keys only (tabIndex -1).
 */
export function useMenuPopover({ itemCount, startIndex = () => 0, shieldMap = false }: {
    itemCount: number;
    /** The item focused when the menu opens from a click or ↓ (the current choice) */
    startIndex?: () => number;
    shieldMap?: boolean;
}) {
    const [open, setOpen] = useState(false);
    /** Which item takes the focus when the menu opens */
    const [focusOnOpen, setFocusOnOpen] = useState<'start' | 'last'>('start');
    const rootRef = useRef<HTMLDivElement>(null);
    const buttonRef = useRef<HTMLButtonElement>(null);
    const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
    const menuId = useId();
    const { phase, present, shown, onTransitionEnd } = usePresence(open, POPOVER_TIMEOUT_MS);

    const close = useCallback((returnFocus: boolean) => {
        setOpen(false);
        if (returnFocus) buttonRef.current?.focus();
    }, []);
    const dismiss = useCallback(() => close(false), [close]);
    usePopoverDismiss(open, rootRef, dismiss, { shieldMap });

    const openMenu = (focus: 'start' | 'last') => {
        setFocusOnOpen(focus);
        setOpen(true);
    };

    // Focus the start (or last) item as soon as the menu is there
    const startRef = useRef(startIndex);
    useEffect(() => { startRef.current = startIndex; });
    useEffect(() => {
        if (!open || !present) return;
        itemRefs.current[focusOnOpen === 'last' ? itemCount - 1 : Math.max(startRef.current(), 0)]?.focus();
        // Only on opening, not when the choice changes
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, present]);

    const handleButtonKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
        if (open || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
        e.preventDefault();
        openMenu(e.key === 'ArrowUp' ? 'last' : 'start');
    };

    const handleMenuKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
        const items = itemRefs.current.filter((item): item is HTMLButtonElement => !!item);
        const index = items.indexOf(document.activeElement as HTMLButtonElement);
        const move = (to: number) => {
            e.preventDefault();
            items[(to + items.length) % items.length]?.focus();
        };
        if (e.key === 'ArrowDown') move(index + 1);
        else if (e.key === 'ArrowUp') move(index - 1);
        else if (e.key === 'Home') move(0);
        else if (e.key === 'End') move(items.length - 1);
        // Tab leaves the menu (to the next control) and closes it
        else if (e.key === 'Tab') close(false);
    };

    const handleRootKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
        if (e.key === 'Escape' && open) {
            e.preventDefault();
            close(true);
        }
    };

    return {
        open,
        close,
        present,
        shown,
        /** The wrapper of the button and the menu (positioned: the menu sits below the button) */
        rootProps: { ref: rootRef, onKeyDown: handleRootKeyDown },
        buttonProps: {
            ref: buttonRef,
            type: 'button' as const,
            'aria-haspopup': 'menu' as const,
            'aria-expanded': open,
            'aria-controls': present ? menuId : undefined,
            onClick: () => (open ? close(true) : openMenu('start')),
            onKeyDown: handleButtonKeyDown,
        },
        menuProps: {
            id: menuId,
            role: 'menu' as const,
            // Out of reach while closing
            inert: phase === 'exit',
            onKeyDown: handleMenuKeyDown,
            onTransitionEnd,
        },
        /** Item i's ref and its tab stop (arrow keys move inside the menu; Tab leaves it) */
        itemProps: (i: number) => ({
            ref: (el: HTMLButtonElement | null) => { itemRefs.current[i] = el; },
            tabIndex: -1,
        }),
    };
}
