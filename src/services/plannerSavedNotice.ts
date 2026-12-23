/** How long the planner's saved notice stays, unless closed first */
export const SAVED_NOTICE_MS = 4000;

/** What the planner's last successful save stored: the stations (as stops), and whether the route too */
export type SavedNotice = { kind: 'stops' | 'stops-and-route'; stations: number };

export function savedNoticeText({ kind, stations }: SavedNotice): string {
    const count = `${stations} station${stations !== 1 ? 's' : ''}`;
    if (kind === 'stops-and-route') return `${count} and the route are saved`;
    return `${count} ${stations !== 1 ? 'are' : 'is'} saved`;
}
