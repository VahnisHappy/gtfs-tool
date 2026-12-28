import { createContext, useContext, useEffect } from 'react';
import type { FieldValues, UseFormHandleSubmit } from 'react-hook-form';

/** What a detail panel edits */
export type GuardedKind = 'stop' | 'route' | 'calendar' | 'trip';

/** The open detail panel, as registered with the guard */
export type GuardedPanel = {
    kind: GuardedKind;
    /** The item's name, or its id when it has none; null for a new item (never saved) */
    name: string | null;
    isDirty: boolean;
    /** Close the panel and drop its changes (restore what it changed, remove an unsaved new item) */
    discard: () => void;
    /**
     * The panel's own save, as its save button runs it (a blocked save shows every error);
     * true once saved (the panel then closes itself), false when errors or the server stopped it
     * (the panel stays open with the user's values and shows why)
     */
    save: () => Promise<boolean>;
};

/**
 * A panel's save for the guard: `before` (what its save button does first), then the form's
 * submit; saved when the form was valid, not blocked, and `onSubmit` says so
 */
export async function saveFromForm<T extends FieldValues>(
    handleSubmit: UseFormHandleSubmit<T>,
    onSubmit: (data: T) => Promise<boolean>,
    { blocked = false, before }: { blocked?: boolean, before?: () => void } = {},
): Promise<boolean> {
    let saved = false;
    before?.();
    await handleSubmit(blocked ? () => undefined : async data => { saved = await onSubmit(data); })();
    return saved;
}

export type UnsavedChangesApi = {
    /**
     * Run `action` once the open panel is out of the way: at once if no panel
     * is open, after discarding a clean panel, or once the user chose in "save your
     * changes?": after saving them, or after discarding them (nothing happens if they keep
     * editing, or if the save didn't go through).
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
export function useGuardedPanel({ isOpen, isDirty, kind, name, discard, save }: { isOpen: boolean } & GuardedPanel): () => void {
    const { register, guard } = useUnsavedChanges();
    useEffect(() => {
        if (!isOpen) return;
        register({ kind, name, isDirty, discard, save });
        return () => register(null);
    }, [isOpen, isDirty, kind, name, discard, save, register]);
    return () => guard();
}

/** What "save your changes?" says: the item's name (or id), or that it is new */
export function unsavedChangesText(kind: GuardedKind, name: string | null): string {
    return name === null ? `This new ${kind} is not saved yet.` : `Your changes to ${name} are not saved yet.`;
}
