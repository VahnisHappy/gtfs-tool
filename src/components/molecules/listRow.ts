/**
 * Row classes of the editor lists (stops, routes, calendars, trips) on the
 * frosted-glass panel: transparent rows with thin dividers, a light hover, and
 * the selected row in the active blue with a dark edge bar (the blue alone is
 * too close to the glass to tell apart).
 */
export function listRowClass(isSelected: boolean | undefined): string {
    return `px-2 py-1 cursor-pointer transition-colors border-b border-black/5 ${
        isSelected
            ? 'bg-[#B6EBFF] shadow-[inset_3px_0_0_0_var(--color-sky-700)]'
            : 'hover:bg-white/50'
    }`;
}
