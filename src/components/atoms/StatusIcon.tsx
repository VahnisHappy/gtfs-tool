/**
 * The small icon at the start of a success or error message. Decorative (the
 * message says it in words), so hidden from screen readers. Inline, so it
 * sits in the message's first line without changing the box's layout.
 */
export default function StatusIcon({ kind, className = '' }: { kind: 'success' | 'error'; className?: string }) {
    return (
        <svg
            aria-hidden="true"
            focusable="false"
            viewBox="0 0 256 256"
            fill="currentColor"
            className={`mr-1.5 inline-block size-3.5 shrink-0 align-[-0.125em] ${className}`}
        >
            {kind === 'success'
                // Phosphor "CheckCircle" (regular)
                ? <path d="M173.66,98.34a8,8,0,0,1,0,11.32l-56,56a8,8,0,0,1-11.32,0l-24-24a8,8,0,0,1,11.32-11.32L112,148.69l50.34-50.35A8,8,0,0,1,173.66,98.34ZM232,128A104,104,0,1,1,128,24,104.11,104.11,0,0,1,232,128Zm-16,0a88,88,0,1,0-88,88A88.1,88.1,0,0,0,216,128Z" />
                // Phosphor "WarningCircle" (fill)
                : <path d="M128,24A104,104,0,1,0,232,128,104.11,104.11,0,0,0,128,24Zm-8,56a8,8,0,0,1,16,0v56a8,8,0,0,1-16,0Zm8,104a12,12,0,1,1,12-12A12,12,0,0,1,128,184Z" />}
        </svg>
    );
}
