import { useCallback } from 'react';
import { useDispatch, useStore } from 'react-redux';
import type { RootState } from '../store';
import { openStopDetail } from '../store/slices/appSlice';
import { StopActions } from '../store/actions';
import { nextFreeStopId } from '../services/uniqueIds';
import { useUnsavedChanges } from './unsavedChanges';

/**
 * "new stop": open the stop panel for a new stop, ready to place it on the map
 * (after the unsaved-changes check of an open panel). Shared by the stops
 * tab's buttons and the empty-project start screen.
 */
export function useStartNewStop(): () => void {
    const dispatch = useDispatch();
    const store = useStore<RootState>();
    const { guard } = useUnsavedChanges();

    return useCallback(() => guard(() => {
        const stops = store.getState().stopState.data;
        dispatch(StopActions.selectStop(null));
        // Open detail panel in 'new' mode, which also sets mode to 'mark'
        dispatch(openStopDetail({
            mode: 'new',
            // A free stop_id from the start, so routes can use the stop before it is saved
            id: { value: nextFreeStopId(stops.map(s => s.id.value)), error: undefined },
            lat: null,
            lng: null
        }));
    }), [guard, dispatch, store]);
}
