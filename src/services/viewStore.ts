/**
 * A view-only value kept outside Redux (a map highlight, a live drag
 * position): one value, or null for none, with get/set/subscribe for
 * useSyncExternalStore.
 */
export function createViewStore<T>() {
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
