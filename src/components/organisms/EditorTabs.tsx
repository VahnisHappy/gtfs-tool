import { useDispatch, useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";
import type { RootState } from "../../store";
import type { Content } from "../../types";
import { setContent } from "../../store/slices/appSlice";
import TopTabBar from "../molecules/TopTabBar";
import type { TopTab } from "../molecules/TopTabBar";
import ProjectBackButton from "../molecules/ProjectBackButton";
import { useUnsavedChanges } from "../../hooks/unsavedChanges";
import { EDITOR_TABPANEL_ID, EDITOR_TAB_ID_PREFIX } from "./editorTabIds";

/** In GTFS order: stops, the routes serving them, the service calendar, the trips, then export */
export const EDITOR_TABS: readonly TopTab<Content>[] = [
    { id: "stops", label: "stops" },
    { id: "routes", label: "routes" },
    { id: "calendar", label: "calendar" },
    { id: "trips", label: "trips" },
    { id: "exportGTFS", label: "export" },
];

/** The editor panel's header: back to the dashboard, then the section tabs */
export default function EditorTabs() {
    const dispatch = useDispatch();
    const navigate = useNavigate();
    const content = useSelector((state: RootState) => state.appState.content);

    const { guard } = useUnsavedChanges();

    // Leaving the tab (or the editor) closes its panel, so ask first if it has unsaved changes
    const handleChange = (tab: Content) => {
        if (tab === content) return;
        guard(() => dispatch(setContent(tab)));
    };
    const handleBack = () => guard(() => navigate("/"));

    return (
        <>
            <ProjectBackButton onBack={handleBack} />
            <TopTabBar
                tabs={EDITOR_TABS}
                value={content}
                onChange={handleChange}
                label="Editor sections"
                panelId={EDITOR_TABPANEL_ID}
                idPrefix={EDITOR_TAB_ID_PREFIX}
            />
        </>
    );
}
