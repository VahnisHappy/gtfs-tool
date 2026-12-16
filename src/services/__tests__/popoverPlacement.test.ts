/**
 * A field's pop-up stays inside the window and the panel, aligned and flipped by the room there is.
 */
import { describe, expect, it } from 'vitest';
import { placePopover } from '../popoverPlacement';

const viewport = { width: 1280, height: 800 };
/** The right-hand panel at full height: 338 px wide, 12 px from the window's edges */
const panel = { left: 930, top: 12, right: 1268, bottom: 788 };
const popover = { width: 274, height: 340 };
const field = (left: number, top: number, width = 146) => ({ left, top, right: left + width, bottom: top + 36 });

describe('placePopover', () => {
    it('opens below the field, from its left edge, when there is room', () => {
        expect(placePopover(field(946, 200), popover, viewport, panel)).toMatchObject({ left: 946, top: 240 });
    });

    it("aligns to the field's right edge without room on the right (the end date)", () => {
        const end = field(1106, 200);
        expect(placePopover(end, popover, viewport, panel).left).toBe(end.right - popover.width);
    });

    it('flips above the field without room below', () => {
        expect(placePopover(field(946, 600), popover, viewport, panel).top).toBe(600 - 4 - popover.height);
    });

    it.each([
        ['a short panel', viewport, { ...panel, bottom: 480 }],
        ['a small window', { width: 360, height: 420 }, { left: 10, top: 12, right: 348, bottom: 408 }],
        ['a window shorter than the pop-up', { width: 1280, height: 300 }, { ...panel, bottom: 288 }],
        ['no panel', viewport, undefined],
    ])('stays inside for any field position: %s', (_, window, area) => {
        const bounds = area ?? { left: 0, top: 0, right: window.width, bottom: window.height };
        for (let left = bounds.left; left <= bounds.right - 146; left += 20) {
            // Also fields scrolled out of the panel's body
            for (let top = bounds.top - 100; top <= bounds.bottom + 100; top += 20) {
                const placed = placePopover(field(left, top), popover, window, area);
                expect(placed.left).toBeGreaterThanOrEqual(bounds.left);
                expect(placed.left + popover.width).toBeLessThanOrEqual(bounds.right);
                expect(placed.top).toBeGreaterThanOrEqual(bounds.top);
                expect(placed.top + Math.min(popover.height, placed.maxHeight)).toBeLessThanOrEqual(bounds.bottom);
            }
        }
    });
});
