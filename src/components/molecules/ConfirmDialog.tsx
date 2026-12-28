import type { ReactNode } from 'react';
import Modal from '../atoms/Modal';
import { FOCUS_RING } from '../../theme/styles';

export type ConfirmDialogProps = {
    isOpen: boolean;
    /** Lowercase, like the panels' headings ("delete stop station_001?") */
    title: string;
    children?: ReactNode;
    /** Label of the confirming button; omit to offer only "close" (e.g. a blocked delete) */
    confirmLabel?: string;
    cancelLabel?: string;
    /** danger: the confirm button is red (deleting, discarding) */
    tone?: 'danger' | 'neutral';
    /** The confirmed action is running: every button is disabled, confirm shows busyLabel */
    busy?: boolean;
    busyLabel?: string;
    onConfirm?: () => void;
    onCancel: () => void;
    /** A third answer on the left, as danger text (e.g. "discard" next to "keep editing" and "save") */
    secondaryLabel?: string;
    onSecondary?: () => void;
    /**
     * The button focus starts on: the cancelling one (default), so Enter never confirms by
     * accident, or the confirming one when it is the safe answer ("save"). A field in
     * `children` marked data-autofocus comes first (a small form, like "fill in times").
     */
    initialFocus?: 'cancel' | 'confirm';
    /** Opened from a right panel: covers only that panel (Modal `contained`) */
    contained?: boolean;
};

/**
 * The two plain buttons (also the fill in times dialog's). They grow only once wrapped onto
 * a line of their own (a narrow dialog), where they fill it
 */
const BUTTON = `grow rounded-md px-4 py-2 text-sm ${FOCUS_RING}`;

/**
 * A question with its answers: a solid panel in light and dark (no glass), a 17 px
 * lowercase title, no divider lines and no × (Escape and the backdrop answer "cancel").
 * The answers sit on the right, an optional danger-text one on the left; they wrap onto
 * a second line when the dialog is narrow.
 */
export default function ConfirmDialog({
    isOpen, title, children, confirmLabel, cancelLabel = 'cancel', tone = 'neutral',
    busy = false, busyLabel = 'working…', onConfirm, onCancel, secondaryLabel, onSecondary,
    initialFocus = 'cancel', contained = false,
}: ConfirmDialogProps) {
    const confirms = !!confirmLabel && !!onConfirm;
    const focusConfirm = initialFocus === 'confirm' && confirms;
    return (
        <Modal
            isOpen={isOpen}
            onClose={() => { if (!busy) onCancel(); }}
            title={title}
            contained={contained}
            closeButton={false}
            panelClassName="max-w-md rounded-xl border border-line bg-panel-solid text-ink shadow-xl"
            titleClassName="text-[17px] font-semibold text-ink"
            footerClassName="flex flex-wrap items-center gap-x-3 gap-y-2 px-6 pb-5"
            footer={<>
                {secondaryLabel && onSecondary && (
                    <button
                        type="button"
                        onClick={onSecondary}
                        disabled={busy}
                        className={`-ml-2 mr-auto rounded-md px-2 py-2 text-sm font-medium text-danger-ink hover:bg-danger/10 disabled:opacity-50 ${FOCUS_RING}`}
                    >
                        {secondaryLabel}
                    </button>
                )}
                <div className="ml-auto flex flex-wrap justify-end gap-3">
                    <button
                        type="button"
                        data-autofocus={focusConfirm ? undefined : true}
                        onClick={onCancel}
                        disabled={busy}
                        className={`${BUTTON} border border-line text-ink hover:bg-panel-hover disabled:opacity-50`}
                    >
                        {confirmLabel ? cancelLabel : 'close'}
                    </button>
                    {confirms && (
                        <button
                            type="button"
                            data-autofocus={focusConfirm ? true : undefined}
                            onClick={onConfirm}
                            disabled={busy}
                            className={`${BUTTON} font-medium text-white disabled:opacity-60 ${
                                tone === 'danger' ? 'bg-danger hover:bg-danger/90' : 'bg-primary hover:bg-primary-hover'
                            }`}
                        >
                            {/* As wide as the wider label, so "saving…" doesn't move the buttons */}
                            <span className="grid [&>*]:col-start-1 [&>*]:row-start-1">
                                <span className={busy ? 'invisible' : undefined} aria-hidden={busy}>{confirmLabel}</span>
                                <span className={busy ? undefined : 'invisible'} aria-hidden={!busy}>{busyLabel}</span>
                            </span>
                        </button>
                    )}
                </div>
            </>}
        >
            <div className="space-y-3 text-sm text-ink">{children}</div>
        </Modal>
    );
}
