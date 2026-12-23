import { useEffect } from 'react';
import type { UnknownAction } from '@reduxjs/toolkit';
import { useSelector, useStore } from 'react-redux';
import type { RootState } from '../store';
import type { LoadKind } from '../store/states';
import { LoadActions } from '../store/actions';
import { errorReason, setApiAgencyId } from '../services/api';

/**
 * Load one kind of a project's data when the project changes, and again on
 * "retry" (LoadActions.retryLoad). The previous project's items are cleared
 * first, so a failed load never leaves them in the list. A response that
 * arrives after the project changed is ignored. `fetchItems` and `setItems`
 * must be stable (defined outside the component).
 */
export function useProjectLoad<T>(kind: LoadKind, fetchItems: () => Promise<T[]>, setItems: (items: T[]) => UnknownAction) {
    const store = useStore<RootState>();
    const agencyId = useSelector((state: RootState) => state.agencyState.activeAgencyId);
    const request = useSelector((state: RootState) => state.loadState[kind].request);

    useEffect(() => {
        if (!agencyId) return;
        let current = true;
        if (store.getState().loadState[kind].agencyId !== agencyId) store.dispatch(setItems([]));
        store.dispatch(LoadActions.loadStarted({ kind, agencyId }));
        // The agency header must be set before the request
        setApiAgencyId(agencyId);
        fetchItems()
            .then(items => {
                if (!current) return;
                store.dispatch(setItems(items));
                store.dispatch(LoadActions.loadSucceeded(kind));
            })
            .catch(err => {
                if (!current) return;
                console.error(`Failed to load ${kind} from backend:`, err);
                store.dispatch(LoadActions.loadFailed({ kind, reason: errorReason(err) }));
            });
        return () => { current = false; };
    }, [store, kind, agencyId, request, fetchItems, setItems]);
}
