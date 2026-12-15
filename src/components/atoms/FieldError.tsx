/**
 * A validation error: plain red text under its field or section (no box),
 * linked to the field by id (aria-describedby on the input). Nothing without
 * a message. `data-field-error` marks it for the save button: it describes a
 * blocked save by the first error, and focuses it (or its field) after a
 * blocked save. A section's error (no field of its own) can take that focus.
 */
export default function FieldError({ id, message, section = false }: { id: string, message?: string, section?: boolean }) {
    if (!message) return null;
    return (
        <p
            id={id}
            data-field-error=""
            tabIndex={section ? -1 : undefined}
            className="mt-1 rounded-sm text-xs text-danger-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-edge"
        >
            {message}
        </p>
    );
}
