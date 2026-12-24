import { useDispatch, useSelector } from "react-redux";
import { useMemo, useRef } from "react";
import type { RootState } from "../../store";
import { openStopDetail } from "../../store/slices/appSlice";
import { StopActions } from "../../store/actions";
import ButtonAction from "../atoms/ButtonAction";
import ListRow from "../molecules/ListRow";
import ListCount from "../molecules/ListCount";
import LoadFailed from "../molecules/LoadFailed";
import ScrollArea from "../molecules/ScrollArea";
import PlanStationsLink from "../organisms/planner/PlanStationsLink";
import { indexesSortedById } from "../../services/naturalSort";
import { useStartNewStop } from "../../hooks/useStartNewStop";
import { useUnsavedChanges } from "../../hooks/unsavedChanges";

export default function StopContent() {
    const stops = useSelector((state: RootState) => state.stopState.data);
    const selectedStopIndex = useSelector((state: RootState) => state.stopState.selectedIndex);
    const selectedStop = useSelector((state: RootState) => state.appState.selectedStop);
    const isStopDetailOpen = useSelector((state: RootState) => state.appState.isStopDetailOpen);
    /** The stops couldn't be loaded: an empty list doesn't mean there are none */
    const loadFailed = useSelector((state: RootState) => state.loadState.stops.error !== null);
    const dispatch = useDispatch();
    const stopListRef = useRef<HTMLDivElement>(null);
    // Sorted by id (the lists hold saved items only: a new one is in its panel until saved)
    const displayOrder = useMemo(() => indexesSortedById(stops, item => item.id.value), [stops]);

    const { guard } = useUnsavedChanges();

    const handleNewStop = useStartNewStop();

    /**
     * Row click: select the stop and open its panel (where it can be moved, edited or
     * deleted). The map stays where it is ("zoom to stop" in the panel moves it). A click
     * on the selected stop deselects it and closes the panel (asking first about unsaved
     * changes).
     */
    const handleOpenStop = (index: number) => {
        if (isStopDetailOpen && selectedStop?.mode === 'edit' && selectedStop.stopIndex === index) {
            guard();
            return;
        }
        guard(() => {
            const stop = stops[index];
            dispatch(StopActions.selectStop(index));
            dispatch(openStopDetail({ mode: 'edit', ...stop, stopIndex: index }));
        });
    };

    return ( // TODO Can search stops by name or id (searchbox)
        
        <div className="flex min-h-0 w-full flex-1">
            <div
                className="flex-1 flex flex-col min-h-0 transition-all duration-300 ease-in-out"
                ref={stopListRef}
            >
                <div className="shrink-0 pb-2 border-b border-line">
                    <ButtonAction label="new stop" onClick={handleNewStop} fullWidth />
                    {stops.length > 0 && (
                        <div className="mt-1.5 flex justify-center">
                            <PlanStationsLink />
                        </div>
                    )}
                </div>
                <LoadFailed kind="stops" />
                <ListCount count={stops.length} noun="stop" />
                <ScrollArea>
                    {displayOrder.length === 0 ? !loadFailed && (
                        <div className="flex flex-col items-center gap-3 px-4 py-4 text-center">
                            <p className="text-ink-muted text-sm">no stops created yet.</p>
                            <p className="text-ink-muted text-sm">click "new stop" to create one.</p>
                            {/* <ButtonAction label="new stop" onClick={handleNewStop} /> */}
                            <PlanStationsLink alternative arrow />
                        </div>
                    ) : (
                        <ul className="space-y-0">
                            {/* Sorted by ID for display; each row keeps its position in the stop list */}
                            {displayOrder.map(index => (
                                <ListRow
                                    key={stops[index].id.value || `new-${index}`}
                                    id={stops[index].id.value}
                                    name={stops[index].name.value}
                                    isSelected={selectedStopIndex === index}
                                    onSelect={() => handleOpenStop(index)}
                                />
                            ))}
                        </ul>
                    )}
                </ScrollArea>
            </div>
        </div>
    );
}