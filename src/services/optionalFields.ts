/**
 * The optional GTFS fields of a stop, route or trip, from the API to the form
 * and back. The editor keeps them as text by their GTFS names (the form's
 * fields have the same names), so a saved or imported value shows again when
 * the form reopens, and a save sends it back unchanged.
 */

export const STOP_FIELDS = [
    'stop_code', 'tts_stop_name', 'stop_desc', 'zone_id', 'stop_url', 'location_type', 'parent_station',
    'stop_timezone', 'wheelchair_boarding', 'level_id', 'platform_code', 'stop_access',
] as const;
export const ROUTE_FIELDS = [
    'route_long_name', 'route_desc', 'route_url', 'route_text_color', 'route_sort_order',
    'continuous_pickup', 'continuous_drop_off', 'network_id', 'cemv_support',
] as const;
export const TRIP_FIELDS = ['trip_headsign', 'block_id', 'wheelchair_accessible', 'bikes_allowed', 'cars_allowed'] as const;

export type StopField = typeof STOP_FIELDS[number];
export type RouteField = typeof ROUTE_FIELDS[number];
export type TripField = typeof TRIP_FIELDS[number];

/** The fields the API stores as numbers (the rest are text) */
const NUMBERS = new Set<string>([
    'location_type', 'wheelchair_boarding', 'stop_access', 'route_sort_order', 'wheelchair_accessible', 'bikes_allowed', 'cars_allowed',
]);

/** A row's fields that are set, as text (null in the database = not set) */
export function storedFields<K extends string>(row: Partial<Record<K, unknown>>, keys: readonly K[]): Partial<Record<K, string>> {
    const out: Partial<Record<K, string>> = {};
    for (const key of keys) {
        const value = row[key];
        if (value !== null && value !== undefined && value !== '') out[key] = String(value);
    }
    return out;
}

/**
 * The fields for the API, from the form, typed as the payload `T` has them.
 * Editing a saved item, an empty field is sent as null, so a value cleared on
 * purpose is cleared; a new item leaves it out. A field the form doesn't have
 * is left out (kept as stored).
 */
export function fieldsPayload<T, K extends keyof T & string>(
    values: object,
    keys: readonly K[],
    editing: boolean,
): { [P in K]?: T[P] | null } {
    const given = values as Record<string, unknown>;
    const out: Record<string, string | number | null> = {};
    for (const key of keys) {
        if (!(key in given)) continue;
        const text = String(given[key] ?? '').trim();
        if (text === '') {
            if (editing) out[key] = null;
        } else if (NUMBERS.has(key)) {
            if (Number.isFinite(Number(text))) out[key] = Number(text);
        } else {
            out[key] = text;
        }
    }
    return out as { [P in K]?: T[P] | null };
}

/** The fields as text again, for the editor's copy after a save */
export function savedFields<K extends string>(values: object, keys: readonly K[]): Partial<Record<K, string>> {
    const given = values as Record<string, unknown>;
    return storedFields(Object.fromEntries(keys.map(key => [key, String(given[key] ?? '').trim()])) as Partial<Record<K, unknown>>, keys);
}
