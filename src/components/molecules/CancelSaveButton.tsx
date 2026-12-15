import { useId } from 'react';

interface CancelSaveButtonProps {
  onCancel: () => void;
  onSave: () => void;
  /**
   * Save can't run yet. The button stays focusable (aria-disabled, not the native
   * attribute) so a click or Enter on it counts as a save attempt: onBlockedSave
   * runs instead of onSave (e.g. to turn the reasons from hints into errors).
   */
  disabled?: boolean;
  onBlockedSave?: () => void;
  /** What's still missing, e.g. "to save: stop name, location": a muted line above the buttons */
  hint?: string | null;
  /** Shows a "delete" button on the left (detail panels of existing items) */
  onDelete?: () => void;
  /** Accessible name of the delete button, e.g. "delete stop station_001" */
  deleteLabel?: string;
}

const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-sky-700';

export default function CancelSaveButton({
  onCancel,
  onSave,
  disabled = false,
  onBlockedSave,
  hint,
  onDelete,
  deleteLabel,
}: CancelSaveButtonProps) {
  const hintId = useId();
  return (
    <div className="p-4">
      {hint && <p id={hintId} className="mb-2 text-xs text-ink-muted">{hint}</p>}
      <div className={`flex gap-3 ${onDelete ? 'justify-between' : 'justify-end'}`}>
        {onDelete && (
          <button
            type="button"
            onClick={onDelete}
            aria-label={deleteLabel}
            className={`h-9 px-4 text-sm font-medium text-red-700 bg-white border border-red-300 rounded-md transition-colors hover:bg-red-700 hover:border-red-700 hover:text-white ${focusRing}`}
          >
            delete
          </button>
        )}
        <div className="flex gap-3">
          <button
            type="button"
            onClick={onCancel}
            className={`h-9 px-6 text-sm text-ink-soft hover:bg-glass-hover hover:text-ink rounded-md border border-glass-rule transition-colors ${focusRing}`}
          >
            cancel
          </button>
          <button
            type="button"
            onClick={disabled ? onBlockedSave : onSave}
            className={`h-9 px-6 text-sm rounded-md border transition-colors ${disabled
              ? 'cursor-not-allowed border-glass-rule bg-panel-hover text-ink-muted'
              : 'border-primary bg-primary text-white hover:bg-primary-hover'} ${focusRing}`}
            aria-disabled={disabled || undefined}
            aria-describedby={hint ? hintId : undefined}
          >
            save
          </button>
        </div>
      </div>
    </div>
  );
}
