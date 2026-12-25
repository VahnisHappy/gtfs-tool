import type { ReactNode } from 'react';

export type NoticeProps = {
    /** What went wrong; nothing is shown when it is empty */
    children: ReactNode;
    /** Buttons under the message (retry, ...) */
    actions?: ReactNode;
    className?: string;
};

/** Links and link buttons inside: the normal text colour (a blue link is under 4.5:1 on the red fill), underlined so they still read as links */
const NOTICE_LINKS = '[&_a]:text-ink [&_a]:underline [&_a]:underline-offset-2 [&_button]:text-ink [&_button]:underline [&_button]:underline-offset-2';

/** An error box: message on a red fill, optional actions. Announced as an alert */
export default function Notice({ children, actions, className = '' }: NoticeProps) {
    if (children === null || children === undefined || children === false || children === '') return null;
    return (
        <div role="alert" className={`rounded bg-danger/40 p-3 text-sm text-ink ${NOTICE_LINKS} ${className}`}>
            <p>{children}</p>
            {actions && <div>{actions}</div>}
        </div>
    );
}
