import { useCallback, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useDispatch, useStore } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import type { RootState } from '../../store';
import type { Content } from '../../types';
import { closePlanner, hasUnsavedPlan, openPlanner as openPlannerAction, setContent } from '../../store/slices/appSlice';
import { useUnsavedChanges } from '../../hooks/unsavedChanges';
import { EditorNavigationContext } from '../../hooks/editorNavigation';
import type { EditorNavigationApi } from '../../hooks/editorNavigation';
import ConfirmDialog from '../molecules/ConfirmDialog';

/**
 * The editor's navigation: tab switches, opening the station planner and
 * leaving for the dashboard all go through here (one place to observe them).
 * The planner belongs to the stops tab: leaving that tab closes it and clears
 * its map layers, asking first when it holds an unsaved plan.
 *
 * Must sit inside UnsavedChangesProvider (detail panels are checked first).
 */
export default function EditorNavigationProvider({ children }: { children: ReactNode }) {
    const dispatch = useDispatch();
    const navigate = useNavigate();
    const store = useStore<RootState>();
    const { guard } = useUnsavedChanges();
    /** Waiting for an answer to "Discard the unsaved plan?" */
    const [pendingLeave, setPendingLeave] = useState<(() => void) | null>(null);

    /** Run `leave` after closing the planner, asking first if its plan would be lost */
    const leaveStopsTab = useCallback((leave: () => void) => {
        const go = () => {
            dispatch(closePlanner());
            leave();
        };
        if (hasUnsavedPlan(store.getState().appState)) setPendingLeave(() => go);
        else go();
    }, [dispatch, store]);

    const switchTab = useCallback((tab: Content, then?: () => void) => {
        guard(() => {
            const go = () => {
                dispatch(setContent(tab));
                then?.();
            };
            const current = store.getState().appState.content;
            if (current === 'stops' && tab !== 'stops') leaveStopsTab(go);
            else go();
        });
    }, [guard, dispatch, store, leaveStopsTab]);

    const openPlanner = useCallback(() => {
        guard(() => dispatch(openPlannerAction()));
    }, [guard, dispatch]);

    const leaveEditor = useCallback(() => {
        guard(() => leaveStopsTab(() => navigate('/')));
    }, [guard, leaveStopsTab, navigate]);

    const api: EditorNavigationApi = useMemo(
        () => ({ switchTab, openPlanner, leaveEditor }),
        [switchTab, openPlanner, leaveEditor],
    );

    const confirmLeave = () => {
        const leave = pendingLeave;
        setPendingLeave(null);
        leave?.();
    };

    return (
        <EditorNavigationContext.Provider value={api}>
            {children}
            <ConfirmDialog
                isOpen={pendingLeave !== null}
                title="Discard the unsaved plan?"
                confirmLabel="discard"
                cancelLabel="keep planning"
                tone="danger"
                onConfirm={confirmLeave}
                onCancel={() => setPendingLeave(null)}
            >
                <p>The planned stations haven't been saved. Leaving the stops tab closes the planner and clears the plan from the map.</p>
            </ConfirmDialog>
        </EditorNavigationContext.Provider>
    );
}
