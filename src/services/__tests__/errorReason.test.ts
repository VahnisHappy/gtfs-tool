import { describe, expect, it } from 'vitest';
import { ApiError, errorReason } from '../api';

describe('errorReason', () => {
    it("uses the server's message for an API error, else its status", () => {
        expect(errorReason(new ApiError(409, 'Stop with ID "s1" already exists'))).toBe('Stop with ID "s1" already exists');
        expect(errorReason(new ApiError(500, ''))).toBe('HTTP 500');
    });

    it('names a failed fetch a network error', () => {
        for (const message of ['Failed to fetch', 'Load failed', 'NetworkError when attempting to fetch resource.']) {
            expect(errorReason(new TypeError(message))).toMatch(/^network error/);
        }
    });

    it('keeps the message of any other error', () => {
        expect(errorReason(new TypeError("Cannot read properties of undefined (reading 'id')"))).toBe("Cannot read properties of undefined (reading 'id')");
        expect(errorReason(new Error('boom'))).toBe('boom');
        expect(errorReason('?')).toBe('unknown error');
    });
});
