import { useEffect, useState } from 'react';
import type { TransitionEvent } from 'react';

/**
 * hidden: not shown (unmount it, or keep it hidden).
 * enter: just shown, still in its closed style for one frame, so the next frame transitions in.
 * shown: open. exit: transitioning out, still on screen.
 */
export type PresencePhase = 'hidden' | 'enter' | 'shown' | 'exit';

export function prefersReducedMotion(): boolean {
    return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

/** The phase that follows when `open` changes; without motion there is no enter or exit */
export function nextPresencePhase(phase: PresencePhase, open: boolean, reducedMotion: boolean): PresencePhase {
    if (open) {
        if (reducedMotion || phase === 'shown') return 'shown';
        // Reopened while transitioning out: back to open from where it is
        return phase === 'exit' ? 'shown' : 'enter';
    }
    if (reducedMotion || phase === 'hidden') return 'hidden';
    return 'exit';
}

/**
 * Keeps an element on screen until its exit transition has finished: the
 * transitionend of the element itself (pass onTransitionEnd to it), or
 * `timeoutMs` if that never comes. Opening again while it exits reverses
 * from where it is. With prefers-reduced-motion it shows and hides at once.
 */
export function usePresence(open: boolean, timeoutMs: number) {
    const [phase, setPhase] = useState<PresencePhase>(open ? 'shown' : 'hidden');
    const [lastOpen, setLastOpen] = useState(open);
    // Follow `open` during render (React's "adjust state when a prop changes"), so the
    // first render after a change already has the right phase
    if (open !== lastOpen) {
        setLastOpen(open);
        setPhase(nextPresencePhase(phase, open, prefersReducedMotion()));
    }

    // enter → shown once the closed style has been painted (two frames)
    useEffect(() => {
        if (phase !== 'enter') return;
        let second = 0;
        const first = requestAnimationFrame(() => {
            second = requestAnimationFrame(() => setPhase('shown'));
        });
        return () => {
            cancelAnimationFrame(first);
            cancelAnimationFrame(second);
        };
    }, [phase]);

    // exit → hidden: fallback when no transitionend arrives
    useEffect(() => {
        if (phase !== 'exit') return;
        const timer = setTimeout(() => setPhase('hidden'), timeoutMs);
        return () => clearTimeout(timer);
    }, [phase, timeoutMs]);

    const onTransitionEnd = (e: TransitionEvent<HTMLElement>) => {
        // Only the element's own transition, not one bubbling up from its content
        if (e.target === e.currentTarget && phase === 'exit') setPhase('hidden');
    };

    return {
        phase,
        /** On screen (mounted): open or transitioning */
        present: phase !== 'hidden',
        /** In its open style (enter is still the closed style) */
        shown: phase === 'shown',
        onTransitionEnd,
    };
}
