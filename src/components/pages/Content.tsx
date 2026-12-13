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
import { GLASS_FILL, GLASS_FRAME } from "../atoms/glass";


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
        // Floats over the map: 12 px from the top and left, and at least 48 px clear of the
        // bottom so the Mapbox logo and attribution stay visible. Grows with its content; the
        // list scrolls inside it.
        // Sizing is a pure flex chain (flex-1 min-h-0 down to the list's ScrollArea, no percentage
        // heights, which resolve to auto without a fixed panel height); overflow-hidden clips
        // anything left to the rounded border.
        <div className={`absolute left-3 top-3 z-20 flex max-h-[calc(100vh-60px)] w-80 flex-col overflow-hidden text-ink-soft ${GLASS_FRAME}`}>
            {/* The frosted glass is its own layer: a backdrop filter on the panel itself would make
                it the containing block of the detail panels (position: fixed) rendered in the lists */}
            <div aria-hidden="true" className={`pointer-events-none absolute inset-0 -z-10 ${GLASS_FILL}`} />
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
