// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
    DRAW_MS, FINISHED_MS, SHAPE_IN_MS, drawingFileName, frameAt, loadLoaderDrawings, parseLoaderDrawing, pathPoints, revealFor,
} from '../loaderDrawings';
import type { LineReveal } from '../loaderDrawings';
import { poi_categories } from '../../../data';

/** The drawing files as they are shipped */
const FILES = import.meta.glob<string>('../../../assets/loaders/*.svg', { query: '?raw', import: 'default', eager: true });

/** A point is inside what a reveal uncovers when it finishes */
function covers(reveal: LineReveal, [px, py]: [number, number]): boolean {
    if (reveal.kind === 'circle') return Math.hypot(px - reveal.cx, py - reveal.cy) <= reveal.r + 1e-9;
    if (reveal.kind === 'stroke') return true;
    const { x1, y1, x2, y2, width, length } = reveal;
    const ux = (x2 - x1) / length, uy = (y2 - y1) / length;
    const along = (px - x1) * ux + (py - y1) * uy;
    const across = Math.abs(-(px - x1) * uy + (py - y1) * ux);
    return along >= -1e-9 && along <= length + 1e-9 && across <= width / 2 + 1e-9;
}

const SAMPLE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
<g id="sample">
  <rect width="120" height="120" fill="white"/>
  <path id="shape" d="M10 10h100v100h-100z" fill="#123456"/>
  <g id="line">
    <path d="M20 50L100 50L100 52L20 52Z" fill="black"/>
    <g id="nested"><path d="M60 60c10 0 10 20 0 20c-10 0 -10 -20 0 -20z" fill="black"/></g>
    <path d="M20 90L100 90" stroke="black" stroke-width="2" fill="none"/>
  </g>
</g></svg>`;

describe('path points', () => {
    it('reads absolute and relative commands, H, V and Z', () => {
        expect(pathPoints('M1 2L3 4H10V20Z')).toEqual([[1, 2], [3, 4], [10, 4], [10, 20]]);
        expect(pathPoints('m1 2l3 4h1v-1zm1 1l1 1')).toEqual([[1, 2], [4, 6], [5, 6], [5, 5], [2, 3], [3, 4]]);
        // compact numbers as the optimiser writes them: ".5.5" is two numbers, "-.5" a negative one
        expect(pathPoints('M1 1c.5.5-.5 1 0 2')).toEqual([[1, 1], [1.5, 1.5], [0.5, 2], [1, 3]]);
    });
});

describe('reveals', () => {
    it('a long thin path: a sweep along it, from the end where it starts, covering it', () => {
        const points = pathPoints('M100 50L20 50L20 52L100 52Z');
        const reveal = revealFor(points);
        expect(reveal.kind).toBe('sweep');
        if (reveal.kind !== 'sweep') return;
        expect(reveal.x1).toBeGreaterThan(reveal.x2); // starts at x 100, where the path does
        expect(points.every(p => covers(reveal, p))).toBe(true);
    });

    it('a roundish path: a circular sweep that covers it', () => {
        const points = pathPoints('M60 60c10 0 10 20 0 20c-10 0 -10 -20 0 -20z');
        const reveal = revealFor(points);
        expect(reveal.kind).toBe('circle');
        expect(points.every(p => covers(reveal, p))).toBe(true);
    });
});

describe('a drawing', () => {
    const drawing = parseLoaderDrawing(SAMPLE, 'education');

    it('the shape is every filled path outside "line", without the white background', () => {
        expect(drawing.shape).toEqual([{ d: 'M10 10h100v100h-100z' }]);
    });

    it('the lines in file order, nested groups included; a real stroke draws itself', () => {
        expect(drawing.lines.map(l => l.reveal.kind)).toEqual(['sweep', 'circle', 'stroke']);
        expect(drawing.lines[2].reveal).toEqual({ kind: 'stroke', strokeWidth: 2 });
    });

    it('the lines draw one after another over the drawing time', () => {
        expect(drawing.lines[0].start).toBe(0);
        drawing.lines.slice(1).forEach((l, i) => expect(l.start).toBeCloseTo(drawing.lines[i].end));
        expect(drawing.lines.at(-1)!.end).toBe(DRAW_MS);
    });

    it('frames: the shape fades in, then each line in turn; finished, all of it', () => {
        expect(frameAt(drawing, 0)).toEqual({ shape: 0, lines: [0, 0, 0] });
        expect(frameAt(drawing, SHAPE_IN_MS).shape).toBe(1);
        const mid = frameAt(drawing, SHAPE_IN_MS + (drawing.lines[1].start + drawing.lines[1].end) / 2);
        expect(mid.lines[0]).toBe(1);
        expect(mid.lines[1]).toBeCloseTo(0.5);
        expect(mid.lines[2]).toBe(0);
        expect(frameAt(drawing, FINISHED_MS)).toEqual({ shape: 1, lines: [1, 1, 1] });
    });
});

describe('the shipped drawings', () => {
    const files = Object.entries(FILES).map(([path, svg]) => [path.split('/').pop()!.replace(/\.svg$/, ''), svg] as const);

    it('every file is named after a POI category (spaces as dashes)', () => {
        const names = poi_categories.map(c => drawingFileName(c.id));
        expect(files.map(([name]) => name).filter(name => !names.includes(name))).toEqual([]);
    });

    it.each(files)('%s: has a shape and lines, and each line\'s mask covers all of it', (name, svg) => {
        const drawing = parseLoaderDrawing(svg, name);
        expect(drawing.shape.length).toBeGreaterThan(0);
        expect(drawing.lines.length).toBeGreaterThan(0);
        for (const line of drawing.lines) {
            expect(pathPoints(line.d).every(p => covers(line.reveal, p))).toBe(true);
        }
        expect(svg).not.toMatch(/fill="white"/); // the background is gone
    });

    it('load in the categories\' order, once', async () => {
        const first = loadLoaderDrawings();
        expect(loadLoaderDrawings()).toBe(first);
        const drawings = await first;
        const order = poi_categories.map(c => c.id).filter(id => drawings.some(d => d.category === id));
        expect(drawings.map(d => d.category)).toEqual(order);
        expect(drawings.find(d => d.category === 'public service')).toBeDefined();
    });
});
