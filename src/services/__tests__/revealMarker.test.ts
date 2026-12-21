/** Panning a selected stop out from under a side panel: when, and how far */
import { describe, expect, it } from 'vitest';
import { revealShift } from '../revealMarker';

const view = { width: 1440, height: 900 };
const left = { left: 12, top: 12, right: 332, bottom: 852 };
const right = { left: 1090, top: 12, right: 1428, bottom: 512 };
const shift = (x: number, y: number, controls: Parameters<typeof revealShift>[2] = []) => revealShift({ x, y }, [left, right], controls, view);

describe('revealShift', () => {
    it('is null for a marker that is clear of the panels, or off screen', () => {
        expect(shift(700, 400)).toBeNull();
        expect(shift(342, 400)).toBeNull();
        expect(shift(-20, 400)).toBeNull();
        // Below a panel that ends higher up
        expect(shift(1200, 600)).toBeNull();
    });

    it('moves it the shortest way out, also when only its edge is covered', () => {
        expect(shift(300, 400)).toEqual({ x: 54, y: 0 });
        expect(shift(340, 400)).toEqual({ x: 14, y: 0 });
        expect(shift(1100, 200)).toEqual({ x: -32, y: 0 });
        expect(shift(1250, 500)).toEqual({ x: 0, y: 34 });
    });

    it('does not put it under the controls at the top of the map', () => {
        const controls = { left: 900, top: 12, right: 1080, bottom: 52 };
        const moved = shift(1100, 30, [controls])!;
        expect({ x: 1100 + moved.x, y: 30 + moved.y }).toEqual({ x: 1068, y: 74 });
    });

    it('stays put when there is no free spot', () => {
        expect(revealShift({ x: 100, y: 100 }, [{ left: 0, top: 0, right: 390, bottom: 800 }], [], { width: 400, height: 800 })).toBeNull();
    });
});
