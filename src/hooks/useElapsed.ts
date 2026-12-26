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

/**
 * True once `active` has stayed true for `delayMs`, false again the moment it
 * turns false: a loading state shows only when the wait is long enough to see,
 * and never holds anything back.
 */
export function useShownAfter(active: boolean, delayMs: number): boolean {
    const [shown, setShown] = useState(false);
    useEffect(() => {
        if (!active) return;
        const timer = setTimeout(() => setShown(true), delayMs);
        return () => { clearTimeout(timer); setShown(false); };
    }, [active, delayMs]);
    return active && shown;
}

/** Loading drawings and the dimming of replaced results wait this long */
export const LOADING_SHOW_DELAY_MS = 300;
