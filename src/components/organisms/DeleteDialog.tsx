import ConfirmDialog from '../molecules/ConfirmDialog';
import ErrorMessage from '../molecules/ErrorMessage';
import type { DeleteFlowState } from '../../hooks/useDeleteFlow';

export type DeleteDialogProps = {
    /** What is deleted, e.g. "stop station_001 (Station 1)" */
    itemLabel: string;
    state: DeleteFlowState;
    onConfirm: () => void;
    onCancel: () => void;
};

function IdList({ ids }: { ids: string[] }) {
    return (
        <ul className="max-h-40 list-disc space-y-0.5 overflow-y-auto pl-5 font-medium text-ink">
            {ids.map(id => <li key={id}>{id}</li>)}
        </ul>
    );
}

/**
 * Confirmation of a delete from a detail panel. Blocked (only "close") while
 * trips use the item; for a stop it also lists the routes that lose it and
 * the routes deleted with it (fewer than 2 stops left).
 */
export default function DeleteDialog({ itemLabel, state, onConfirm, onCancel }: DeleteDialogProps) {
    const { impact } = state;
    const blocked = impact.blockingTrips.length > 0;
    return (
        <ConfirmDialog
            isOpen={state.isOpen}
            title={blocked ? `Can't delete ${itemLabel}` : `Delete ${itemLabel}?`}
            confirmLabel={blocked ? undefined : 'delete'}
            tone="danger"
            busy={state.busy}
            busyLabel="deleting…"
            onConfirm={onConfirm}
            onCancel={onCancel}
        >
            {blocked ? (
                <>
                    <p>It is used by {impact.blockingTrips.length === 1 ? 'this trip' : 'these trips'}. Remove it from {impact.blockingTrips.length === 1 ? 'this trip' : 'these trips'} first.</p>
                    <IdList ids={impact.blockingTrips} />
                    {impact.routesDeleted.length > 0 && (
                        <p className="text-ink-muted">Deleting the stop would also delete routes left with fewer than 2 stops ({impact.routesDeleted.join(', ')}), and trips use them.</p>
                    )}
                </>
            ) : (
                <>
                    <p>This can't be undone.</p>
                    {impact.routesUpdated.length > 0 && (
                        <>
                            <p>It will be removed from these routes:</p>
                            <IdList ids={impact.routesUpdated} />
                        </>
                    )}
                    {impact.routesDeleted.length > 0 && (
                        <>
                            <p>These routes will also be deleted (fewer than 2 stops left):</p>
                            <IdList ids={impact.routesDeleted} />
                        </>
                    )}
                </>
            )}
            <ErrorMessage message={state.error} />
        </ConfirmDialog>
    );
}
