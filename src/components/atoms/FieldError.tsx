/**
 * A field's validation error: plain red text under the field (no box), linked
 * to it by id (aria-describedby on the input). Nothing without a message.
 */
export default function FieldError({ id, message }: { id: string, message?: string }) {
    if (!message) return null;
    return <p id={id} className="mt-1 text-xs text-danger-ink">{message}</p>;
}
