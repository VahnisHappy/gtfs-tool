import { describe, expect, it } from 'vitest';
import { nextPresencePhase } from '../usePresence';

describe('nextPresencePhase', () => {
    it('enters from hidden and exits from shown', () => {
        expect(nextPresencePhase('hidden', true, false)).toBe('enter');
        expect(nextPresencePhase('shown', false, false)).toBe('exit');
    });

    it('reverses an exit when opened again, and an enter when closed again', () => {
        expect(nextPresencePhase('exit', true, false)).toBe('shown');
        expect(nextPresencePhase('enter', false, false)).toBe('exit');
    });

    it('switches at once with reduced motion', () => {
        expect(nextPresencePhase('hidden', true, true)).toBe('shown');
        expect(nextPresencePhase('shown', false, true)).toBe('hidden');
        expect(nextPresencePhase('exit', false, true)).toBe('hidden');
    });

    it('stays hidden when closed while hidden', () => {
        expect(nextPresencePhase('hidden', false, false)).toBe('hidden');
    });
});
