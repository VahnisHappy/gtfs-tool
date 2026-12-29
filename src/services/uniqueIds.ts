/**
 * IDs that don't collide with the project's existing ones.
 *
 * The backend refuses to create an item with an ID the project already has
 * (409); new IDs are therefore generated to be free, and saving a planned
 * route under a used route ID asks first and then updates that route.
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
export const ID_LOCKED_HINT = "can't be changed";

/**
 * The id suggested for a new stop, route, calendar or trip, following the
 * project's own pattern among `existingIds`: the most common prefix among ids
 * that end in a number ("station_012" → "station_"; ties go to the prefix
 * numbered higher), then the number after that prefix's highest, padded like
 * its ids (weekday_02 → weekday_03). Never one already in use. Without such
 * ids (an empty project): `${fallbackPrefix}_001` upward.
 */
export function suggestId(existingIds: Iterable<string>, fallbackPrefix: string): string {
    const taken = new Set(existingIds);
    const byPrefix = new Map<string, { count: number, max: number, width: number }>();
    for (const id of taken) {
        const match = /^(.*?)(\d+)$/.exec(id);
        if (!match || match[1] === '') continue;
        const [, prefix, digits] = match;
        const seen = byPrefix.get(prefix) ?? { count: 0, max: 0, width: 0 };
        byPrefix.set(prefix, { count: seen.count + 1, max: Math.max(seen.max, Number(digits)), width: Math.max(seen.width, digits.length) });
    }
    const best = [...byPrefix.entries()].sort(([, a], [, b]) => b.count - a.count || b.max - a.max)[0];
    if (!best) return numberedId(fallbackPrefix, freeNumbers(fallbackPrefix, 1, taken)[0]);
    const [prefix, { max, width }] = best;
    for (let n = max + 1; ; n++) {
        const id = `${prefix}${String(n).padStart(width, '0')}`;
        if (!taken.has(id)) return id;
    }
}

/** Under a new project's agency id that the user already has */
export const PROJECT_ID_TAKEN = 'You already have a project with this id.';

/**
 * A new project's agency id from its agency name: lower case, words joined by
 * "-" ("Chiang Mai Bus" → "chiang-mai-bus", accents dropped), then "-2", "-3",
 * … when the user has a project with it. Empty for a name without latin
 * letters or digits.
 */
export function suggestProjectId(agencyName: string, taken: readonly string[]): string {
    const base = agencyName.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
        .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    if (!base || !taken.includes(base)) return base;
    for (let n = 2; ; n++) {
        if (!taken.includes(`${base}-${n}`)) return `${base}-${n}`;
    }
}

/** Fallback prefixes of the suggested ids, for a project without its own pattern */
export const ID_FALLBACK_PREFIX = { stop: 'stop', route: 'route', calendar: 'service', trip: 'trip' } as const;

/** A new stop's suggested id (suggestId with the stop fallback) */
export const suggestStopId = (existingIds: Iterable<string>) => suggestId(existingIds, ID_FALLBACK_PREFIX.stop);

/** The inline error for a typed id that another item already uses */
export const duplicateIdMessage = (kind: 'stop' | 'route' | 'service' | 'trip', id: string) =>
    `${kind} id "${id}" is already used`;

/**
 * A new item's id field: required (typed; the suggested id is only its placeholder) and not
 * used by another item. "<label> is required" comes from fieldErrorText.
 */
export const ID_RULES = (otherIds: readonly string[], kind: 'stop' | 'route' | 'service' | 'trip') => ({
    required: true,
    validate: (v: string) => !v?.trim() || !otherIds.includes(v.trim()) || duplicateIdMessage(kind, v.trim()),
});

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
