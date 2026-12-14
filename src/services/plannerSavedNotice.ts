/** How long the planner's saved notice stays, unless closed first */
export const SAVED_NOTICE_MS = 4000;

/** What the planner's last successful save stored */
export type SavedNotice = { kind: 'stops' | 'stops-and-route' };

export const savedNoticeText = (notice: SavedNotice) =>
    notice.kind === 'stops-and-route' ? 'stops and route saved' : 'stops saved';
