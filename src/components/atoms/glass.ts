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
