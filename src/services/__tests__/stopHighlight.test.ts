import { describe, expect, it, vi } from 'vitest';
import { stationHighlight, stopHighlight } from '../stopHighlight';

describe('map highlights', () => {
    it('a hovered station row highlights that station, apart from the stop highlight', () => {
        const listener = vi.fn();
        const unsubscribe = stationHighlight.subscribe(listener);
        stationHighlight.set(3);
        expect(stationHighlight.get()).toBe(3);
        expect(stopHighlight.get()).toBeNull();
        stationHighlight.set(3);
        expect(listener).toHaveBeenCalledTimes(1);
        stationHighlight.set(null);
        expect(stationHighlight.get()).toBeNull();
        expect(listener).toHaveBeenCalledTimes(2);
        unsubscribe();
    });
});
