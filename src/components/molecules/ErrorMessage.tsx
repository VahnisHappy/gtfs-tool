export type ErrorMessageProps = {
    message: string | null;
    className?: string;
};

/** A failed action's message, in the red box the panels use for errors; nothing when message is null */
export default function ErrorMessage({ message, className = '' }: ErrorMessageProps) {
    if (!message) return null;
    return (
        <div role="alert" className={`bg-red-500/10 border border-red-500/30 rounded p-3 text-sm text-danger-ink ${className}`}>
            {message}
        </div>
    );
}
