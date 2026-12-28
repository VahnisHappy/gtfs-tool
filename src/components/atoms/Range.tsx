import type { ReactNode } from 'react';

/**
 * Two values with an en dash between them, a space on each side ("08:00 – 08:06"; ranges
 * never use an arrow). Screen readers hear "08:00 to 08:06": the dash is hidden from them.
 */
export default function Range({ from, to }: { from: ReactNode; to: ReactNode }) {
    return <>{from}<span aria-hidden="true"> – </span><span className="sr-only"> to </span>{to}</>;
}
