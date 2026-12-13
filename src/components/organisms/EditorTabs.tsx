import { useDispatch, useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";
import type { RootState } from "../../store";
import type { Content } from "../../types";
import { setContent } from "../../store/slices/appSlice";
import TopTabBar from "../molecules/TopTabBar";
import type { TopTab } from "../molecules/TopTabBar";
import { EDITOR_TABPANEL_ID, EDITOR_TAB_ID_PREFIX } from "./editorTabIds";

const iconClass = "h-5 w-5 shrink-0";

const EDITOR_TABS: readonly TopTab<Content>[] = [
    {
        id: "project",
        label: "project",
        icon: (
            <svg className={iconClass} xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                <path stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10 6.025A7.5 7.5 0 1 0 17.975 14H10V6.025Z"/>
                <path stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13.5 3c-.169 0-.334.014-.5.025V11h7.975c.011-.166.025-.331.025-.5A7.5 7.5 0 0 0 13.5 3Z"/>
            </svg>
        ),
    },
    {
        id: "stops",
        label: "stops",
        icon: (
            <svg className={iconClass} xmlns="http://www.w3.org/2000/svg" fill="currentColor" viewBox="0 0 256 256">
                <path d="M200,224H150.54A266.56,266.56,0,0,0,174,200.25c27.45-31.57,42-64.85,42-96.25a88,88,0,0,0-176,0c0,31.4,14.51,64.68,42,96.25A266.56,266.56,0,0,0,105.46,224H56a8,8,0,0,0,0,16H200a8,8,0,0,0,0-16ZM56,104a72,72,0,0,1,144,0c0,57.23-55.47,105-72,118C111.47,209,56,161.23,56,104Zm112,0a40,40,0,1,0-40,40A40,40,0,0,0,168,104Zm-64,0a24,24,0,1,1,24,24A24,24,0,0,1,104,104Z"></path>
            </svg>
        ),
    },
    {
        id: "routes",
        label: "routes",
        icon: (
            <svg className={iconClass} xmlns="http://www.w3.org/2000/svg" fill="currentColor" viewBox="0 0 256 256">
                <path d="M200,168a32.06,32.06,0,0,0-31,24H72a32,32,0,0,1,0-64h96a40,40,0,0,0,0-80H72a8,8,0,0,0,0,16h96a24,24,0,0,1,0,48H72a48,48,0,0,0,0,96h97a32,32,0,1,0,31-40Zm0,48a16,16,0,1,1,16-16A16,16,0,0,1,200,216Z"></path>
            </svg>
        ),
    },
    {
        id: "calendar",
        label: "calendar",
        icon: (
            <svg className={iconClass} xmlns="http://www.w3.org/2000/svg" fill="currentColor" viewBox="0 0 256 256">
                <path d="M208,32H184V24a8,8,0,0,0-16,0v8H88V24a8,8,0,0,0-16,0v8H48A16,16,0,0,0,32,48V208a16,16,0,0,0,16,16H208a16,16,0,0,0,16-16V48A16,16,0,0,0,208,32ZM72,48v8a8,8,0,0,0,16,0V48h80v8a8,8,0,0,0,16,0V48h24V80H48V48ZM208,208H48V96H208V208Z"></path>
            </svg>
        ),
    },
    {
        id: "trips",
        label: "trips",
        icon: (
            <svg className={iconClass} xmlns="http://www.w3.org/2000/svg" fill="currentColor" viewBox="0 0 256 256">
                <path d="M176,160a39.89,39.89,0,0,0-28.62,12.09l-46.1-29.63a39.8,39.8,0,0,0,0-28.92l46.1-29.63a40,40,0,1,0-8.66-13.45l-46.1,29.63a40,40,0,1,0,0,55.82l46.1,29.63A40,40,0,1,0,176,160Zm0-128a24,24,0,1,1-24,24A24,24,0,0,1,176,32ZM64,152a24,24,0,1,1,24-24A24,24,0,0,1,64,152Zm112,72a24,24,0,1,1,24-24A24,24,0,0,1,176,224Z"></path>
            </svg>
        ),
    },
    {
        id: "exportGTFS",
        label: "export",
        icon: (
            <svg className={iconClass} xmlns="http://www.w3.org/2000/svg" fill="currentColor" viewBox="0 0 256 256">
                <path d="M216,112v96a16,16,0,0,1-16,16H56a16,16,0,0,1-16-16V112A16,16,0,0,1,56,96H80a8,8,0,0,1,0,16H56v96H200V112H176a8,8,0,0,1,0-16h24A16,16,0,0,1,216,112ZM93.66,69.66,120,43.31V136a8,8,0,0,0,16,0V43.31l26.34,26.35a8,8,0,0,0,11.32-11.32l-40-40a8,8,0,0,0-11.32,0l-40,40A8,8,0,0,0,93.66,69.66Z"></path>
            </svg>
        ),
    },
];

/**
 * The editor's section tabs (top of the left column). "project" goes back to
 * the dashboard; every other tab shows its list in the column below.
 * handleChange is the single place a tab change happens (e.g. for usage logging).
 */
export default function EditorTabs() {
    const dispatch = useDispatch();
    const navigate = useNavigate();
    const content = useSelector((state: RootState) => state.appState.content);

    const handleChange = (tab: Content) => {
        navigate(tab === "project" ? "/" : "/app");
        dispatch(setContent(tab));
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
