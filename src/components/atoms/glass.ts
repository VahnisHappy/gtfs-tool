/**
 * The frosted-glass surface shared by the floating editor panel and the map
 * controls (style switcher, search). Colours are the theme tokens of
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
export const PANEL_FRAME = 'rounded-xl border border-surface-glass-border shadow-lg ink-panel';
export const PANEL_FILL = 'bg-panel-glass backdrop-blur-[var(--glass-blur)] backdrop-saturate-[var(--glass-saturate)] inset-shadow-[0_1px_0_var(--color-panel-glass-highlight)]';
/** The right-hand panels (detail panels, planner): the same glass, whiter (panel-glass-detail) */
export const DETAIL_PANEL_FILL = 'bg-panel-glass-detail backdrop-blur-[var(--glass-blur)] backdrop-saturate-[var(--glass-saturate)] inset-shadow-[0_1px_0_var(--color-panel-glass-highlight)]';

/**
 * The top map controls (style switcher, "plan stations", search): one shape so
 * they can't drift apart. 38 px high, the style switcher's height (4 px padding
 * around 28 px items, 1 px border), with the glass frame's radius, border and shadow.
 * MAP_CONTROL_SHAPE has no colours (the orange "plan stations" adds its own);
 * MAP_CONTROL is the glass version.
 */
export const MAP_CONTROL_SHAPE = 'h-9.5 rounded-xl border shadow-lg';
export const MAP_CONTROL = `${MAP_CONTROL_SHAPE} border-glass-border ${GLASS_FILL}`;
