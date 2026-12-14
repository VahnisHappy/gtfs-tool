import { useCallback, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import ConfirmDialog from '../molecules/ConfirmDialog';
import { UnsavedChangesContext } from '../../hooks/unsavedChanges';
import type { GuardedPanel, UnsavedChangesApi } from '../../hooks/unsavedChanges';

/**
 * Guards the editor's detail panels: switching tab, opening another row or
 * closing a panel with unsaved changes first asks "Discard unsaved changes?".
 */
export default function UnsavedChangesProvider({ children }: { children: ReactNode }) {
    const panel = useRef<GuardedPanel | null>(null);
    const [pending, setPending] = useState<{ label: string; action?: () => void } | null>(null);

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
            setPending({ label: open.label, action });
        }
    }, []);

    const discardAndContinue = () => {
        const action = pending?.action;
        setPending(null);
        panel.current?.discard();
        action?.();
    };

    const api: UnsavedChangesApi = useMemo(() => ({ guard, register }), [guard, register]);

    return (
        <UnsavedChangesContext.Provider value={api}>
            {children}
            <ConfirmDialog
                isOpen={pending !== null}
                title="Discard unsaved changes?"
                confirmLabel="discard"
                cancelLabel="keep editing"
                tone="danger"
                onConfirm={discardAndContinue}
                onCancel={() => setPending(null)}
            >
                <p>Your changes to {pending?.label} haven't been saved.</p>
            </ConfirmDialog>
        </UnsavedChangesContext.Provider>
    );
}
