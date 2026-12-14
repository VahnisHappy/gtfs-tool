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
        try {
            const result = await remove();
            setState(CLOSED);
            onDeleted(result);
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
        }
    };

    return { state, open, cancel, confirm };
}
