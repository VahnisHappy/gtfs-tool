import { useDispatch, useSelector } from 'react-redux';
import type { RootState } from '../../store';
import type { LoadKind } from '../../store/states';
import { LoadActions } from '../../store/actions';
import { useUnsavedChanges } from '../../hooks/unsavedChanges';
import Notice from './Notice';

/**
 * Above a list whose items couldn't be loaded: why, and "retry". Nothing when
 * they loaded. Retrying replaces the list, so an open detail panel closes
 * first (asking about unsaved changes).
 */
export default function LoadFailed({ kind }: { kind: LoadKind }) {
    const { status, error } = useSelector((state: RootState) => state.loadState[kind]);
    const dispatch = useDispatch();
    const { guard } = useUnsavedChanges();
    if (error === null) return null;
    const retrying = status === 'loading';
    return (
        <Notice
            className="my-2 shrink-0"
            actions={
                <button
                    type="button"
                    onClick={() => guard(() => dispatch(LoadActions.retryLoad(kind)))}
                    disabled={retrying}
                    className="mt-1.5 rounded text-sm font-medium underline underline-offset-2 hover:no-underline disabled:cursor-wait disabled:no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-focus"
                >
                    {retrying ? 'retrying...' : 'retry'}
                </button>
            }
        >
            Couldn't load the {kind}: {error}
        </Notice>
    );
}
