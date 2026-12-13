/**
 * Keyboard navigation in a tab list (WAI-ARIA tabs pattern): the index of the
 * tab a key moves focus to, or null when the key doesn't move focus.
 * Left/Right wrap around; Home/End go to the first/last tab.
 */
export function tabIndexForKey(key: string, current: number, count: number): number | null {
    if (count <= 0) return null;
    switch (key) {
        case 'ArrowRight': return (current + 1) % count;
        case 'ArrowLeft': return (current - 1 + count) % count;
        case 'Home': return 0;
        case 'End': return count - 1;
        default: return null;
    }
}
