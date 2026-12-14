import { useSelector } from "react-redux";
import type { RootState } from "../../store";
import type { Content as ContentType} from "../../types";
import StopContent from "../templates/StopContent";
import RouteContent from "../templates/RouteContent";
import CalendarContent from "../templates/CalendarContent";
import TripContent from "../templates/TripContent";
import ExportGTFSContent from "../templates/ExportGTFSContent";
import EditorTabs from "../organisms/EditorTabs";
import { TAB_PANEL_FILL, TAB_PANEL_FRAME } from "../atoms/glass";
import UnsavedChangesProvider from "../organisms/UnsavedChangesProvider";
import { EDITOR_TABPANEL_ID, EDITOR_TAB_ID_PREFIX } from "../organisms/editorTabIds";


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
        <UnsavedChangesProvider>
        <div className={`absolute left-3 top-3 z-20 flex max-h-[calc(100vh-60px)] w-80 flex-col ${TAB_PANEL_FRAME}`}>
            {/* The fill sits on its own layer: a backdrop filter on the panel would trap the fixed detail panels inside it */}
            <div aria-hidden="true" className={`pointer-events-none absolute inset-0 -z-10 rounded-xl ${TAB_PANEL_FILL}`} />
            <EditorTabs />
            <div
                id={EDITOR_TABPANEL_ID}
                role="tabpanel"
                aria-labelledby={`${EDITOR_TAB_ID_PREFIX}-${content}`}
                className="flex min-h-0 flex-col p-2" 
            >
                {renderSidebarContent(content)}
            </div>
        </div>
        </UnsavedChangesProvider>
    )

}
