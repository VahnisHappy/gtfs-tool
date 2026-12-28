import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import ConfirmDialog from '../molecules/ConfirmDialog';
import { UnsavedChangesContext, unsavedChangesText } from '../../hooks/unsavedChanges';
import type { GuardedKind, GuardedPanel, UnsavedChangesApi } from '../../hooks/unsavedChanges';
import { focusFirstFieldError, openDetailPanel } from '../../services/fieldErrorFocus';

/**
 * Guards the editor's detail panels: switching tab, opening another row, going back to
 * the projects, or closing a panel with unsaved changes first asks "save your changes?":
 *
 * - "save" runs the panel's own save ("saving…", once), then goes on with what the user
 *   was doing. When the form has errors or the save fails, the dialog closes and nothing
 *   goes on: the panel stays with the user's values and its error, and focus moves to the
 *   first field with an error (or to its save button)
 * - "discard" drops the changes and goes on
 * - "keep editing", Escape and the backdrop: back to the panel, focus where it was
 *
 * Leaving or reloading the page with unsaved changes gets the browser's own warning.
 */
export default function UnsavedChangesProvider({ children }: { children: ReactNode }) {
    const panel = useRef<GuardedPanel | null>(null);
    const [pending, setPending] = useState<{ kind: GuardedKind; name: string | null; action?: () => void } | null>(null);
    const [saving, setSaving] = useState(false);
    /** A save is running (a second click does nothing, even before the "saving…" render) */
    const savingNow = useRef(false);

    const register = useCallback((p: GuardedPanel | null) => {
        panel.current = p;
    }, []);

    const guard = useCallback((action?: () => void) => {
        const open = panel.current;
        if (!open) {
            action?.();
        } else if (!open.isDirty) {
            open.discard();
            action?.();
        } else {
            setPending({ kind: open.kind, name: open.name, action });
        }
    }, []);

    const discardAndContinue = () => {
        const action = pending?.action;
        setPending(null);
        panel.current?.discard();
        action?.();
    };

    const saveAndContinue = async () => {
        const open = panel.current;
        if (savingNow.current || !open || !pending) return;
        const action = pending.action;
        savingNow.current = true;
        setSaving(true);
        let saved = false;
        try {
            saved = await open.save();
        } catch (err) {
            // The panels show their own errors; this is only a safety net
            console.error('Saving from the unsaved changes dialog failed:', err);
        }
        savingNow.current = false;
        setSaving(false);
        setPending(null);
        if (saved) {
            action?.();
        } else {
            // After the dialog has closed (it gives focus back to where it was opened from)
            requestAnimationFrame(() => focusFirstFieldError(openDetailPanel(), { orSave: true }));
        }
    };

    // Leaving or reloading the page: the browser asks while a panel has unsaved changes
    useEffect(() => {
        const warn = (event: BeforeUnloadEvent) => {
            if (!panel.current?.isDirty) return;
            event.preventDefault();
            event.returnValue = '';
        };
        window.addEventListener('beforeunload', warn);
        return () => window.removeEventListener('beforeunload', warn);
    }, []);

    const api: UnsavedChangesApi = useMemo(() => ({ guard, register }), [guard, register]);

    return (
        <UnsavedChangesContext.Provider value={api}>
            {children}
            <UnsavedChangesDialog
                pending={pending}
                saving={saving}
                onSave={() => { void saveAndContinue(); }}
                onDiscard={discardAndContinue}
                onKeepEditing={() => setPending(null)}
            />
        </UnsavedChangesContext.Provider>
    );
}

/** "save your changes?" itself (also shown in the gallery, `contained`) */
export function UnsavedChangesDialog({ pending, saving, onSave, onDiscard, onKeepEditing, contained = false }: {
    /** The panel asked about; null: closed */
    pending: { kind: GuardedKind; name: string | null } | null;
    saving: boolean;
    onSave: () => void;
    onDiscard: () => void;
    onKeepEditing: () => void;
    contained?: boolean;
}) {
    return (
        <ConfirmDialog
            isOpen={pending !== null}
            contained={contained}
            title="save your changes?"
            secondaryLabel="discard"
            onSecondary={onDiscard}
            cancelLabel="keep editing"
            confirmLabel="save"
            initialFocus="confirm"
            busy={saving}
            busyLabel="saving…"
            onConfirm={onSave}
            onCancel={onKeepEditing}
        >
            {pending && <p>{unsavedChangesText(pending.kind, pending.name)}</p>}
        </ConfirmDialog>
    );
}
