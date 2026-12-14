import type { Content } from "../../types";
import type { TopTab } from "../molecules/TopTabBar";

/** id of the editor's tab panel (pages/Content.tsx) */
export const EDITOR_TABPANEL_ID = "editor-tabpanel";
/** Element id prefix of the editor tabs (organisms/EditorTabs.tsx): `${EDITOR_TAB_ID_PREFIX}-${content}` */
export const EDITOR_TAB_ID_PREFIX = "editor-tab";

/** In GTFS order: stops, the routes serving them, the service calendar, the trips, then export */
export const EDITOR_TABS: readonly TopTab<Content>[] = [
    { id: "stops", label: "stops" },
    { id: "routes", label: "routes" },
    { id: "calendar", label: "calendar" },
    { id: "trips", label: "trips" },
    { id: "exportGTFS", label: "export" },
];
