import { describe, expect, it, vi } from 'vitest';
import { addMissingStopIcons, parseStopIconId, squareBox, stopIconId } from '../stopIcons';
import type { IconMap } from '../stopIcons';
import { MAP_THEME } from '../../theme/colors';

describe('stop icon ids', () => {
    it('name everything needed to draw the icon, and read back', () => {
        const icon = { ...MAP_THEME.light.grid, size: 22 };
        expect(parseStopIconId(stopIconId(icon))).toEqual({ shape: 'square', fill: icon.fill, outline: icon.outline, size: 22 });
    });

    it('ignore images that are not stop icons', () => {
        expect(parseStopIconId('marker-15')).toBeNull();
        expect(parseStopIconId('stop-icon|hexagon|#000|#fff|10')).toBeNull();
        expect(parseStopIconId('stop-icon|circle|#000|#fff|0')).toBeNull();
    });

    it('a square is the same visual size as the circle in its box, centred', () => {
        const { x, side, radius } = squareBox(22, 1);
        expect(side).toBeCloseTo(18);
        expect(x * 2 + side).toBeCloseTo(22);
        expect(radius).toBeGreaterThan(0);
    });

    it('each kind of stop has its own shape, in both themes', () => {
        for (const theme of [MAP_THEME.light, MAP_THEME.dark]) {
            expect([theme.gravity.shape, theme.grid.shape, theme.realStop.shape]).toEqual(['circle', 'square', 'triangle']);
            expect(theme.gravity.outline).toBe('#ffffff');
            expect(theme.realStop.outline).toBe('#ffffff');
        }
        // Grid-SA: purple with a white outline and number in both themes
        for (const theme of [MAP_THEME.light, MAP_THEME.dark]) {
            expect(theme.grid).toEqual({ fill: '#5b2a6e', outline: '#ffffff', shape: 'square', text: '#ffffff' });
        }
    });
});

describe('addMissingStopIcons', () => {
    const fakeMap = () => {
        const listeners: ((e: { id: string }) => void)[] = [];
        return {
            listeners,
            hasImage: vi.fn(() => false),
            addImage: vi.fn(),
            on: vi.fn((_t: string, l: (e: { id: string }) => void) => listeners.push(l)),
            off: vi.fn(),
        };
    };

    it('leaves other images alone and stops listening on cleanup', () => {
        const map = fakeMap();
        const stop = addMissingStopIcons(map as unknown as IconMap);
        map.listeners[0]({ id: 'marker-15' });
        expect(map.addImage).not.toHaveBeenCalled();
        stop();
        expect(map.off).toHaveBeenCalledWith('styleimagemissing', map.listeners[0]);
    });
});
