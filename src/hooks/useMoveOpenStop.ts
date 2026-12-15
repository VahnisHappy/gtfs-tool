import { useCallback } from 'react';
import { useDispatch, useStore } from 'react-redux';
import type { RootState } from '../store';
import { AppActions, StopActions } from '../store/actions';
import { roundCoord } from '../factory';
import type { Point } from '../types';

/**
 * Put the stop open in the stop panel at `point`: a map click, a click on
 * another stop's marker while placing, or coordinates typed in the panel.
 * An edited stop moves in the list; a new stop is only the panel's draft
 * (its marker is drawn from it, StopDisplay) and joins the list once saved.
 * The panel's fields follow (updateStopCoordinates).
 */
export function useMoveOpenStop(): (point: Point) => void {
    const dispatch = useDispatch();
    const store = useStore<RootState>();
    return useCallback((point: Point) => {
        const { appState: { selectedStop }, stopState: { data: stops } } = store.getState();
        if (!selectedStop) return;
        const lat = roundCoord(point.lat);
        const lng = roundCoord(point.lng);
        const index = selectedStop.stopIndex;
        if (index !== undefined && stops[index]) {
            dispatch(StopActions.setCoordinates({ index, lat, lng }));
            dispatch(AppActions.updateStopCoordinates({ lat, lng, stopIndex: index }));
        } else if (selectedStop.mode === 'new') {
            dispatch(AppActions.updateStopCoordinates({ lat, lng }));
        }
    }, [dispatch, store]);
}
