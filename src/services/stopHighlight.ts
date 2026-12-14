/**
 * The stop to highlight on the map while its row in a list is hovered or
 * focused (the route panel's stop sequence), by stop_id; null for none. A
 * view-only hint, kept outside Redux: StopDisplay shows it like a selection,
 * without zooming.
 */
let current: string | null = null;
const listeners = new Set<() => void>();

export const stopHighlight = {
    get: (): string | null => current,
    set(stopId: string | null) {
        if (stopId === current) return;
        current = stopId;
        listeners.forEach(listener => listener());
    },
    subscribe(listener: () => void): () => void {
        listeners.add(listener);
        return () => { listeners.delete(listener); };
    },
};
