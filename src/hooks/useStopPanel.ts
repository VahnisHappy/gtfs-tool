import { useCallback } from 'react';
import { useDispatch, useStore } from 'react-redux';
import type { RootState } from '../store';
import { openStopDetail } from '../store/slices/appSlice';
import { StopActions } from '../store/actions';
import { suggestStopId } from '../services/uniqueIds';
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
            id: { value: suggestStopId(stops.map(s => s.id.value)), error: undefined },
            lat: null,
            lng: null
        }));
    }), [guard, dispatch, store]);
}

/**
 * A stop clicked in the stops list or on the map: select it and open its panel
 * (where it can be moved, edited or deleted); the map stays where it is. A
 * click on the stop whose panel is open deselects it and closes the panel.
 * Either way an open panel with unsaved changes asks first.
 */
export function useOpenStop(): (index: number) => void {
    const dispatch = useDispatch();
    const store = useStore<RootState>();
    const { guard } = useUnsavedChanges();

    return useCallback((index: number) => {
        const { isStopDetailOpen, selectedStop } = store.getState().appState;
        if (isStopDetailOpen && selectedStop?.mode === 'edit' && selectedStop.stopIndex === index) {
            guard();
            return;
        }
        guard(() => {
            const stop = store.getState().stopState.data[index];
            if (!stop) return;
            dispatch(StopActions.selectStop(index));
            dispatch(openStopDetail({ mode: 'edit', ...stop, stopIndex: index }));
        });
    }, [guard, dispatch, store]);
}
