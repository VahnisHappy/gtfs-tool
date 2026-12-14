/**
 * A view-only highlight on the map, kept outside Redux: one value (or null
 * for none) with get/set/subscribe for useSyncExternalStore.
 */
function createHighlight<T>() {
    let current: T | null = null;
    const listeners = new Set<() => void>();
    return {
        get: (): T | null => current,
        set(value: T | null) {
            if (value === current) return;
            current = value;
            listeners.forEach(listener => listener());
        },
        subscribe(listener: () => void): () => void {
            listeners.add(listener);
            return () => { listeners.delete(listener); };
        },
    };
}

/**
 * The stop to highlight on the map while its row in a list is hovered or
 * focused (the route panel's stop sequence), by stop_id: StopDisplay shows it
 * like a selection, without zooming.
 */
export const stopHighlight = createHighlight<string>();

/**
 * The planned station to highlight while its row in the planner's results is
 * hovered or focused, by its index: StationPlanDisplay rings it.
 */
export const stationHighlight = createHighlight<number>();
