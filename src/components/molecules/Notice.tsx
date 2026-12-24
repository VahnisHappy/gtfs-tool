import type { ReactNode } from 'react';
import StatusIcon from '../atoms/StatusIcon';

export type NoticeProps = {
    /** What went wrong; nothing is shown when it is empty */
    children: ReactNode;
    /** Buttons under the message (retry, ...) */
    actions?: ReactNode;
    className?: string;
};

/** An error box: icon, message, optional actions. Announced as an alert */
export default function Notice({ children, actions, className = '' }: NoticeProps) {
    if (children === null || children === undefined || children === false || children === '') return null;
    return (
        <div role="alert" className={`border border-danger-ink/40 bg-danger/10 rounded p-3 text-sm text-danger-ink ${className}`}>
            <p><StatusIcon kind="error" />{children}</p>
            {actions && <div>{actions}</div>}
        </div>
    );
}
