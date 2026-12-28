/**
 * Shared Tailwind class strings: write a class group here once when two or
 * more components use it. Colours come from the theme tokens (index.css,
 * theme/colors.ts), so everything follows the `dark` class.
 */

/** Keyboard focus: a 2 px ring in the focus colour, 1 px clear of the element */
export const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-focus';
/** The same ring, touching the element (inset rows, fields, tabs) */
export const FOCUS_RING_FLUSH = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus';
/**
 * A focused form field (FIELD_FOCUS, the one place it is set): 2 px in the focus token
 * with no gap, its 1 px border plus a 1 px ring just outside. Fields draw no global
 * :focus-visible outline (outline-hidden: transparent, so forced-colours mode still
 * shows one). An invalid field keeps its red border inside the ring. Buttons, tabs
 * and links keep FOCUS_RING / the global outline.
 */
const FIELD_FOCUS_RING = 'focus:outline-hidden focus:ring-1 focus:ring-focus';
const FIELD_FOCUS = `focus:border-focus ${FIELD_FOCUS_RING}`;
/**
 * Form fields: text, number, select and date (inputs, and the buttons that open a
 * list, a calendar or a colour picker).
 *
 * FIELD_SIZE: 32 px high, 14 px text. fieldFrame: the 1 px input-border line (danger
 * when invalid), FIELD_FOCUS while focused, the radius and the fill; disabled and
 * read-only fields get the neutral read-only fill.
 */
export const FIELD_SIZE = 'h-8 px-2.5 text-sm';
export function fieldFrame({ invalid = false, disabled = false, readOnly = false }: { invalid?: boolean, disabled?: boolean, readOnly?: boolean } = {}): string {
    const border = invalid ? `border-danger-ink ${FIELD_FOCUS_RING}` : `border-input-border ${FIELD_FOCUS}`;
    const fill = disabled ? 'bg-field-readonly text-ink cursor-not-allowed' : readOnly ? 'bg-field-readonly text-ink-muted' : 'bg-field text-ink';
    return `rounded-md border ${border} ${fill} placeholder:text-placeholder`;
}
/** A field at the usual size: FIELD_SIZE and fieldFrame */
export const fieldClass = (state?: Parameters<typeof fieldFrame>[0]) => `${FIELD_SIZE} ${fieldFrame(state)}`;
/** The "optional fields" toggle: a field's height and text, with the lighter line border */
export const FIELD_TOGGLE = 'flex h-8 w-full items-center justify-between rounded-md border border-line bg-field px-2.5 text-sm text-ink transition-colors hover:bg-glass-hover';

/** A trip stop's time field (hh:mm:ss in 12 px), and the "arrive" / "depart" headings over them */
export const TIME_FIELD_WIDTH = 'w-[60px]';

/**
 * A secondary action beside a section's heading ("fill in times", "add date"): light,
 * the field background with primary text and a 1 px primary border; dark, transparent
 * with ice text and border (primary-ink is ice there). Hover tints it (primary-soft:
 * 5.6:1 light, about 6:1 dark), and keyboard focus is the shared ring.
 */
export const SECONDARY_ACTION = `inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-primary-ink bg-field px-3 text-sm text-primary-ink transition-colors hover:bg-primary-soft dark:bg-transparent dark:hover:bg-primary-soft ${FOCUS_RING}`;

/**
 * A neutral note that never blocks saving (a route segment that couldn't be routed, a
 * calendar that has ended, times that will be replaced): the inset fill, small normal
 * text, no border and no icon. Errors use Notice.
 */
export const NOTE_BOX = 'rounded-md bg-panel-inset p-3 text-sm text-ink';

/** A small text button that reads as a link ("cancel", "try again", "all") */
export const LINK_BUTTON = `rounded text-xs font-medium text-primary-ink underline-offset-2 hover:underline ${FOCUS_RING}`;

/**
 * The frosted-glass surface shared by the floating editor panel and the map
 * controls (map style, search). Colours are the theme tokens of
 * index.css, so they follow the `dark` class.
 *
 * GLASS_FRAME: radius, border, shadow. GLASS_FILL: translucent background and
 * blur. They are separate because a backdrop filter makes its element the
 * containing block of position: fixed descendants; the editor panel therefore
 * puts GLASS_FILL on a background layer of its own.
 */
export const GLASS_FRAME = 'rounded-xl border border-glass-border shadow-lg';
export const GLASS_FILL = 'bg-glass backdrop-blur-2xl';

/**
 * The floating panels (left tab panel, right detail and planner panels): one
 * frosted glass, tuned by the --glass-* variables of index.css. PANEL_FILL
 * carries the glass-edge highlight along the top; on the left panel it sits on
 * a layer of its own (see above).
 */
/** A panel's edge without its radius: border, shadow and the panel ink */
const PANEL_EDGE = 'border border-surface-glass-border shadow-lg ink-panel';
export const PANEL_FRAME = `rounded-xl ${PANEL_EDGE}`;
export const PANEL_FILL = 'bg-panel-glass backdrop-blur-[var(--glass-blur)] backdrop-saturate-[var(--glass-saturate)] inset-shadow-[0_1px_0_var(--color-panel-glass-highlight)]';
/** The right-hand panels (detail panels, planner): the same glass, whiter (panel-glass-detail) */
export const DETAIL_PANEL_FILL = 'bg-panel-glass-detail backdrop-blur-[var(--glass-blur)] backdrop-saturate-[var(--glass-saturate)] inset-shadow-[0_1px_0_var(--color-panel-glass-highlight)]';

/**
 * The top map controls ("plan stations", map style, search): one shape so
 * they can't drift apart. 38 px high, with the glass frame's radius, border and shadow.
 * MAP_CONTROL_SHAPE has no colours (the lime "plan stations" adds its own);
 * MAP_CONTROL is the glass version.
 */
const MAP_CONTROL_FRAME = 'rounded-xl border shadow-lg';
const MAP_CONTROL_FILL = `border-glass-border ${GLASS_FILL}`;
export const MAP_CONTROL_SHAPE = `h-9.5 ${MAP_CONTROL_FRAME}`;
export const MAP_CONTROL = `${MAP_CONTROL_SHAPE} ${MAP_CONTROL_FILL}`;
/**
 * The corner radius of the map's search box (its field, focus ring, text box,
 * message and results) and of the map style menu. The square map buttons keep
 * the map controls' own radius (MAP_CONTROL_FRAME).
 */
export const MAP_POPOVER_RADIUS = 'rounded-md';
/**
 * The map's search field: a form field's height and text (FIELD_SIZE) in the map
 * controls' glass and shadow, with MAP_POPOVER_RADIUS. While the text box inside has
 * the focus, the whole field has a form field's focus (FIELD_FOCUS: border and ring).
 */
export const MAP_SEARCH_FIELD = `flex h-8 items-center ${MAP_POPOVER_RADIUS} border shadow-lg ${MAP_CONTROL_FILL} has-[input:focus]:border-focus has-[input:focus]:ring-1 has-[input:focus]:ring-focus`;
/** Where the top map controls sit: 10 px from the right edge, or left of an open right panel (its 338 px, 10 px margin and a 12 px gap) */
export const TOP_CONTROLS_RIGHT = { closed: 'right-2.5', open: 'right-[360px]' } as const;
/** A square icon button among the top map controls (map style, search); MAP_ICON_BUTTON_OPEN while its popover is open */
export const MAP_ICON_BUTTON = `${MAP_CONTROL} flex w-9.5 items-center justify-center text-ink transition-colors ${FOCUS_RING_FLUSH}`;
/** While its popover is open: the shared selected colours (NAV_SELECTED), over the glass */
export const MAP_ICON_BUTTON_OPEN = 'bg-nav-selected! text-nav-selected-ink';

/**
 * The popovers of the top map controls: right-aligned 8 px below their button,
 * in the right panels' glass. Motion: opens in 180 ms (fade in, 4 px down,
 * scale 0.98 → 1, ease-out), closes in 150 ms (the reverse, ease-in);
 * POPOVER_TIMEOUT_MS is usePresence's fallback for the exit.
 */
/** The surface of the map popovers and of the search box's message and results: the panels' edge and glass, MAP_POPOVER_RADIUS */
export const MAP_POPOVER_SURFACE = `${MAP_POPOVER_RADIUS} ${PANEL_EDGE} ${DETAIL_PANEL_FILL}`;
export const MAP_POPOVER = `absolute right-0 top-full mt-2 ${MAP_POPOVER_SURFACE}`;
/** A menu over the page (a project tile's "…"): placed and moving as the map popovers, on a solid surface (lines would show through glass) */
export const PAGE_POPOVER = `absolute right-0 top-full mt-2 ${MAP_POPOVER_RADIUS} border border-line bg-panel-solid shadow-lg`;
export const POPOVER_TIMEOUT_MS = 250;
export const POPOVER_MOTION = {
    base: 'origin-top-right transition-[opacity,translate,scale] motion-reduce:transition-none',
    shown: 'translate-y-0 scale-100 opacity-100 duration-180 ease-out',
    hidden: '-translate-y-1 scale-98 opacity-0 duration-150 ease-in',
} as const;

/**
 * State colours shared by the left panel's tabs and the map style menu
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
export const NAV_FOCUS = FOCUS_RING_FLUSH;

/** A tab or map style menu item: its state colours */
export function navItemClass(selected: boolean): string {
    // Offset by 1 px, so the ring stands clear of a selected item too
    return `${NAV_FOCUS} focus-visible:ring-offset-1 ${selected ? NAV_SELECTED : `text-ink ${NAV_HOVER}`}`;
}

/**
 * A label around a radio button (the planner's route options, an exception date's
 * runs / does not run): the whole label is clickable, the chosen one tinted
 */
export function radioOptionClass(selected: boolean): string {
    return `flex items-center gap-2 px-2 py-1 rounded text-xs cursor-pointer ${selected ? 'bg-primary-soft text-primary-soft-ink' : 'text-ink-muted hover:bg-panel-hover'}`;
}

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

/**
 * The editor's stop on the map (StopMarker): a 24 x 24 px transparent hit area
 * (easy to click and drag) around one 18 px dot with a 3 px white ring, scaled
 * around its centre (18 px selected, 9 px otherwise), so growing never moves it.
 * Colours: MAP_THEME.editorStop / editorStopSelected (theme/colors.ts);
 * selected is primary, with a dark edge so it also stands out on the light map.
 */
export const STOP_MARKER_HIT_AREA = 'flex size-6 items-center justify-center';
export function stopMarkerDotClass(selected: boolean, draggable: boolean): string {
    return `size-[18px] rounded-full border-[3px] border-white transition-[transform,background-color] duration-200 motion-reduce:transition-none ${selected
        ? `scale-100 bg-primary ring-1 ring-black/50 ${draggable ? 'shadow-[0_0_8px] shadow-primary/50' : 'shadow-md'}`
        : 'scale-50 bg-ink-muted-fixed'
    }`;
}

/**
 * The projects page: the container its grid measures (a container query, so the gallery
 * shows it as a window that wide), its padding, and the grid of equal cards: one column on
 * phones, two from 640 px (tablets), three from 1120 px, four from 1600 px. Rows are all as
 * tall as the tallest card, at least 18rem.
 */
export const PROJECTS_PAGE = {
    container: '@container',
    inner: 'mx-auto max-w-screen-2xl p-4 @min-[40rem]:p-8',
    grid: 'grid grid-cols-1 auto-rows-fr gap-5 @min-[40rem]:grid-cols-2 @min-[70rem]:grid-cols-3 @min-[100rem]:grid-cols-4',
    card: 'min-h-72',
} as const;

/**
 * A card's open button (its name): an overlay stretches it over the whole card, which gets
 * the shared focus ring. What else the card offers (a menu, a link) sits above it (relative z-10).
 */
export const CARD_OPEN = "rounded outline-none after:absolute after:inset-0 after:rounded-xl after:content-[''] focus-visible:after:ring-2 focus-visible:after:ring-offset-1 focus-visible:after:ring-focus";
