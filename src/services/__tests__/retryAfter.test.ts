import { describe, expect, it } from 'vitest';
import { parseRetryAfter } from '../api';

describe('parseRetryAfter', () => {
    it('reads delta-seconds and HTTP dates; ignores missing or invalid values', () => {
        const now = Date.parse('Fri, 09 Oct 2026 12:00:00 GMT');
        expect(parseRetryAfter('7', now)).toBe(7000);
        expect(parseRetryAfter('Fri, 09 Oct 2026 12:00:30 GMT', now)).toBe(30000);
        expect(parseRetryAfter('Fri, 09 Oct 2026 11:00:00 GMT', now)).toBe(0); // already past
        expect(parseRetryAfter(null, now)).toBeUndefined();
        expect(parseRetryAfter('soon', now)).toBeUndefined();
        expect(parseRetryAfter('-3', now)).toBeUndefined();
    });
});
