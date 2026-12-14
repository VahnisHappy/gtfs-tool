interface CancelSaveButtonProps {
  onCancel: () => void;
  onSave: () => void;
  disabled?: boolean;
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
  onDelete,
  deleteLabel,
}: CancelSaveButtonProps) {
  return (
    <div className={`flex gap-3 p-4 ${onDelete ? 'justify-between' : 'justify-end'}`}>
      {onDelete && (
        <button
          type="button"
          onClick={onDelete}
          aria-label={deleteLabel}
          className={`px-4 py-2 text-sm font-medium text-red-700 bg-white border border-red-300 rounded-md transition-colors hover:bg-red-700 hover:border-red-700 hover:text-white ${focusRing}`}
        >
          delete
        </button>
      )}
      <div className="flex gap-3">
        <button
          type="button"
          onClick={onCancel}
          className={`px-6 py-2 text-sm text-ink-soft hover:bg-glass-hover hover:text-ink rounded-md border border-glass-rule transition-colors ${focusRing}`}
        >
          cancel
        </button>
        <button
          type="button"
          onClick={onSave}
          className={`px-6 py-2 text-sm text-white bg-primary hover:bg-primary-hover rounded-md border border-primary transition-colors ${focusRing}`}
          disabled={disabled}
        >
          save
        </button>
      </div>
    </div>
  );
}
