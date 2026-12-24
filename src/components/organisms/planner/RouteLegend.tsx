import { useSelector } from 'react-redux';
import type { RootState } from '../../../store';
import { routeBufferMeters } from '../../../services/routeArea';
import { UI_PULL_RADIUS } from '../../../services/stationPlanRunner';
import { usePlanMethod } from '../../../hooks/usePlanMethod';
import StopShapeIcon from '../../atoms/StopShapeIcon';

/**
 * Map legend shown while the planner follows a GTFS route: the same colours
 * (theme tokens = MAP_THEME in theme/colors.ts) and shapes as the map
 */
export default function RouteLegend() {
    const importedRoute = useSelector((state: RootState) => state.appState.importedRoute);
    const plannedCount = useSelector((state: RootState) => state.appState.plannedStations.length);
    const method = usePlanMethod();

    if (!importedRoute) return null;

    return (
        <div className="absolute left-3 bottom-8 z-10 bg-panel-solid/95 rounded-md border border-line shadow-md px-3 py-2 text-xs text-ink space-y-1.5">
            <div className="flex items-center gap-2">
                <span aria-hidden="true" className="w-6 h-[3px] rounded bg-route" />
                GTFS route
            </div>
            <div className="flex items-center gap-2">
                <span aria-hidden="true" className="w-6 h-3 rounded-sm border border-dashed border-area bg-area/8" />
                POI area ({routeBufferMeters(UI_PULL_RADIUS)} m buffer)
            </div>
            <div className="flex items-center gap-2">
                <span className="w-6 flex justify-center">
                    <StopShapeIcon kind="real" size={14} />
                </span>
                Real stops ({importedRoute.realStops.length})
            </div>
            <div className="flex items-center gap-2">
                <span className="w-6 flex justify-center">
                    <StopShapeIcon kind={method === 'grid-sa' ? 'grid' : 'gravity'} size={20}>1</StopShapeIcon>
                </span>
                Model stops{plannedCount > 0 ? ` (${plannedCount})` : ''}
            </div>
        </div>
    );
}
