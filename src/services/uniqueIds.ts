/**
 * IDs that don't collide with the project's existing ones.
 *
 * Saving a route or a calendar with an ID that already exists replaces it
 * (the backend creates are upserts), and a stop with an existing ID fails to
 * save; new IDs are therefore generated to be free, and saving under a used
 * route ID or service ID asks first.
 */

import { ApiError } from './api';

/** `${prefix}_001`-style id for number n */
export function numberedId(prefix: string, n: number): string {
    return `${prefix}_${String(n).padStart(3, '0')}`;
}

/**
 * `count` numbers from `start` upward whose numberedId(prefix, n) is not in
 * `taken` (nor one of the numbers already picked).
 */
export function freeNumbers(prefix: string, count: number, taken: Iterable<string>, start = 1): number[] {
    const used = new Set(taken);
    const numbers: number[] = [];
    for (let n = Math.max(1, start); numbers.length < count; n++) {
        if (!used.has(numberedId(prefix, n))) numbers.push(n);
    }
    return numbers;
}

/** Hint on an ID field that is read-only because the item exists (other items refer to it by this ID) */
export const ID_LOCKED_HINT = "ID can't be changed after creation";

/** Prefix of the stop_ids generated for new stops */
export const NEW_STOP_ID_PREFIX = 'stop';

/** The first free `stop_NNN` among the project's stop ids: a new stop's id from the moment it is created */
export function nextFreeStopId(existingIds: Iterable<string>): string {
    return numberedId(NEW_STOP_ID_PREFIX, freeNumbers(NEW_STOP_ID_PREFIX, 1, existingIds)[0]);
}

/**
 * Whether an ID (route_id, service_id, …) is in use: among the items loaded
 * for the project, or on the server via `lookup` (covers items that failed to
 * load). A 404 means free; any other error is passed on, since the ID can't be
 * confirmed free.
 */
export async function idInUse(
    id: string,
    knownIds: readonly string[],
    lookup: (id: string) => Promise<unknown>,
): Promise<boolean> {
    if (knownIds.includes(id)) return true;
    try {
        await lookup(id);
        return true;
    } catch (err) {
        if (err instanceof ApiError && err.status === 404) return false;
        throw err;
    }
}
