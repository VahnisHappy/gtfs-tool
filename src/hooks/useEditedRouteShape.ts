import { useEffect, useSyncExternalStore } from 'react';
import { useDispatch, useSelector, useStore } from 'react-redux';
import type { RootState } from '../store';
import { RouteActions } from '../store/actions';
import { planRouteShape, routeStopSegments } from '../services/routeShape';
import { routeShapeStatus } from '../services/routeShapeStatus';

/**
 * Keeps the edited route's shape in step with its stop sequence
 * (services/routeShape.ts): the opened shape while the sequence is the one it
 * was opened with, OSRM stop to stop once it changes. Failed segments go to
 * routeShapeStatus for the panel.
 */
export function useEditedRouteShape() {
    const dispatch = useDispatch();
    const store = useStore<RootState>();
    // The sequence only: immer keeps this array when just the path changes, so setting
    // the path doesn't route again
    const stopIds = useSelector((state: RootState) => state.routeState.data.find(r => r.edit)?.stopIds ?? null);
    const editIndex = useSelector((state: RootState) => state.routeState.data.findIndex(r => r.edit));
    const selectedRoute = useSelector((state: RootState) => state.appState.selectedRoute);
    const retries = useSyncExternalStore(routeShapeStatus.subscribe, () => routeShapeStatus.get().retries);

    useEffect(() => {
        if (editIndex < 0 || !stopIds) {
            routeShapeStatus.clear();
            return;
        }
        const state = store.getState();
        const plan = planRouteShape({
            stopIds,
            opened: selectedRoute?.mode === 'edit' ? { stopIds: selectedRoute.stopIds, path: selectedRoute.path } : null,
            stopsById: new Map(state.stopState.data.map(s => [s.id.value, s])),
        });
        if (plan.kind !== 'route') {
            routeShapeStatus.clear();
            const path = plan.kind === 'keep' ? plan.path : [];
            if (state.routeState.data[editIndex]?.path !== path) dispatch(RouteActions.setPath(path));
            return;
        }
        let cancelled = false;
        routeShapeStatus.routing();
        routeStopSegments(plan.stops).then(({ path, failed }) => {
            if (cancelled) return;
            dispatch(RouteActions.setPath(path));
            routeShapeStatus.done(failed);
        });
        return () => { cancelled = true; };
    }, [stopIds, editIndex, selectedRoute, retries, store, dispatch]);
}
