import { useDispatch, useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";
import type { RootState } from "../../store";
import type { Content } from "../../types";
import { setContent } from "../../store/slices/appSlice";
import TopTabBar from "../molecules/TopTabBar";
import type { TopTab } from "../molecules/TopTabBar";
import { useUnsavedChanges } from "../../hooks/unsavedChanges";
import { EDITOR_TABPANEL_ID, EDITOR_TAB_ID_PREFIX } from "./editorTabIds";

const EDITOR_TABS: readonly TopTab<Content>[] = [
    { id: "project", label: "project" },
    { id: "stops", label: "stops" },
    { id: "routes", label: "routes" },
    { id: "calendar", label: "calendar" },
    { id: "trips", label: "trips" },
    { id: "exportGTFS", label: "export" },
];

export default function EditorTabs() {
    const dispatch = useDispatch();
    const navigate = useNavigate();
    const content = useSelector((state: RootState) => state.appState.content);

    const { guard } = useUnsavedChanges();

    // Leaving the tab closes its panel, so ask first if it has unsaved changes
    const handleChange = (tab: Content) => {
        if (tab === content) return;
        guard(() => {
            navigate(tab === "project" ? "/" : "/app");
            dispatch(setContent(tab));
        });
    };

    return (
        <TopTabBar
            tabs={EDITOR_TABS}
            value={content}
            onChange={handleChange}
            label="Editor sections"
            panelId={EDITOR_TABPANEL_ID}
            idPrefix={EDITOR_TAB_ID_PREFIX}
        />
    );
}
