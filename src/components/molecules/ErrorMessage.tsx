import StatusIcon from '../atoms/StatusIcon';

export type ErrorMessageProps = {
    message: string | null;
    className?: string;
};

/** A failed action's message, in the red box the panels use for errors; nothing when message is null */
export default function ErrorMessage({ message, className = '' }: ErrorMessageProps) {
    if (!message) return null;
    return (
        <div role="alert" className={`border border-danger-ink/40 bg-danger/10 rounded p-3 text-sm text-danger-ink ${className}`}>
            <StatusIcon kind="error" />
            {message}
        </div>
    );
}
