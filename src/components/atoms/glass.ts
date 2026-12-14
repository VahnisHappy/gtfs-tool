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
 * The editor panels themselves (left tab panel, right detail panels): almost
 * opaque, light blur, subtle border. PANEL_FILL may need a layer of its own
 * for the same reason as GLASS_FILL (see above).
 */
export const PANEL_FRAME = 'rounded-xl border border-surface-glass-border shadow-lg ink-panel';
export const PANEL_FILL = 'bg-surface-glass backdrop-blur-sm';

/**
 * The floating tab panel (left): lighter, diffuse frosted glass, tuned by the
 * --glass-* variables of index.css. TAB_PANEL_FILL goes on a layer of its own
 * (see above) and carries the glass-edge highlight along the top.
 */
export const TAB_PANEL_FRAME = 'rounded-xl border border-surface-glass-border shadow-lg ink-panel';
export const TAB_PANEL_FILL = 'bg-panel-glass backdrop-blur-[var(--glass-blur)] backdrop-saturate-[var(--glass-saturate)] inset-shadow-[0_1px_0_var(--color-panel-glass-highlight)]';
