/**
 * The app's colours: the one source for Mapbox layers, map markers and legends.
 *
 * The UI tokens (THEME_TOKENS) are repeated as CSS variables in src/index.css
 * (`:root` for light, `.dark` for dark), which Tailwind reads through
 * `@theme inline`. The two MUST MATCH: theme/__tests__/colors.test.ts fails
 * when they don't.
 *
 * Not here on purpose: POI category colours (data/index.ts), the method
 * colours of the batch experiments (constants/methods.ts), and route colours
 * that come from GTFS `route_color`.
 */

/** The brand palette */
export const PALETTE = {
    /** Filled buttons, light links and focus rings, the selected stop */
    primary: '#0055aa',
    primaryHover: '#004488',
    /** Selected tab and rows, hover tints, dark links and focus. Never with white text */
    ice: '#c7dfff',
    /** Ice halfway to white: the route maps on the projects page's cards */
    iceLight: '#e3efff',
    /** Ice's light tint a little darker: the map's hover on a project card */
    iceLightHover: '#d3e6ff',
    /** Loading spinners only. Never with white text, never as light text, never for stops or routes */
    teal: '#00aaaa',
    /** The "plan stations" map button only (primary text, icon and border) */
    lime: '#e4ff58',
    limeHover: '#d3f03a',
    /** The drawn area and the corridor outline (light). Never with white text */
    periwinkle: '#6080c5',
    surface: '#f5f5f5',
    /** The light dashboard and left-panel headers */
    headerTint: '#f7f6f4',
    line: '#cccccc',
    // Warm neutral greys
    ink: '#1f1d1a',
    inkMuted: '#5f5a52',
    /** Alternative routes and placeholders */
    inkSubtle: '#6f6a61',
    /** Field borders (light): 1 px, at least 3:1 on the field and the panel */
    fieldBorder: '#918c82',
    successSoft: '#d1ffdd',
    /** The planner's saved notice (white text, 5.15:1) */
    success: '#2e7d24',
    /** Error text and destructive fills: 6.0:1 on white, white text 6.0:1 */
    danger: '#c9030c',
    route: '#4a4640',
    stopGravity: '#00695c',
    stopGrid: '#5b2a6e',
    stopReal: '#4a4640',
    white: '#ffffff',
    /** The dark theme's text */
    paper: '#f5f5f5',
} as const;

/** Light text on a dark surface (the dark theme's ink) */
const DARK_INK = PALETTE.paper;

/**
 * The UI tokens, by CSS variable name (without `--`). `dark` lists only the
 * values that differ in the dark theme.
 */
export const THEME_TOKENS = {
    light: {
        // Filled buttons (white text); the same in both themes
        primary: PALETTE.primary,
        'primary-hover': PALETTE.primaryHover,
        // Links and primary-coloured text
        'primary-ink': PALETTE.primary,
        // Links on the glass panels; set as primary-ink inside them
        'primary-ink-glass': PALETTE.primary,
        // Keyboard focus rings
        focus: PALETTE.primary,
        // Selected rows and options (planner results included), and their text
        'primary-soft': PALETTE.ice,
        'primary-soft-ink': PALETTE.ink,
        // The selected row's edge bar
        'row-bar': PALETTE.primary,
        // Loading spinners (always next to their text)
        spinner: PALETTE.teal,
        // The dashboard header and the light left-panel header: warm off-white with ink text, primary focus rings
        header: PALETTE.headerTint,
        'header-ink': PALETTE.ink,
        'header-focus': PALETTE.primary,
        // The "plan stations" map button only: lime with primary text, icon and border
        plan: PALETTE.lime,
        'plan-hover': PALETTE.limeHover,
        'plan-ink': PALETTE.primary,
        // The drawn area and the corridor outline (map legend; the same values as MAP_THEME.area)
        area: PALETTE.periwinkle,
        // Dark text in both themes: on success-soft and white pop-ups
        'ink-fixed': PALETTE.ink,
        'ink-muted-fixed': PALETTE.inkMuted,
        // Page background (cards stay white)
        surface: PALETTE.surface,
        // Dividers and decorative borders
        line: PALETTE.line,
        // Input, select and checkbox borders
        'input-border': PALETTE.fieldBorder,
        ink: PALETTE.ink,
        'ink-muted': PALETTE.inkMuted,
        'success-soft': PALETTE.successSoft,
        // The planner's saved notice and its text; the same in both themes
        success: PALETTE.success,
        'success-ink': PALETTE.white,
        // Destructive fills (white text); the same in both themes
        danger: PALETTE.danger,
        // Error text
        'danger-ink': PALETTE.danger,
        placeholder: PALETTE.inkSubtle,
        // The A and B pins: fill, and their letter and outline
        anchor: PALETTE.white,
        'anchor-ink': PALETTE.ink,
        // Map legends (the same values as MAP_THEME)
        route: PALETTE.route,
        'route-alt': PALETTE.inkSubtle,
        'stop-gravity': PALETTE.stopGravity,
        'stop-grid': PALETTE.stopGrid,
        'stop-grid-outline': PALETTE.white,
        'stop-real': PALETTE.stopReal,
        // Hover of the tabs, the map style control and list rows (ice at 50 %), and its text
        'nav-hover': 'rgb(199 223 255 / 0.5)',
        'nav-hover-ink': PALETTE.ink,
        // Selected tab and map style: the same in both themes
        'nav-selected': PALETTE.ice,
        'nav-selected-ink': PALETTE.primary,
        // The projects page: a card's map area, and its hover
        tile: PALETTE.iceLight,
        'tile-hover': PALETTE.iceLightHover,
    },
    dark: {
        'primary-ink': PALETTE.ice,
        'primary-ink-glass': PALETTE.ice,
        focus: PALETTE.ice,
        // Selected rows: ice at 25 % with white text
        'primary-soft': 'rgb(199 223 255 / 0.25)',
        'primary-soft-ink': PALETTE.white,
        'row-bar': PALETTE.ice,
        // The left-panel header in dark is the panel tint; its focus ring stays ice
        'header-focus': PALETTE.ice,
        line: 'rgb(255 255 255 / 0.15)',
        'input-border': '#a39e94',
        ink: DARK_INK,
        'ink-muted': '#d6d1c7',
        'danger-ink': '#fca5a5',
        placeholder: '#b8b3a8',
        anchor: PALETTE.ink,
        'anchor-ink': PALETTE.white,
        route: '#d6d1c7',
        'route-alt': '#a39e94',
        'nav-hover': 'rgb(199 223 255 / 0.15)',
        'nav-hover-ink': PALETTE.white,
        area: PALETTE.ice,
        tile: 'rgb(199 223 255 / 0.12)',
        'tile-hover': 'rgb(199 223 255 / 0.2)',
    },
} as const;

/** Marker shapes on the map, one per kind of stop */
export type StopShape = 'circle' | 'square' | 'triangle';

/** A stop marker: fill, outline, shape and number colour */
type StopStyle = { fill: string; outline: string; shape: StopShape; text: string };

type MapTheme = {
    /** The planned or suggested route line */
    route: string;
    /** Suggested routes that weren't picked: dashed, thinner than the route */
    routeAlt: string;
    /** The drawn area and the 700 m corridor around the route */
    area: string;
    /** A and B: pin, its outline, its letter */
    anchor: { fill: string; outline: string; text: string };
    /** Imported GTFS stops shown in the planner */
    realStop: StopStyle;
    /** Planned stations, by the method that placed them */
    gravity: StopStyle;
    grid: StopStyle;
    /** The editor's own stops (DOM markers) */
    editorStop: { fill: string; ring: string };
    editorStopSelected: { fill: string; ring: string };
    /** Stop names and POI names on the map */
    label: { text: string; halo: string };
};

export const MAP_THEME: { light: MapTheme; dark: MapTheme } = {
    light: {
        route: PALETTE.route,
        routeAlt: PALETTE.inkSubtle,
        area: PALETTE.periwinkle,
        anchor: { fill: PALETTE.white, outline: PALETTE.ink, text: PALETTE.ink },
        realStop: { fill: PALETTE.stopReal, outline: PALETTE.white, shape: 'triangle', text: PALETTE.white },
        gravity: { fill: PALETTE.stopGravity, outline: PALETTE.white, shape: 'circle', text: PALETTE.white },
        grid: { fill: PALETTE.stopGrid, outline: PALETTE.white, shape: 'square', text: PALETTE.white },
        editorStop: { fill: PALETTE.inkMuted, ring: PALETTE.white },
        editorStopSelected: { fill: PALETTE.primary, ring: PALETTE.white },
        label: { text: PALETTE.ink, halo: PALETTE.white },
    },
    dark: {
        route: THEME_TOKENS.dark.route,
        routeAlt: THEME_TOKENS.dark['route-alt'],
        area: PALETTE.ice,
        anchor: { fill: PALETTE.ink, outline: PALETTE.white, text: PALETTE.white },
        realStop: { fill: PALETTE.stopReal, outline: PALETTE.white, shape: 'triangle', text: PALETTE.white },
        gravity: { fill: PALETTE.stopGravity, outline: PALETTE.white, shape: 'circle', text: PALETTE.white },
        grid: { fill: PALETTE.stopGrid, outline: PALETTE.white, shape: 'square', text: PALETTE.white },
        editorStop: { fill: PALETTE.inkMuted, ring: PALETTE.white },
        editorStopSelected: { fill: PALETTE.primary, ring: PALETTE.white },
        label: { text: DARK_INK, halo: PALETTE.ink },
    },
};

/** WCAG contrast of two #rrggbb colours (the # may be missing, as in a GTFS route_color); 1 for one that isn't a colour */
export function contrastRatio(a: string, b: string): number {
    const lum = (colour: string) => {
        const hex = colour.replace(/^#/, '');
        if (!/^[0-9a-f]{6}$/i.test(hex)) return null;
        const [r, g, bl] = [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
            .map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
    };
    const [la, lb] = [lum(a), lum(b)];
    if (la === null || lb === null) return 1;
    const [hi, lo] = la > lb ? [la, lb] : [lb, la];
    return (hi + 0.05) / (lo + 0.05);
}

/**
 * The map's land, as Mapbox's light-v11 and dark-v11 styles draw it (measured from the
 * rendered map): what a route line is seen against, and the dark map's line casing
 */
export const MAP_LAND = { light: '#f6f6f6', dark: '#292929' } as const;

/** The edge drawn on each side of a route line: white on the light and streets maps, the land on the dark one */
export const ROUTE_CASING = { light: PALETTE.white, dark: MAP_LAND.dark } as const;

/** The colours a route can be given from the colour picker, in its order */
export const ROUTE_COLOR_CHOICES = [
    '#FF3B30', '#FF9500', '#FFCC00', '#34C759', '#00C7BE', '#007AFF',
    '#5856D6', '#AF52DE', '#FF2D55', '#A2845E', '#8E8E93', '#1C1C1E',
] as const;

/** The choices a new route is given: those at least 3:1 against the light map's land */
export const NEW_ROUTE_COLORS = ROUTE_COLOR_CHOICES.filter(c => contrastRatio(c, MAP_LAND.light) >= 3);

/**
 * A new route's colour: the first of NEW_ROUTE_COLORS no route uses yet; when all are
 * used, the least used one (the first of those). `used`: the other routes' colours
 * (with or without '#', any case)
 */
export function newRouteColor(used: readonly string[]): string {
    const count = new Map<string, number>(NEW_ROUTE_COLORS.map(c => [c.toLowerCase(), 0]));
    for (const colour of used) {
        const key = `#${colour.replace(/^#/, '')}`.toLowerCase();
        if (count.has(key)) count.set(key, count.get(key)! + 1);
    }
    let best: string = NEW_ROUTE_COLORS[0];
    for (const c of NEW_ROUTE_COLORS) if (count.get(c.toLowerCase())! < count.get(best.toLowerCase())!) best = c;
    return best;
}
