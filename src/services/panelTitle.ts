/** What a detail panel shows */
export type DetailKind = 'stop' | 'route' | 'calendar' | 'trip';

/**
 * A detail panel's title: the item's name with its status, "<name> (edit)" or
 * "<name> (new)". A new item without a name yet is "new stop"; an item being
 * edited without a name is "stop (edit)". The name keeps its own case.
 */
export function detailTitle(kind: DetailKind, mode: 'new' | 'edit' | undefined, name: string | undefined): string {
    const trimmed = name?.trim();
    if (mode === 'edit') return `${trimmed || kind} (edit)`;
    return trimmed ? `${trimmed} (new)` : `new ${kind}`;
}
