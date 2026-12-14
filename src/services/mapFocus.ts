/** Gap between a floating panel and the screen edge, and between panel and map content */
const PANEL_GAP = 12;
/** Widths of the floating panels (Content.tsx w-80; RightPanel.tsx 338 px, every right-hand panel) */
export const PANEL_WIDTH = { left: 320, right: 338 } as const;

/**
 * The map padding that keeps flyTo / fitBounds clear of the floating panels:
 * the left editor panel always, plus a right-hand panel when one is open
 * (detail panels and planner share one width). Each side: gap + panel + gap.
 */
export function panelPadding(rightPanelOpen: boolean) {
    const side = (width: number) => PANEL_GAP + width + PANEL_GAP;
    const right = rightPanelOpen ? side(PANEL_WIDTH.right) : 0;
    return { top: 0, bottom: 0, left: side(PANEL_WIDTH.left), right };
}
