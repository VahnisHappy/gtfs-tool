// @vitest-environment jsdom
/**
 * A finished plan's stations on the map: they appear in order, one after another, all
 * within a second; each finish shows them again; a restored plan and reduced motion show
 * them at once. Only the look waits: the markers are there from the start.
 */

import '../../test/dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { Provider } from 'react-redux';
import store from '../../store';
import { closePlanner, setPlannedStations } from '../../store/slices/appSlice';
import StationPlanDisplay from '../organisms/planner/StationPlanDisplay';
import { planReady, STATION_REVEAL, stationRevealDelayMs } from '../../services/planner/planMethod';
import type { PlannedStation } from '../../types';

vi.mock('react-map-gl/mapbox', () => import('../../test/fakeMapbox'));

const STATIONS: PlannedStation[] = Array.from({ length: 12 }, (_, i) => ({ position: { lat: 13.7 + i / 100, lng: 100.5 }, index: i + 1, nearbyPOIs: [] }));
const motion = (reduced: boolean) => vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: reduced } as MediaQueryList);
/** Each station's marker content (the span that fades in), in station order */
const icons = () => [...document.querySelectorAll<HTMLElement>('[data-testid^="marker"] > span')];

function show() {
    act(() => { store.dispatch(setPlannedStations(STATIONS)); });
    return render(<Provider store={store}><StationPlanDisplay /></Provider>);
}
const finish = (n: number) => act(() => { planReady.set({ stations: store.getState().appState.plannedStations, finish: n, viewResults: false }); });

beforeEach(() => planReady.set(null));
afterEach(() => {
    cleanup();
    store.dispatch(closePlanner());
    vi.restoreAllMocks();
});

describe('a finished plan on the map', () => {
    it('shows its stations in order, one after another, all within a second', () => {
        motion(false);
        show();
        finish(1);
        const delays = icons().map(icon => parseInt(icon.style.transitionDelay));
        expect(delays).toHaveLength(12);
        expect(delays[0]).toBe(0);
        expect(delays.every((d, i) => i === 0 || d > delays[i - 1])).toBe(true);
        expect(delays.at(-1)! + parseInt(icons()[0].style.transitionDuration)).toBeLessThan(1000);
        expect(icons()[0].className).toContain('starting:opacity-0');
    });

    it('stays within a second for any number of stations', () => {
        for (const count of [1, 2, 5, 40, 200]) {
            expect(stationRevealDelayMs(count - 1, count) + STATION_REVEAL.FADE_MS).toBeLessThan(1000);
        }
    });

    it('new markers for each finish, so a re-plan shows them again', () => {
        motion(false);
        show();
        finish(1);
        const first = icons()[0];
        finish(2);
        expect(icons()[0]).not.toBe(first);
    });

    it('a restored plan (not a finish) and reduced motion: at once', () => {
        motion(false);
        show();
        expect(icons()[0].className).toBe('block');
        cleanup();
        motion(true);
        show();
        finish(1);
        expect(icons().every(icon => icon.className === 'block' && icon.style.transitionDelay === '')).toBe(true);
    });
});
