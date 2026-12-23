import { NAV_FOCUS, NAV_HOVER } from '../atoms/navItemState';

/**
 * Row classes of the editor lists (stops, routes, calendars, trips) on the
 * frosted-glass panel: transparent rows with thin dividers, a light hover, and
 * the selected row in a translucent tint with an edge bar (the tint alone is
 * too close to the glass to tell apart). Tints are translucent so the glass
 * shows through. Colours are the theme tokens of
 * index.css, so the rows follow the `dark` class.
 */
export function listRowClass(isSelected: boolean | undefined): string {
    return `block w-full text-left px-2 py-2 text-sm cursor-pointer transition-colors border-b border-glass-divider ${NAV_FOCUS} focus-visible:ring-inset ${
        isSelected
            // Selected: ice with ink text in light, ice at 25 % with white text in dark (all text in the row,
            // muted included), and an edge bar (#0055aa, #c7dfff in dark)
            ? 'bg-primary-soft text-primary-soft-ink shadow-[inset_3px_0_0_0_var(--color-row-bar)] [--ink:var(--primary-soft-ink)] [--ink-muted:var(--primary-soft-ink)]'
            : NAV_HOVER
    }`;
}
