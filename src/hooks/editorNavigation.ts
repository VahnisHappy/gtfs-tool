import { createContext, useContext } from 'react';
import type { Content } from '../types';

export type EditorNavigationApi = {
    /**
     * Switch the editor tab, through the unsaved-changes check of an open
     * detail panel. Leaving the stops tab closes the station planner, after
     * asking "Discard the unsaved plan?" if it has one. `then` runs once the
     * switch happened (not if the user kept editing).
     */
    switchTab: (tab: Content, then?: () => void) => void;
    /** Open the station planner (stops tab), closing an open detail panel first */
    openPlanner: () => void;
    /** Back to the dashboard, through the same checks as leaving the stops tab */
    leaveEditor: () => void;
};

/** Default (outside the provider): nothing happens */
export const EditorNavigationContext = createContext<EditorNavigationApi>({
    switchTab: () => undefined,
    openPlanner: () => undefined,
    leaveEditor: () => undefined,
});

export function useEditorNavigation(): EditorNavigationApi {
    return useContext(EditorNavigationContext);
}
