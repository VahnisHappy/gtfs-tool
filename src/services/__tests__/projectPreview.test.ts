import { describe, expect, it } from 'vitest';
import { countsText, latestFirst, previewDrawing, shownUrl, webUrl } from '../projectPreview';
import type { AgencyPreviewPayload, PreviewPoint } from '../api';
import type { Agency } from '../../types';

const agency = (id: string): Agency => ({ id: { value: id }, name: { value: id }, url: { value: 'https://example.com' }, timezone: { value: 'UTC' } });
const preview = (routes: AgencyPreviewPayload['routes'], routeCount = routes.length, stopCount = 10, tripCount = 0): AgencyPreviewPayload =>
    ({ agency_id: 'a', route_count: routeCount, stop_count: stopCount, trip_count: tripCount, routes });
/** viewBox "x y width height" as numbers */
const box = (p: AgencyPreviewPayload) => previewDrawing(p)!.viewBox.split(' ').map(Number);

describe('latestFirst', () => {
    const list = ['a', 'b', 'c', 'd'].map(agency);
    it('puts the project opened last first; the others keep the API order', () => {
        expect(latestFirst(list, 'c').map(a => a.id.value)).toEqual(['c', 'a', 'b', 'd']);
    });
    it('without one (or one deleted since), keeps the API order', () => {
        expect(latestFirst(list, null).map(a => a.id.value)).toEqual(['a', 'b', 'c', 'd']);
        expect(latestFirst(list, 'gone').map(a => a.id.value)).toEqual(['a', 'b', 'c', 'd']);
    });
});

describe('countsText', () => {
    const line = { route_id: 'R1', color: '#FF0000', path: [[24.9, 60.1], [24.95, 60.12]] as PreviewPoint[] };
    it('says routes, stops and trips, one and many', () => {
        expect(countsText(preview([line], 8, 106, 1))).toBe('8 routes, 106 stops, 1 trip');
        expect(countsText(preview([line], 1, 1, 0))).toBe('1 route, 1 stop, 0 trips');
        expect(countsText(preview([line], 2, 31, 240))).toBe('2 routes, 31 stops, 240 trips');
    });
    it('routes without lines, and none at all', () => {
        expect(countsText(preview([], 12, 40))).toBe('12 routes, no lines drawn');
        expect(countsText(preview([], 0, 4))).toBe('no routes yet');
    });
});

describe('the url', () => {
    it('is shown without "https://", "http://", "www." and a lone trailing "/"', () => {
        expect(shownUrl('https://www.hsl.fi/en')).toBe('hsl.fi/en');
        expect(shownUrl('http://example.com/')).toBe('example.com');
        expect(shownUrl('https://example.com/a/')).toBe('example.com/a/');
        expect(shownUrl(' feeder lines site ')).toBe('feeder lines site');
    });
    it('is a link only when it is a web address', () => {
        expect(webUrl('https://www.hsl.fi/en')).toBe('https://www.hsl.fi/en');
        expect(webUrl('http://example.com')).toBe('http://example.com/');
        for (const bad of ['', 'hsl.fi', 'feeder lines site', 'javascript:alert(1)', 'mailto:a@b.fi', 'https://localhost', 'ftp://example.com'])
            expect(webUrl(bad)).toBeNull();
    });
});

describe('previewDrawing', () => {
    it('nothing to draw without a line', () => {
        expect(previewDrawing(preview([], 3))).toBeNull();
    });

    it('keeps the proportions: longitude scaled by the cosine of the latitude', () => {
        // At 60° north a degree of longitude is half a degree of latitude: 0.02° east = 0.01° north
        const square = preview([{ route_id: 'R', color: null, path: [[24.90, 60.00], [24.92, 60.01]] }]);
        const [, , width, height] = box(square);
        expect(width / height).toBeCloseTo(1, 1);
    });

    it('north is up, and each route keeps its own colour (null: the theme colour)', () => {
        const drawing = previewDrawing(preview([
            { route_id: 'north', color: '#00985F', path: [[24.9, 60.0], [24.9, 60.1]] },
            { route_id: 'grey', color: null, path: [[24.9, 60.0], [25.0, 60.0]] },
        ]))!;
        expect(drawing.routes.map(r => r.color)).toEqual(['#00985F', null]);
        const north = drawing.routes[0];
        // Its end (further north) is higher up: a smaller y
        expect(north.end[1]).toBeLessThan(north.start[1]);
    });

    it('a straight east–west line still gets room across it', () => {
        const [, , width, height] = box(preview([{ route_id: 'R', color: null, path: [[24.9, 60.1], [25.1, 60.1]] }]));
        expect(height / width).toBeGreaterThan(0.2);
    });

    it('rounds the corners (more points than the line had at a turn)', () => {
        const drawing = previewDrawing(preview([{ route_id: 'R', color: null, path: [[24.9, 60.1], [24.91, 60.1], [24.91, 60.11]] }]))!;
        expect(drawing.routes[0].d.split(' L').length).toBeGreaterThan(3);
    });
});
