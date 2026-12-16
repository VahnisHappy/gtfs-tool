import type { ReactNode } from 'react';
import Modal from '../atoms/Modal';
import { GLASS_FILL, GLASS_FRAME } from '../atoms/glass';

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
};

const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-accent-edge';

/**
 * A yes/no question in the glass style of the editor panel. Focus starts on
 * the cancelling button, so Enter never confirms by accident.
 */
export default function ConfirmDialog({
    isOpen, title, children, confirmLabel, cancelLabel = 'cancel', tone = 'neutral',
    busy = false, busyLabel = 'working…', onConfirm, onCancel,
}: ConfirmDialogProps) {
    return (
        <Modal
            isOpen={isOpen}
            onClose={() => { if (!busy) onCancel(); }}
            title={title}
            panelClassName={`max-w-md text-ink ${GLASS_FRAME} ${GLASS_FILL}`}
            titleClassName="text-lg font-semibold text-ink"
        >
            <div className="space-y-3 text-sm text-ink-soft">{children}</div>
            <div className="mt-6 flex justify-end gap-3">
                <button
                    type="button"
                    data-autofocus
                    onClick={onCancel}
                    disabled={busy}
                    className={`rounded-md border border-glass-rule px-4 py-2 text-sm text-ink hover:bg-glass-hover disabled:opacity-50 ${focusRing}`}
                >
                    {confirmLabel ? cancelLabel : 'close'}
                </button>
                {confirmLabel && onConfirm && (
                    <button
                        type="button"
                        onClick={onConfirm}
                        disabled={busy}
                        className={`rounded-md px-4 py-2 text-sm font-medium text-white disabled:opacity-60 ${focusRing} ${
                            tone === 'danger' ? 'bg-red-600 hover:bg-red-700' : 'bg-primary hover:bg-primary-hover'
                        }`}
                    >
                        {busy ? busyLabel : confirmLabel}
                    </button>
                )}
            </div>
        </Modal>
    );
}
