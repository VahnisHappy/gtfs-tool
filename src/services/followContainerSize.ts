/**
 * Call `onResize` whenever `element` changes size. Mapbox only resizes its
 * canvas when the window does; without this, a map whose container grows
 * (e.g. when a panel beside it closes) keeps its old canvas size and leaves
 * a blank strip. Returns the function that stops watching.
 */
export function followContainerSize(
    element: Element,
    onResize: () => void,
    Observer: typeof ResizeObserver | undefined = globalThis.ResizeObserver,
): () => void {
    if (!Observer) return () => undefined;
    const observer = new Observer(() => onResize());
    observer.observe(element);
    return () => observer.disconnect();
}
