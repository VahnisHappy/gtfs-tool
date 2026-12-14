import { createContext, useContext, useEffect } from 'react';

/** The open detail panel, as registered with the guard */
export type GuardedPanel = {
    /** What is being edited, e.g. "stop station_001" (shown in the discard question) */
    label: string;
    isDirty: boolean;
    /** Close the panel and drop its changes (restore what it changed, remove an unsaved new item) */
    discard: () => void;
};

export type UnsavedChangesApi = {
    /**
     * Run `action` once the open panel is out of the way: at once if no panel
     * is open, after discarding a clean panel, or after the user agreed to
     * discard unsaved changes (nothing happens if they keep editing).
     */
    guard: (action?: () => void) => void;
    register: (panel: GuardedPanel | null) => void;
};

/** Default (outside the provider): no guarding, actions run at once */
export const UnsavedChangesContext = createContext<UnsavedChangesApi>({
    guard: action => action?.(),
    register: () => undefined,
});

export function useUnsavedChanges(): UnsavedChangesApi {
    return useContext(UnsavedChangesContext);
}

/**
 * A detail panel's link to the guard: while open it is the panel that row
 * clicks, tab switches and its own close/cancel go through. Returns
 * requestClose for the panel's close and cancel buttons.
 */
export function useGuardedPanel({ isOpen, isDirty, label, discard }: { isOpen: boolean } & GuardedPanel): () => void {
    const { register, guard } = useUnsavedChanges();
    useEffect(() => {
        if (!isOpen) return;
        register({ label, isDirty, discard });
        return () => register(null);
    }, [isOpen, isDirty, label, discard, register]);
    return () => guard();
}
