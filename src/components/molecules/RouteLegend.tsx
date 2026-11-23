import { useSelector } from 'react-redux';
import type { RootState } from '../../store';
import { ROUTE_LAYER_STYLE } from '../../data';
import { routeBufferMeters } from '../../services/routeArea';
import { UI_PULL_RADIUS } from '../../services/stationPlanRunner';

/** Map legend shown while the planner follows a GTFS route */
export default function RouteLegend() {
    const importedRoute = useSelector((state: RootState) => state.appState.importedRoute);
    const plannedCount = useSelector((state: RootState) => state.appState.plannedStations.length);

    if (!importedRoute) return null;

    return (
        <div className="absolute left-3 bottom-8 z-10 bg-white/95 rounded-md border border-gray-200 shadow-md px-3 py-2 text-xs text-gray-700 space-y-1.5">
            <div className="flex items-center gap-2">
                <span className="w-6 h-[3px] rounded" style={{ backgroundColor: ROUTE_LAYER_STYLE.importedLine }} />
                GTFS route
            </div>
            <div className="flex items-center gap-2">
                <span
                    className="w-6 h-3 rounded-sm border border-dashed"
                    style={{ borderColor: ROUTE_LAYER_STYLE.buffer, backgroundColor: `${ROUTE_LAYER_STYLE.buffer}14` }}
                />
                POI area ({routeBufferMeters(UI_PULL_RADIUS)} m buffer)
            </div>
            <div className="flex items-center gap-2">
                <span className="w-6 flex justify-center">
                    <span className="w-2.5 h-2.5 rounded-full border-2 bg-transparent" style={{ borderColor: ROUTE_LAYER_STYLE.realStopStroke }} />
                </span>
                Real stops ({importedRoute.realStops.length})
            </div>
            <div className="flex items-center gap-2">
                <span className="w-6 flex justify-center">
                    <span
                        className="w-4 h-4 rounded-full text-white text-[9px] font-bold flex items-center justify-center border-2 border-white"
                        style={{ backgroundColor: ROUTE_LAYER_STYLE.modelStop }}
                    >
                        1
                    </span>
                </span>
                Model stops{plannedCount > 0 ? ` (${plannedCount})` : ''}
            </div>
        </div>
    );
}
