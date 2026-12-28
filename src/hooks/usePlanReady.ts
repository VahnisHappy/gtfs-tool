import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { FocusEvent, KeyboardEvent } from 'react';
import { planReady, readyPlanOf } from '../services/planner/planMethod';
import type { PlannedStation } from '../types';
import { prefersReducedMotion } from './usePresence';

/** The user scrolled or typed in the panel this recently (ms): a finishing plan doesn't scroll it */
export const RECENT_ACTIVITY_MS = 2000;
/** Scroll events this long after the panel scrolled itself are its own, not the user's (ms) */
const OWN_SCROLL_MS = 1000;

const TEXT_FIELD = 'input:not([type=button]):not([type=submit]):not([type=checkbox]):not([type=radio]), textarea, select, [contenteditable=true]';

/** A key that types, scrolls or moves around; not Enter or Space pressing a button (such as "plan") */
function isActivityKey(event: KeyboardEvent<HTMLElement>): boolean {
    const target = event.target as HTMLElement;
    if (target.matches(TEXT_FIELD)) return true;
    const presses = event.key === 'Enter' || event.key === ' ';
    return !(presses && target.closest('button, [role=button], label'));
}

/**
 * What the planner panel does when a plan finishes, so it is noticed:
 *
 * - scrolls the results heading to the top of the panel; when the user scrolled or typed
 *   there in the last RECENT_ACTIVITY_MS it doesn't, and offers "view results" instead
 * - announces "N stations ready" (a status that stays mounted) and, when focus was on
 *   "plan" or "cancel" (or left with them: a button disabled or removed while focused),
 *   moves it to the heading
 * - in a hidden browser tab, puts "N stations ready" in the page title until the tab is back
 *
 * Reduced motion: the scroll jumps. Only `finished` starts any of it (not a cancel, an
 * error or a restored plan); `started` (a new plan) clears it.
 */
export function usePlanReady(plannedStations: readonly PlannedStation[]) {
    const bodyRef = useRef<HTMLDivElement>(null);
    const headingRef = useRef<HTMLHeadingElement>(null);
    const lastActivity = useRef(-Infinity);
    const ownScrollUntil = useRef(-Infinity);
    const planControlsFocused = useRef(false);
    const finishes = useRef(0);
    const [announcement, setAnnouncement] = useState('');
    const [reveal, setReveal] = useState<{ scroll: boolean, focus: boolean } | null>(null);
    const ready = readyPlanOf(useSyncExternalStore(planReady.subscribe, planReady.get), plannedStations);

    const noteActivity = useCallback(() => { lastActivity.current = Date.now(); }, []);

    const scrollToHeading = useCallback((smooth: boolean) => {
        ownScrollUntil.current = Date.now() + OWN_SCROLL_MS;
        headingRef.current?.scrollIntoView({ block: 'start', behavior: smooth && !prefersReducedMotion() ? 'smooth' : 'auto' });
    }, []);

    /** The heading is in view: "view results" has nothing left to do */
    const hideViewResults = useCallback(() => {
        const current = planReady.get();
        if (current?.viewResults) planReady.set({ ...current, viewResults: false });
    }, []);

    // RightPanel's scrolling body is the parent of the panel's content: the user's scrolls there
    // (wheel, touch, keys, the scrollbar) count, and reaching the heading hides "view results"
    useEffect(() => {
        const scroller = bodyRef.current?.parentElement;
        if (!scroller) return;
        const onScroll = () => {
            if (Date.now() < ownScrollUntil.current) return;
            noteActivity();
            const heading = headingRef.current;
            if (heading && heading.getBoundingClientRect().top < scroller.getBoundingClientRect().bottom) hideViewResults();
        };
        scroller.addEventListener('scroll', onScroll, { passive: true });
        return () => scroller.removeEventListener('scroll', onScroll);
    }, [noteActivity, hideViewResults]);

    // After the render that shows the results: scroll and focus as decided at the finish
    useEffect(() => {
        if (!reveal) return;
        if (reveal.scroll) scrollToHeading(true);
        // Focus without a scroll of its own: the scroll above, or none ("view results")
        if (reveal.focus) headingRef.current?.focus({ preventScroll: true });
        setReveal(null);
    }, [reveal, scrollToHeading]);

    // The title says so only while the tab is hidden; it comes back with the tab (or the panel closing)
    const hiddenTitle = useRef<string | null>(null);
    useEffect(() => {
        const restore = () => {
            if (hiddenTitle.current === null || document.hidden) return;
            document.title = hiddenTitle.current;
            hiddenTitle.current = null;
        };
        document.addEventListener('visibilitychange', restore);
        return () => {
            document.removeEventListener('visibilitychange', restore);
            if (hiddenTitle.current !== null) document.title = hiddenTitle.current;
            hiddenTitle.current = null;
        };
    }, []);

    /** A new plan starts: the last one's feedback goes (the same text can be announced again) */
    const started = useCallback(() => {
        setAnnouncement('');
        planReady.set(null);
    }, []);

    /** A plan finished with `stations` (the array put in Redux); `text`: "N stations ready" */
    const finished = useCallback((stations: readonly PlannedStation[], text: string) => {
        const recent = Date.now() - lastActivity.current < RECENT_ACTIVITY_MS;
        const active = document.activeElement;
        const focusLeftWithControls = active === null || active === document.body;
        const focus = planControlsFocused.current && (focusLeftWithControls || !!active?.closest('[data-plan-controls]'));
        planReady.set({ stations, finish: ++finishes.current, viewResults: recent });
        setAnnouncement(text);
        setReveal({ scroll: !recent, focus });
        if (document.hidden) {
            hiddenTitle.current ??= document.title;
            document.title = text;
        }
    }, []);

    /** "view results": to the heading, with focus */
    const viewResults = useCallback(() => {
        scrollToHeading(true);
        headingRef.current?.focus({ preventScroll: true });
        hideViewResults();
    }, [scrollToHeading, hideViewResults]);

    /** On the panel's content: scrolling and typing there count as activity */
    const bodyProps = {
        ref: bodyRef,
        onWheel: noteActivity,
        onTouchMove: noteActivity,
        onInput: noteActivity,
        onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => { if (isActivityKey(event)) noteActivity(); },
    };
    /** On the box around "plan" and "cancel": whether focus is (or was last) on them */
    const planControlsProps = {
        'data-plan-controls': true,
        onFocus: () => { planControlsFocused.current = true; },
        // Focus moving elsewhere clears it; focus lost (the button disabled or removed) keeps it
        onBlur: (event: FocusEvent<HTMLDivElement>) => {
            if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget as Node)) planControlsFocused.current = false;
        },
    };

    return { headingRef, bodyProps, planControlsProps, announcement, showViewResults: ready?.viewResults ?? false, started, finished, viewResults };
}
