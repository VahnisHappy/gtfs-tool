import { useId, useLayoutEffect, useRef } from 'react';

interface CancelSaveButtonProps {
  onCancel: () => void;
  onSave: () => void;
  /**
   * Save can't run yet. The button stays focusable (aria-disabled, not the native
   * attribute) so a click or Enter on it counts as a save attempt: onBlockedSave
   * runs instead of onSave (a submit attempt: every missing field shows its error), then
   * the first error (its field, or a section's message) gets focus.
   */
  disabled?: boolean;
  onBlockedSave?: () => unknown;
  /**
   * What's still missing (e.g. ["stop id", "location"]): not shown, but read with the
   * blocked save button ("incomplete: …"), together with the first error shown
   */
  incomplete?: readonly string[];
  /** Shows a "delete" button on the left (detail panels of existing items) */
  onDelete?: () => void;
  /** Accessible name of the delete button, e.g. "delete stop station_001" */
  deleteLabel?: string;
}

const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-focus';

export default function CancelSaveButton({
  onCancel,
  onSave,
  disabled = false,
  onBlockedSave,
  incomplete = [],
  onDelete,
  deleteLabel,
}: CancelSaveButtonProps) {
  const incompleteId = useId();
  const saveRef = useRef<HTMLButtonElement>(null);
  /** The first error shown in the panel (data-field-error, FieldError), if any */
  const firstError = () => saveRef.current?.closest('aside')?.querySelector<HTMLElement>('[data-field-error]') ?? null;
  // Blocked, the button is described as incomplete and by the first error shown. Errors come
  // and go with every change anywhere in the panel, so this is read from the DOM after each render
  useLayoutEffect(() => {
    const button = saveRef.current;
    if (!button) return;
    const ids = disabled ? [incomplete.length > 0 ? incompleteId : null, firstError()?.id ?? null].filter(Boolean) : [];
    if (ids.length > 0) button.setAttribute('aria-describedby', ids.join(' '));
    else button.removeAttribute('aria-describedby');
  });

  /** A blocked save: the panel shows its errors, then the first one (or its field) gets focus */
  const blockedSave = async () => {
    await onBlockedSave?.();
    requestAnimationFrame(() => {
      const error = firstError();
      if (!error) return;
      const field = [...(saveRef.current?.closest('aside')?.querySelectorAll<HTMLElement>('[aria-describedby]') ?? [])]
        .find(el => el.getAttribute('aria-describedby')!.split(' ').includes(error.id));
      (field ?? error).focus();
    });
  };

  return (
    <div className="p-4">
      {disabled && incomplete.length > 0 && <p id={incompleteId} className="sr-only">incomplete: {incomplete.join(', ')}</p>}
      <div className={`flex gap-3 ${onDelete ? 'justify-between' : 'justify-end'}`}>
        {onDelete && (
          <button
            type="button"
            onClick={onDelete}
            aria-label={deleteLabel}
            // Quiet until the dialog asks. The reds are the closest to red-600 / red-400 that keep
            // WCAG AA (4.5:1) on each grey: red-600 has 4.3 on gray-100, red-400 3.6 on gray-700.
            // The border is the original glass-rule colour (#d1d5db; white at 15 % in dark)
            className="h-9 px-6 text-sm rounded-md transition-colors bg-gray-100 text-red-700 border border-[#d1d5db] dark:border-white/15 hover:bg-gray-200 dark:bg-gray-800 dark:text-red-400 dark:hover:bg-gray-700 dark:hover:text-red-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            delete
          </button>
        )}
        <div className="flex gap-3">
          <button
            type="button"
            onClick={onCancel}
            className={`h-9 px-6 text-sm text-ink hover:bg-glass-hover hover:text-ink rounded-md border border-line transition-colors ${focusRing}`}
          >
            cancel
          </button>
          <button
            type="button"
            ref={saveRef}
          onClick={disabled ? () => { void blockedSave(); } : onSave}
            className={`h-9 px-6 text-sm rounded-md border transition-colors ${disabled
              ? 'cursor-not-allowed border-line bg-panel-hover text-ink-muted'
              : 'border-primary bg-primary text-white hover:bg-primary-hover'} ${focusRing}`}
            aria-disabled={disabled || undefined}
            >
            save
          </button>
        </div>
      </div>
    </div>
  );
}
