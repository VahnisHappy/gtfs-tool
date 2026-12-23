import { useSelector } from "react-redux";
import type { RootState } from "../../store";
import type { Content as ContentType} from "../../types";
import StopContent from "../templates/StopContent";
import RouteContent from "../templates/RouteContent";
import CalendarContent from "../templates/CalendarContent";
import TripContent from "../templates/TripContent";
import ExportGTFSContent from "../templates/ExportGTFSContent";
import StopContentDetail from "../organisms/StopContentDetail";
import RouteContentDetail from "../organisms/RouteContentDetail";
import CalendarContentDetail from "../organisms/CalendarContentDetail";
import TripContentDetail from "../organisms/TripContentDetail";
import EditorTabs from "../organisms/EditorTabs";
import SectionErrorBoundary from "../organisms/SectionErrorBoundary";
import { PANEL_FILL, PANEL_FRAME } from "../../theme/styles";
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
    // Which detail panel is open, on what: a change tries a failed right panel again
    const detailKey = useSelector((state: RootState) => {
        const app = state.appState;
        const open = [app.selectedStop, app.selectedRoute, app.selectedCalendar, app.selectedTrip]
            .map(item => (item ? `${item.mode}:${item.id?.value ?? ''}` : '-'));
        return open.join('|');
    })
    return (
        <div data-covers-map="panel" className={`absolute left-3 top-3 z-20 flex max-h-[calc(100vh-60px)] w-80 flex-col ${PANEL_FRAME}`}>
            {/* The fill sits on its own layer: a backdrop filter on the panel would trap the fixed detail panels inside it */}
            <div aria-hidden="true" className={`pointer-events-none absolute inset-0 -z-10 rounded-xl ${PANEL_FILL}`} />
            <EditorTabs />
            <div
                id={EDITOR_TABPANEL_ID}
                role="tabpanel"
                aria-labelledby={`${EDITOR_TAB_ID_PREFIX}-${content}`}
                className="flex min-h-0 flex-col p-2" 
            >
                <SectionErrorBoundary what={`the ${content} tab`} placement="inline" resetKey={content}>
                    {renderSidebarContent(content)}
                </SectionErrorBoundary>
            </div>
            {/* The detail panels (fixed, on the right) stay mounted when the tab changes, so one
                closed by a tab switch can slide out like any other */}
            <SectionErrorBoundary what="the details panel" placement="right" resetKey={detailKey}>
                <StopContentDetail />
                <RouteContentDetail />
                <CalendarContentDetail />
                <TripContentDetail />
            </SectionErrorBoundary>
        </div>
    )

}
