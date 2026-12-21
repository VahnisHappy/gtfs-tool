/**
 * Panning just enough to bring the selected stop's marker out from under a
 * side panel. Everything is in px within the map's container.
 */

export type Box = { left: number, top: number, right: number, bottom: number };
type Px = { x: number, y: number };

/** Radius of the selected marker with its ring (StopMarker) */
const MARKER_RADIUS = 10;
/** Space left between the revealed marker and a panel, a control or the screen edge */
const REVEAL_GAP = 12;

const covers = (box: Box, { x, y }: Px, margin: number) =>
    x > box.left - margin && x < box.right + margin && y > box.top - margin && y < box.bottom + margin;

/**
 * How far to move the marker at `at`: null when no panel covers any of it (also when it is
 * off screen), otherwise the shortest move to a spot clear of the panels and the map's
 * `controls`, or null when there is none.
 */
export function revealShift(at: Px, panels: readonly Box[], controls: readonly Box[], view: { width: number, height: number }): Px | null {
    const onScreen = at.x >= 0 && at.x <= view.width && at.y >= 0 && at.y <= view.height;
    if (!onScreen || !panels.some(p => covers(p, at, MARKER_RADIUS))) return null;

    const margin = MARKER_RADIUS + REVEAL_GAP;
    const boxes = [...panels, ...controls];
    // The nearest free spot is straight beside, or at a corner of, one of the boxes
    const xs = [at.x, ...boxes.flatMap(b => [b.left - margin, b.right + margin])];
    const ys = [at.y, ...boxes.flatMap(b => [b.top - margin, b.bottom + margin])];
    const spots = xs.flatMap(x => ys.map(y => ({ x, y }))).filter(spot =>
        spot.x >= margin && spot.x <= view.width - margin && spot.y >= margin && spot.y <= view.height - margin
        && !boxes.some(b => covers(b, spot, margin)));
    const distance = (spot: Px) => Math.hypot(spot.x - at.x, spot.y - at.y);
    const nearest = spots.sort((a, b) => distance(a) - distance(b))[0];
    return nearest ? { x: nearest.x - at.x, y: nearest.y - at.y } : null;
}

/**
 * The boxes of the open side panels and of the controls at the top of the map, in the page
 * (elements marked data-covers-map="panel" / "control"), relative to `container`.
 */
export function mapCovers(container: HTMLElement): { panels: Box[], controls: Box[] } {
    const origin = container.getBoundingClientRect();
    const boxes = (kind: 'panel' | 'control') =>
        [...document.querySelectorAll<HTMLElement>(`[data-covers-map="${kind}"]`)].map(el => {
            const rect = el.getBoundingClientRect();
            // A right panel sliding in counts where it ends up: offsetLeft ignores the slide's transform
            const left = (el.tagName === 'ASIDE' ? el.offsetLeft : rect.left) - origin.left;
            return { left, top: rect.top - origin.top, right: left + rect.width, bottom: rect.bottom - origin.top };
        });
    return { panels: boxes('panel'), controls: boxes('control') };
}
