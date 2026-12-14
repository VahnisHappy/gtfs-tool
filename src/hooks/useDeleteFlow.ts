import { useState } from 'react';
import { deleteConflict, errorReason } from '../services/api';
import type { DeleteImpact } from '../services/deleteImpact';

export type DeleteFlowState = {
    isOpen: boolean;
    impact: DeleteImpact;
    busy: boolean;
    error: string | null;
};

const NO_IMPACT: DeleteImpact = { blockingTrips: [], routesUpdated: [], routesDeleted: [] };
const CLOSED: DeleteFlowState = { isOpen: false, impact: NO_IMPACT, busy: false, error: null };

/**
 * The delete confirmation of a detail panel: `open` shows the impact worked
 * out from the loaded data; `confirm` deletes. A 409 from the backend (the
 * data changed meanwhile) turns the dialog into a blocked one listing the
 * backend's trips; any other failure is shown in the dialog.
 */
export function useDeleteFlow<R>({ impact, remove, onDeleted }: {
    impact: () => DeleteImpact;
    remove: () => Promise<R>;
    onDeleted: (result: R) => void;
}) {
    const [state, setState] = useState<DeleteFlowState>(CLOSED);

    const open = () => setState({ ...CLOSED, isOpen: true, impact: impact() });
    const cancel = () => setState(CLOSED);
    const confirm = async () => {
        setState(s => ({ ...s, busy: true, error: null }));
        let result: R;
        try {
            result = await remove();
        } catch (err) {
            const conflict = deleteConflict(err);
            setState(s => (conflict
                ? {
                    ...s, busy: false,
                    impact: {
                        ...s.impact,
                        blockingTrips: conflict.tripIds,
                        routesDeleted: conflict.routesToDelete.length > 0 ? conflict.routesToDelete : s.impact.routesDeleted,
                    },
                }
                : { ...s, busy: false, error: `Couldn't delete: ${errorReason(err)}` }));
            return;
        }
        // Deleted: close the dialog, then let the panel close itself and clear the selection
        // (outside the try, so a problem there is not shown as a failed delete)
        setState(CLOSED);
        onDeleted(result);
    };

    return { state, open, cancel, confirm };
}
