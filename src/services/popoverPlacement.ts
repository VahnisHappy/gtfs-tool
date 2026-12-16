/**
 * Where a field's pop-up goes, in window coordinates. Below the field, starting at its
 * left edge; aligned to its right edge when there is no room on the right, above it when
 * there is none below. It never leaves the window or the panel the field is in: with room
 * on neither side it takes the larger one and is moved in, over the field if it must.
 */

type Edges = { left: number, top: number, right: number, bottom: number };
type Size = { width: number, height: number };

/** Between the field and the pop-up */
const GAP = 4;
/** Kept free along the edges of the window and the panel */
const MARGIN = 8;

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max));

export function placePopover(field: Edges, popover: Size, viewport: Size, panel?: Edges): { left: number, top: number, maxHeight: number } {
    const bounds = {
        left: Math.max(0, panel?.left ?? 0) + MARGIN,
        top: Math.max(0, panel?.top ?? 0) + MARGIN,
        right: Math.min(viewport.width, panel?.right ?? viewport.width) - MARGIN,
        bottom: Math.min(viewport.height, panel?.bottom ?? viewport.height) - MARGIN,
    };
    // Taller than the whole area: it scrolls inside
    const maxHeight = Math.max(0, bounds.bottom - bounds.top);
    const height = Math.min(popover.height, maxHeight);

    const fitsRight = field.left + popover.width <= bounds.right;
    const left = fitsRight ? field.left : field.right - popover.width;

    const roomBelow = bounds.bottom - (field.bottom + GAP);
    const roomAbove = field.top - GAP - bounds.top;
    const below = height <= roomBelow || (height > roomAbove && roomBelow >= roomAbove);
    const top = below ? field.bottom + GAP : field.top - GAP - height;

    return {
        left: clamp(left, bounds.left, Math.max(bounds.left, bounds.right - popover.width)),
        top: clamp(top, bounds.top, bounds.bottom - height),
        maxHeight,
    };
}
