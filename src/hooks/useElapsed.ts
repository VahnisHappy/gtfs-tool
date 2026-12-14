import { useEffect, useState } from 'react';

/** m:ss */
export function formatElapsed(ms: number): string {
    const seconds = Math.max(0, Math.floor(ms / 1000));
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/** Time since `startedAt`, updated every second while it is set */
export function useElapsed(startedAt: number | null): number {
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        if (startedAt === null) return;
        const tick = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(tick);
    }, [startedAt]);
    return startedAt === null ? 0 : now - startedAt;
}
