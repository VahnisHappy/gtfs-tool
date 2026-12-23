/**
 * State colours shared by the left panel's tabs and the map style control
 * (streets / light / dark), defined once. List rows use the same hover and
 * focus (NAV_HOVER, NAV_FOCUS); their selected tint is their own (listRow.ts).
 *
 *   selected  nav-selected: #c7dfff with #0055aa text and icon in both themes,
 *             unchanged on hover
 *   hover     nav-hover (#c7dfff at 50 %, 15 % in dark), nav-hover-ink text
 *   focus     2 px ring in the focus colour (#0055aa, #c7dfff in dark)
 */
export const NAV_SELECTED = 'bg-nav-selected text-nav-selected-ink';
export const NAV_HOVER = 'hover:bg-nav-hover hover:text-nav-hover-ink';
export const NAV_FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus';

/** A tab or map style button: its state colours */
export function navItemClass(selected: boolean): string {
    // Offset by 1 px, so the ring stands clear of a selected item too
    return `${NAV_FOCUS} focus-visible:ring-offset-1 ${selected ? NAV_SELECTED : `text-ink ${NAV_HOVER}`}`;
}
