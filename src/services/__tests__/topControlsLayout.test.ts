import { describe, expect, it } from 'vitest';
import { PLAN_BUTTON_FULL_WIDTH, TOP_CONTROL_GAP, TOP_CONTROL_SIZE, planButtonCompact } from '../topControlsLayout';

const FULL_ROW = PLAN_BUTTON_FULL_WIDTH + TOP_CONTROL_GAP + TOP_CONTROL_SIZE;

describe('planButtonCompact', () => {
    it('keeps the label before the room is measured', () => {
        expect(planButtonCompact(null)).toBe(false);
    });

    it('keeps the label while the full row fits', () => {
        expect(planButtonCompact(FULL_ROW)).toBe(false);
        expect(planButtonCompact(FULL_ROW + 200)).toBe(false);
    });

    it('drops the label when the full row would reach the style switcher', () => {
        expect(planButtonCompact(FULL_ROW - 1)).toBe(true);
    });
});
