import { describe, expect, it } from 'vitest';
import type { Route } from '../../types';
import { placeholderSide, stepIndex, transfersAt } from '../stripMap';

const route = (id: string, name: string, color: string, stopIds: string[], edit = false): Route => ({
    id: { value: id, error: false }, name: { value: name, error: false }, routeType: 3, color,
    stopIds, path: [], edit, isNew: false,
});

describe('transfersAt', () => {
    const routes = [
        route('r1', 'Red', '#ff0000', ['a', 'b']),
        route('r2', '', 'ff00ff', ['b']),
        route('editing', 'Me', '#000000', ['a', 'b'], true),
        route('r3', 'Blue', '', ['c']),
    ];
    it('lists the other routes at a stop, short name or else ID, with their colour', () => {
        expect(transfersAt('b', routes)).toEqual([
            { id: 'r1', label: 'Red', color: '#ff0000' },
            { id: 'r2', label: 'r2', color: '#ff00ff' },
        ]);
    });
    it('leaves out the route being edited, and a stop on no other route has none', () => {
        expect(transfersAt('a', routes).map(t => t.id)).toEqual(['r1']);
        expect(transfersAt('z', routes)).toEqual([]);
    });
});

describe('keyboard and drag reordering', () => {
    it('Alt+arrow moves one place, not past either end', () => {
        expect(stepIndex(1, -1, 3)).toBe(0);
        expect(stepIndex(0, -1, 3)).toBeNull();
        expect(stepIndex(2, 1, 3)).toBeNull();
    });
    it('the drop placeholder sits where the row will land', () => {
        expect(placeholderSide(0, 2)).toBe('after');
        expect(placeholderSide(3, 1)).toBe('before');
        expect(placeholderSide(1, 1)).toBeNull();
    });
});
