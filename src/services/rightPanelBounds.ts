/**
 * The open right-hand panel's bottom edge (px from the top of the viewport),
 * or null when none is open. RightPanel keeps it up to date; MapDisplay reads
 * it to move the bottom-right map controls only when the panel reaches them.
 */
let bottom: number | null = null;
const listeners = new Set<() => void>();

export const rightPanelBottom = {
    get: (): number | null => bottom,
    set(value: number | null) {
        if (value === bottom) return;
        bottom = value;
        listeners.forEach(listener => listener());
    },
    subscribe(listener: () => void): () => void {
        listeners.add(listener);
        return () => { listeners.delete(listener); };
    },
};

/** Gap kept between the right panel and the bottom-right map controls */
export const CONTROL_ZONE_GAP = 12;
/** Dead band around the threshold, so a panel edge near it doesn't make the controls flicker */
export const CONTROL_SHIFT_HYSTERESIS = 8;

/**
 * Whether the bottom-right map controls should move left of the right panel.
 * `zoneTop` is the top of the controls (zoom/compass and attribution) minus the
 * gap. They move once the panel's bottom edge reaches into that zone, and move
 * back only when it is clear of it by the hysteresis.
 */
export function shouldShiftBottomControls(s: { panelBottom: number | null, zoneTop: number | null, shifted: boolean }): boolean {
    if (s.panelBottom === null || s.zoneTop === null) return false;
    return s.shifted
        ? s.panelBottom > s.zoneTop - CONTROL_SHIFT_HYSTERESIS
        : s.panelBottom > s.zoneTop;
}
