import { useSyncExternalStore } from 'react';
import { useSelector } from 'react-redux';
import type { RootState } from '../store';
import { methodOfStations, planMethod } from '../services/planner/planMethod';
import type { CandidateMethod } from '../constants/methods';

/** The method of the planned stations now in Redux (null when there are none, or they aren't the stored plan's) */
export function usePlanMethod(): CandidateMethod | null {
    const shown = useSyncExternalStore(planMethod.subscribe, planMethod.get);
    const stations = useSelector((state: RootState) => state.appState.plannedStations);
    return methodOfStations(shown, stations);
}
