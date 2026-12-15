/**
 * What jsdom lacks and the panels use, for DOM tests: ResizeObserver (the
 * right panel reports its bottom edge) and matchMedia (prefers-reduced-motion).
 * Import it first in a `@vitest-environment jsdom` test.
 */

class NoopResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
}

globalThis.ResizeObserver ??= NoopResizeObserver as unknown as typeof ResizeObserver;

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
