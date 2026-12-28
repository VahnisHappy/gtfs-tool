/**
 * What jsdom lacks and the panels use, for DOM tests: ResizeObserver (the
 * right panel reports its bottom edge), matchMedia (prefers-reduced-motion) and
 * scrollIntoView (a finished plan scrolls the planner to its results; spy on it).
 * Import it first in a `@vitest-environment jsdom` test.
 */

class NoopResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
}

globalThis.ResizeObserver ??= NoopResizeObserver as unknown as typeof ResizeObserver;

Element.prototype.scrollIntoView ??= function scrollIntoView() {};

window.matchMedia ??= (query: string) => ({
    // Reduced motion: panels open and close without waiting for transitions
    matches: query.includes('prefers-reduced-motion'),
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
}) as MediaQueryList;

/** An element's text as it looks: without what only screen readers get (sr-only) */
export function seenText(element: Element): string {
    const copy = element.cloneNode(true) as Element;
    copy.querySelectorAll('.sr-only').forEach(el => el.remove());
    return copy.textContent ?? '';
}

/** An element's text as screen readers hear it: without what is hidden from them (aria-hidden) */
export function heardText(element: Element): string {
    const copy = element.cloneNode(true) as Element;
    copy.querySelectorAll('[aria-hidden="true"]').forEach(el => el.remove());
    return copy.textContent ?? '';
}
