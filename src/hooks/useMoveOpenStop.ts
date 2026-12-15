import { useCallback } from 'react';
import { useDispatch, useStore } from 'react-redux';
import type { RootState } from '../store';
import { AppActions, StopActions } from '../store/actions';
import { createStop, roundCoord } from '../factory';
import { suggestStopId } from '../services/uniqueIds';
import type { Point } from '../types';

/**
 * Put the stop open in the stop panel at `point`: a map click, a click on
 * another stop's marker while placing, or coordinates typed in the panel.
 * A new stop not placed yet gets its marker (under its suggested id, so
 * routes can use it before it's saved); once placed, it and an edited stop
 * move. The panel's fields follow (updateStopCoordinates).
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
            const id = selectedStop.id?.value || suggestStopId(stops.map(s => s.id.value));
            dispatch(StopActions.addStop(createStop({ lat, lng }, id)));
            dispatch(AppActions.updateStopCoordinates({ lat, lng, stopIndex: stops.length }));
        }
    }, [dispatch, store]);
}
