import { useSelector } from "react-redux";
import type { RootState } from "../../store";
import type { Content as ContentType} from "../../types";
import StopContent from "../templates/StopContent";
import RouteContent from "../templates/RouteContent";
import CalendarContent from "../templates/CalendarContent";
import TripContent from "../templates/TripContent";
import ExportGTFSContent from "../templates/ExportGTFSContent";
import EditorTabs from "../organisms/EditorTabs";
import { EDITOR_TABPANEL_ID, EDITOR_TAB_ID_PREFIX } from "../organisms/editorTabIds";


/**
 * The editor's left column: the section tabs on top, the active section's
 * list below. 304 px = the former 64 px icon rail + 240 px list panel, so the
 * map keeps its size.
 */
export default function Content () {
    const renderSidebarContent = (panel: ContentType) => {
        switch(panel) {
            case 'stops': return <StopContent />
            case 'routes': return <RouteContent />
            case 'calendar': return <CalendarContent />
            case 'trips': return <TripContent />
            case 'exportGTFS': return <ExportGTFSContent />
        }
    }
    const {content} = useSelector((state: RootState) => state.appState)
    return (
        <div className="relative flex h-screen w-[304px] shrink-0 flex-col bg-[#F5F7F9] bg-clip-border text-gray-700 shadow-xl">
            <EditorTabs />
            <div
                id={EDITOR_TABPANEL_ID}
                role="tabpanel"
                aria-labelledby={`${EDITOR_TAB_ID_PREFIX}-${content}`}
                className="flex min-h-0 flex-1 flex-col p-2"
            >
                {renderSidebarContent(content)}
            </div>
        </div>
    )

}
