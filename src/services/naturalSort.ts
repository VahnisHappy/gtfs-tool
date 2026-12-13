/**
 * Natural ordering of IDs: numbers inside compare by value, so station_2
 * comes before station_10; letter case is ignored.
 */
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

export function naturalCompare(a: string, b: string): number {
    return collator.compare(a, b);
}

/**
 * The positions of `items` in display order: by ID, naturally. Items without
 * an ID (unsaved placeholders) come last, in their current order. Only the
 * display is sorted: the lists keep their order, since routes refer to stops,
 * and trips to routes and calendars, by position.
 */
export function indexesSortedById<T>(items: readonly T[], idOf: (item: T) => string): number[] {
    return items
        .map((_, index) => index)
        .sort((a, b) => {
            const idA = idOf(items[a]);
            const idB = idOf(items[b]);
            if (!idA || !idB) return (idA ? 0 : 1) - (idB ? 0 : 1);
            return naturalCompare(idA, idB);
        });
}
