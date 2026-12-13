/**
 * geoApi.route sends via points and alternatives to the backend
 * (GET /geo/route?from&to&via&alternatives, backend geo.controller.ts).
 * routeSuggestion.test.ts mocks geoApi, so the request itself is tested here.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { geoApi } from '../api';

const ok = () => new Response(JSON.stringify({ code: 'Ok', routes: [] }), {
    status: 200, headers: { 'Content-Type': 'application/json' },
});

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
    fetchMock = vi.fn(async () => ok());
    vi.stubGlobal('fetch', fetchMock);
    // Node has no localStorage; authFetch reads the (absent) token from it
    vi.stubGlobal('localStorage', { getItem: () => null });
});

afterEach(() => {
    vi.unstubAllGlobals();
});

/** The query of the one request made */
function sentQuery(): URLSearchParams {
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const url = new URL(String(fetchMock.mock.calls[0][0]));
    expect(url.pathname).toBe('/geo/route');
    return url.searchParams;
}

describe('geoApi.route', () => {
    it('sends only from and to when there are no options', async () => {
        await geoApi.route([100.5, 13.75], [100.52, 13.75]);
        const q = sentQuery();
        expect(q.get('from')).toBe('100.5,13.75');
        expect(q.get('to')).toBe('100.52,13.75');
        expect(q.has('via')).toBe(false);
        expect(q.has('alternatives')).toBe(false);
    });

    it('sends the via points in order as lon,lat pairs separated by ";"', async () => {
        await geoApi.route([100.5, 13.75], [100.52, 13.75], { via: [[100.51, 13.76], [100.515, 13.74]] });
        expect(sentQuery().get('via')).toBe('100.51,13.76;100.515,13.74');
    });

    it('sends the number of alternatives', async () => {
        await geoApi.route([100.5, 13.75], [100.52, 13.75], { alternatives: 3 });
        expect(sentQuery().get('alternatives')).toBe('3');
    });

    it('sends no via parameter for an empty via list', async () => {
        await geoApi.route([100.5, 13.75], [100.52, 13.75], { via: [] });
        expect(sentQuery().has('via')).toBe(false);
    });
});
