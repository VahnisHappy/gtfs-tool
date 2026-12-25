import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';

/** The dismiss callbacks of the popovers open right now (the map's search and style menu) */
const openPopovers = new Set<() => void>();

/**
 * While a click that dismissed a popover is still to come, swallows it (capture
 * phase, before the map or a marker sees it), so closing never also places a
 * point or selects a stop. The next press clears it, so a gesture that never
 * clicks (a drag, a cancelled touch) can't eat a later click.
 */
function swallowNextClick() {
    const swallow = (e: Event) => {
        e.stopPropagation();
        e.preventDefault();
        clear();
    };
    const clear = () => {
        window.removeEventListener('click', swallow, true);
        window.removeEventListener('pointerdown', clear, true);
    };
    window.addEventListener('click', swallow, true);
    // This press's capture phase is over, so only the next press clears it
    window.addEventListener('pointerdown', clear, true);
}

/**
 * A top-of-map popover's light dismiss: while `open`, a press outside `root`
 * calls onDismiss, and only one such popover is open at a time (opening one
 * dismisses the others, so they never overlap). shieldMap: a dismissing press
 * on the map doesn't also click it (see swallowNextClick).
 */
export function usePopoverDismiss(
    open: boolean,
    rootRef: RefObject<HTMLElement | null>,
    onDismiss: () => void,
    { shieldMap = false }: { shieldMap?: boolean } = {},
) {
    const dismissRef = useRef(onDismiss);
    useEffect(() => {
        dismissRef.current = onDismiss;
    }, [onDismiss]);

    useEffect(() => {
        if (!open) return;
        for (const dismissOther of [...openPopovers]) dismissOther();
        const dismiss = () => dismissRef.current();
        openPopovers.add(dismiss);

        const onPointerDown = (e: PointerEvent) => {
            const target = e.target as Element;
            if (rootRef.current?.contains(target)) return;
            if (shieldMap && target.closest?.('.mapboxgl-map')) swallowNextClick();
            dismiss();
        };
        document.addEventListener('pointerdown', onPointerDown);
        return () => {
            openPopovers.delete(dismiss);
            document.removeEventListener('pointerdown', onPointerDown);
        };
    }, [open, rootRef, shieldMap]);
}
