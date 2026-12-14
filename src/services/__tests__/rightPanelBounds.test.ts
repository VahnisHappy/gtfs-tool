import { describe, expect, it, vi } from 'vitest';
import { CONTROL_SHIFT_HYSTERESIS, rightPanelBottom, shouldShiftBottomControls } from '../rightPanelBounds';

describe('shouldShiftBottomControls', () => {
    const zoneTop = 700;

    it('keeps the controls in place for a short panel, or none', () => {
        expect(shouldShiftBottomControls({ panelBottom: 400, zoneTop, shifted: false })).toBe(false);
        expect(shouldShiftBottomControls({ panelBottom: null, zoneTop, shifted: true })).toBe(false);
        expect(shouldShiftBottomControls({ panelBottom: 800, zoneTop: null, shifted: false })).toBe(false);
    });

    it('moves them once the panel reaches into the control zone', () => {
        expect(shouldShiftBottomControls({ panelBottom: zoneTop, shifted: false, zoneTop })).toBe(false);
        expect(shouldShiftBottomControls({ panelBottom: zoneTop + 1, shifted: false, zoneTop })).toBe(true);
    });

    it('moves them back only when the panel is clear by the hysteresis', () => {
        expect(shouldShiftBottomControls({ panelBottom: zoneTop - CONTROL_SHIFT_HYSTERESIS + 1, zoneTop, shifted: true })).toBe(true);
        expect(shouldShiftBottomControls({ panelBottom: zoneTop - CONTROL_SHIFT_HYSTERESIS, zoneTop, shifted: true })).toBe(false);
    });
});

describe('rightPanelBottom', () => {
    it('tells subscribers when the bottom edge changes, not when it stays', () => {
        const listener = vi.fn();
        const unsubscribe = rightPanelBottom.subscribe(listener);
        rightPanelBottom.set(500);
        rightPanelBottom.set(500);
        rightPanelBottom.set(null);
        unsubscribe();
        rightPanelBottom.set(600);
        expect(listener).toHaveBeenCalledTimes(2);
        rightPanelBottom.set(null);
    });
});
