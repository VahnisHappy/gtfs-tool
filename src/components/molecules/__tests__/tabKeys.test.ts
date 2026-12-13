import { describe, expect, it } from 'vitest';
import { tabIndexForKey } from '../tabKeys';

describe('tab list keyboard navigation', () => {
    it('Left/Right move one tab and wrap around', () => {
        expect(tabIndexForKey('ArrowRight', 0, 6)).toBe(1);
        expect(tabIndexForKey('ArrowRight', 5, 6)).toBe(0);
        expect(tabIndexForKey('ArrowLeft', 3, 6)).toBe(2);
        expect(tabIndexForKey('ArrowLeft', 0, 6)).toBe(5);
    });

    it('Home/End go to the first and last tab', () => {
        expect(tabIndexForKey('Home', 4, 6)).toBe(0);
        expect(tabIndexForKey('End', 1, 6)).toBe(5);
    });

    it('other keys (Enter/Space activate natively, Tab leaves the list) do not move focus', () => {
        for (const key of ['Enter', ' ', 'Tab', 'ArrowUp', 'ArrowDown', 'a']) {
            expect(tabIndexForKey(key, 2, 6)).toBeNull();
        }
        expect(tabIndexForKey('ArrowRight', 0, 0)).toBeNull();
    });
});
