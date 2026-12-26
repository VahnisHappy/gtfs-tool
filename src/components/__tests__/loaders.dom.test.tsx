// @vitest-environment jsdom
/**
 * The planner's loading states: the scan's drawings (after a moment, looping,
 * still with reduced motion, stopped on unmount) and the plan's progress row.
 * Both keep the drawing from screen readers and announce only the stage.
 */

import '../../test/dom';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import ScanProgress from '../organisms/planner/ScanProgress';
import PlanProgressRow from '../organisms/planner/PlanProgressRow';
import { loadLoaderDrawings } from '../../services/planner/loaderDrawings';
import type { LoaderDrawing } from '../../services/planner/loaderDrawings';

let drawings: LoaderDrawing[];
beforeAll(async () => { drawings = await loadLoaderDrawings(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const wait = (ms: number) => act(() => new Promise(resolve => setTimeout(resolve, ms)));
const drawing = (container: HTMLElement) => container.querySelector('svg[data-category]');

/** Motion allowed (the test setup reports reduced motion by default) */
function allowMotion() {
    vi.spyOn(window, 'matchMedia').mockImplementation(query => ({
        matches: false, media: query, onchange: null, addListener: () => {}, removeListener: () => {},
        addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
    }) as MediaQueryList);
}

describe('scanning places', () => {
    it('shows the drawing after 300 ms, hidden from screen readers; they hear only the stage', async () => {
        const { container } = render(<ScanProgress label="scanning places" startedAt={Date.now() - 83_000} onCancel={() => {}} />);
        expect(drawing(container)).toBeNull();
        const room = container.querySelector('.size-30');
        expect(room).not.toBeNull(); // its room is there from the start: the text never moves
        screen.getByText(/^scanning places\.\.\./);
        await wait(350);
        expect(container.querySelector('.size-30')).toBe(room);
        expect(room!.contains(drawing(container))).toBe(true);
        expect(drawing(container)?.getAttribute('aria-hidden')).toBe('true');
        expect(screen.getByRole('status').textContent).toBe('scanning places'); // not the elapsed time
    });

    it('with reduced motion: one still, finished drawing and no animation frames', async () => {
        const frame = vi.spyOn(window, 'requestAnimationFrame');
        const { container } = render(<ScanProgress label="scanning places" startedAt={Date.now()} onCancel={() => {}} />);
        await wait(350);
        const svg = drawing(container)!;
        expect(svg.getAttribute('data-category')).toBe(drawings[0].category);
        expect(svg.querySelectorAll('path[class^="fill-ink"], path[class^="stroke-ink"]')).toHaveLength(drawings[0].lines.length);
        expect(svg.querySelectorAll('[mask], mask')).toHaveLength(0);
        expect(frame).not.toHaveBeenCalled();
    });

    it('plays a loop of animation frames and stops it at once on unmount', async () => {
        allowMotion();
        const frame = vi.spyOn(window, 'requestAnimationFrame');
        const stop = vi.spyOn(window, 'cancelAnimationFrame');
        const { unmount, container } = render(<ScanProgress label="scanning places" startedAt={Date.now()} onCancel={() => {}} />);
        await wait(400);
        expect(frame).toHaveBeenCalled();
        expect(drawing(container)).not.toBeNull();
        unmount();
        expect(stop).toHaveBeenCalled();
    });

    it('a first frame timed just before the loop began does not break it', async () => {
        allowMotion();
        // The first frame's time is 50 ms before the loop's start (frames are timed from when they began)
        let calls = 0;
        vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => {
            if (calls++ === 0) { const early = performance.now() - 50; queueMicrotask(() => callback(early)); }
            return calls;
        });
        const { container } = render(<ScanProgress label="scanning places" startedAt={Date.now()} onCancel={() => {}} />);
        await wait(400);
        expect(calls).toBeGreaterThan(1); // the first frame ran and asked for the next
        expect(drawing(container)?.getAttribute('data-category')).toBe(drawings[0].category);
    });

    it('the shape takes the category\'s drawing colour at 60%', async () => {
        const { container } = render(<ScanProgress label="scanning places" startedAt={Date.now()} onCancel={() => {}} />);
        await wait(350);
        const { poiDrawingColors } = await import('../../services/planner/poiCategories');
        const shape = container.querySelector(`g[fill="${poiDrawingColors(drawings[0].category, false).fill}"]`);
        expect(shape?.getAttribute('opacity')).toBe('0.6');
    });
});

describe('planning', () => {
    it('shows the stage and share, and announces only the stage', () => {
        const { rerender } = render(<PlanProgressRow progress={null} startedAt={Date.now()} onCancel={() => {}} />);
        expect(screen.getByText('getting ready…').getAttribute('aria-hidden')).toBe('true');
        expect(screen.getByRole('status').textContent).toBe('getting ready');
        rerender(<PlanProgressRow progress={{ step: 'distances', done: 20, total: 21 }} startedAt={Date.now()} onCancel={() => {}} />);
        screen.getByText('measuring walking distances… 95%');
        expect(screen.getByRole('status').textContent).toBe('measuring walking distances');
    });
});
