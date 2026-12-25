import type { ReactNode } from 'react';
import Modal from '../atoms/Modal';
import { GLASS_FILL, GLASS_FRAME, FOCUS_RING } from '../../theme/styles';

export type ConfirmDialogProps = {
    isOpen: boolean;
    title: string;
    children?: ReactNode;
    /** Label of the confirming button; omit to offer only "close" (e.g. a blocked delete) */
    confirmLabel?: string;
    cancelLabel?: string;
    /** danger: the confirm button is red (deleting, discarding) */
    tone?: 'danger' | 'neutral';
    /** The confirmed action is running: buttons disabled, confirm shows busyLabel */
    busy?: boolean;
    busyLabel?: string;
    onConfirm?: () => void;
    onCancel: () => void;
    /** Opened from a right panel: covers only that panel (Modal `contained`) */
    contained?: boolean;
};

/**
 * A yes/no question in the glass style of the editor panel. Focus starts on
 * the cancelling button, so Enter never confirms by accident (or on a field in
 * `children` marked data-autofocus: a small form, like "fill in times").
 */
export default function ConfirmDialog({
    isOpen, title, children, confirmLabel, cancelLabel = 'cancel', tone = 'neutral',
    busy = false, busyLabel = 'working…', onConfirm, onCancel, contained = false,
}: ConfirmDialogProps) {
    return (
        <Modal
            isOpen={isOpen}
            onClose={() => { if (!busy) onCancel(); }}
            title={title}
            contained={contained}
            // In a panel: solid, so the panel's own content doesn't show through
            panelClassName={`max-w-md text-ink ${GLASS_FRAME} ${contained ? 'bg-panel-solid' : GLASS_FILL}`}
            titleClassName="text-[17px] font-semibold text-ink"
            footer={<>
                <button
                    type="button"
                    data-autofocus
                    onClick={onCancel}
                    disabled={busy}
                    className={`rounded-md border border-line px-4 py-2 text-sm text-ink hover:bg-glass-hover disabled:opacity-50 ${FOCUS_RING}`}
                >
                    {confirmLabel ? cancelLabel : 'close'}
                </button>
                {confirmLabel && onConfirm && (
                    <button
                        type="button"
                        onClick={onConfirm}
                        disabled={busy}
                        className={`rounded-md px-4 py-2 text-sm font-medium text-white disabled:opacity-60 ${FOCUS_RING} ${
                            tone === 'danger' ? 'bg-danger hover:bg-danger/90' : 'bg-primary hover:bg-primary-hover'
                        }`}
                    >
                        {busy ? busyLabel : confirmLabel}
                    </button>
                )}
            </>}
        >
            <div className="space-y-3 text-sm text-ink">{children}</div>
        </Modal>
    );
}
