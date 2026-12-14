/** The top-right map controls ("plan stations", search) beside the centred style switcher */

/** Gap between the top controls, in px (gap-3) */
export const TOP_CONTROL_GAP = 12;
/** Height of every top control, and width of the square search button (h-9.5) */
export const TOP_CONTROL_SIZE = 38;
/** "plan stations" with its label (px-3, 16 px icon, 6 px gap, text-sm label), rounded up */
export const PLAN_BUTTON_FULL_WIDTH = 136;

/**
 * Whether "plan stations" drops its label (icon only), given the room in px
 * between the style switcher (plus the gap) and the right end of the top
 * controls; null before it is measured. The search button never changes size,
 * so this is the only thing that can make them overlap.
 */
export function planButtonCompact(space: number | null): boolean {
    if (space === null) return false;
    return PLAN_BUTTON_FULL_WIDTH + TOP_CONTROL_GAP + TOP_CONTROL_SIZE > space;
}
