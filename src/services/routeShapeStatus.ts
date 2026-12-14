import type { FailedSegment } from './routeShape';

/**
 * Routing status of the route being edited, for its panel: the segments
 * that failed (drawn as straight lines) and a retry. View state only, kept
 * outside Redux; useEditedRouteShape writes it, the route panel reads it.
 */
type Status = { routing: boolean, failed: FailedSegment[], retries: number };

let status: Status = { routing: false, failed: [], retries: 0 };
const listeners = new Set<() => void>();
const update = (next: Partial<Status>) => {
    status = { ...status, ...next };
    listeners.forEach(listener => listener());
};

export const routeShapeStatus = {
    get: (): Status => status,
    subscribe(listener: () => void): () => void {
        listeners.add(listener);
        return () => { listeners.delete(listener); };
    },
    routing: () => update({ routing: true }),
    done: (failed: FailedSegment[]) => update({ routing: false, failed }),
    clear: () => { if (status.routing || status.failed.length > 0) update({ routing: false, failed: [] }); },
    /** Route the edited route's changed sequence again */
    retry: () => update({ retries: status.retries + 1 }),
};
