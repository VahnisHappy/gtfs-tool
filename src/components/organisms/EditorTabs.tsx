import { useSelector } from "react-redux";
import type { RootState } from "../../store";
import type { Content } from "../../types";
import TopTabBar from "../molecules/TopTabBar";
import ProjectBackButton from "../molecules/ProjectBackButton";
import { useEditorNavigation } from "../../hooks/editorNavigation";
import { EDITOR_TABPANEL_ID, EDITOR_TAB_ID_PREFIX, EDITOR_TABS } from "./editorTabIds";

/** The editor panel's header: back to the dashboard, then the section tabs */
export default function EditorTabs() {
    const content = useSelector((state: RootState) => state.appState.content);

    // Leaving the tab (or the editor) closes its panels; the navigation asks first about unsaved work
    const { switchTab, leaveEditor } = useEditorNavigation();
    const handleChange = (tab: Content) => {
        if (tab !== content) switchTab(tab);
    };

    return (
        <>
            <ProjectBackButton onBack={leaveEditor} />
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
