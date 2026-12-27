import { useCallback } from 'react';
import { useDispatch, useStore } from 'react-redux';
import type { RootState } from '../store';
import { openRouteDetail } from '../store/slices/appSlice';
import { AppActions, RouteActions } from '../store/actions';
import { useUnsavedChanges } from './unsavedChanges';

/**
 * A route clicked in the routes list or its line on the map: open its panel (stops can be
 * added on the map; the panel fits the map to it). A click on the route whose panel is
 * open closes it. Either way an open panel with unsaved changes asks first.
 */
export function useOpenRoute(): (index: number) => void {
    const dispatch = useDispatch();
    const store = useStore<RootState>();
    const { guard } = useUnsavedChanges();

    return useCallback((index: number) => {
        const { isRouteDetailOpen, selectedRoute } = store.getState().appState;
        if (isRouteDetailOpen && selectedRoute?.mode === 'edit' && selectedRoute.routeIndex === index) {
            guard();
            return;
        }
        guard(() => {
            const route = store.getState().routeState.data[index];
            if (!route) return;
            dispatch(RouteActions.startEditingRoute(index));
            dispatch(AppActions.setMode('draw')); // Set mode to draw so stops can be added
            dispatch(openRouteDetail({ mode: 'edit', ...route, routeIndex: index }));
        });
    }, [guard, dispatch, store]);
}
