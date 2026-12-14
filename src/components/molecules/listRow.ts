/**
 * Row classes of the editor lists (stops, routes, calendars, trips) on the
 * frosted-glass panel: transparent rows with thin dividers, a light hover, and
 * the selected row in the accent colour with an edge bar (the accent alone is
 * too close to the glass to tell apart). Colours are the theme tokens of
 * index.css, so the rows follow the `dark` class.
 */
export function listRowClass(isSelected: boolean | undefined): string {
    return `block w-full text-left px-2 py-1 cursor-pointer transition-colors border-b border-glass-divider focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-edge ${
        isSelected
            ? 'bg-accent shadow-[inset_3px_0_0_0_var(--color-accent-edge)]'
            : 'hover:bg-glass-hover'
    }`;
}
