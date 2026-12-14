/**
 * Whether the empty-project start screen shows: the project's stops have
 * loaded and there are none, the user hasn't dismissed it (or picked a
 * choice), and nothing else is going on over the map (an open right panel, or
 * a map mode such as placing a stop or drawing an area).
 */
export function showStartScreen(s: {
    activeAgencyId: string | null;
    loadedAgencyId: string | null | undefined;
    stopCount: number;
    dismissedFor: string | null;
    rightPanelOpen: boolean;
    mapMode: string;
}): boolean {
    return s.activeAgencyId !== null
        && s.loadedAgencyId === s.activeAgencyId
        && s.stopCount === 0
        && s.dismissedFor !== s.activeAgencyId
        && !s.rightPanelOpen
        && s.mapMode === 'view';
}
