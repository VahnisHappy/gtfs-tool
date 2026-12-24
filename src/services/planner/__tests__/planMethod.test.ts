import { afterEach, describe, expect, it } from 'vitest';
import { configureStore } from '@reduxjs/toolkit';
import appSlice, { clearStationPlan, closePlanner, discardPlan, openPlanner, setPlannedStations, setRouteOptions } from '../../../store/slices/appSlice';
import { methodOfStations, planMethod } from '../planMethod';
import type { PlannedStation } from '../../../types';

const stations = (n: number): PlannedStation[] =>
    Array.from({ length: n }, (_, i) => ({ position: { lat: 13.7 + i / 1000, lng: 100.5 }, index: i + 1, nearbyPOIs: [] }));

/** A store with the real app reducer; a plan arrives as PolygonResultsPanel delivers it */
function setup() {
    const store = configureStore({ reducer: { appState: appSlice.reducer } });
    const method = () => methodOfStations(planMethod.get(), store.getState().appState.plannedStations);
    const deliver = (plan: PlannedStation[], m: 'gravity-sa' | 'grid-sa') => {
        planMethod.set({ stations: plan, method: m });
        store.dispatch(setPlannedStations(plan));
    };
    store.dispatch(openPlanner());
    return { store, method, deliver };
}

afterEach(() => planMethod.set(null));

describe('planMethod', () => {
    it('gives the method stored with the plan on the map', () => {
        const { method, deliver } = setup();
        expect(method()).toBeNull();
        deliver(stations(3), 'grid-sa');
        expect(method()).toBe('grid-sa');
    });

    it('a new plan updates it, even if the selector changed meanwhile', () => {
        const { method, deliver } = setup();
        deliver(stations(3), 'grid-sa');
        deliver(stations(4), 'gravity-sa');
        expect(method()).toBe('gravity-sa');
    });

    it.each([
        ['results discarded', discardPlan()],
        ['plan cleared', clearStationPlan()],
        ['route changed', setRouteOptions([])],
        ['planner closed (leaving the stops tab, or opening another project)', closePlanner()],
    ])('is cleared when the %s', (_what, action) => {
        const { store, method, deliver } = setup();
        deliver(stations(3), 'grid-sa');
        store.dispatch(action);
        expect(store.getState().appState.plannedStations).toEqual([]);
        expect(method()).toBeNull();
    });

    it('never colours other stations (e.g. another project\'s, put in without a result)', () => {
        const { store, method, deliver } = setup();
        deliver(stations(3), 'grid-sa');
        store.dispatch(setPlannedStations(stations(3)));
        expect(method()).toBeNull();
    });
});
