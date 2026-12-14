/** What a detail panel shows */
export type DetailKind = 'stop' | 'route' | 'calendar' | 'trip';

/**
 * A detail panel's title: "new stop" while creating, "edit stop · <name>" while
 * editing (just "edit stop" without a name). The name keeps its own case.
 */
export function detailTitle(kind: DetailKind, mode: 'new' | 'edit' | undefined, name: string | undefined): string {
    if (mode !== 'edit') return `new ${kind}`;
    const trimmed = name?.trim();
    return trimmed ? `edit ${kind} · ${trimmed}` : `edit ${kind}`;
}
