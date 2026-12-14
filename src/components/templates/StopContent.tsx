import { useDispatch, useSelector } from "react-redux";
import { useMemo, useRef } from "react";
import type { RootState } from "../../store";
import { openPlanner, openStopDetail } from "../../store/slices/appSlice";
import { StopActions, MapActions } from "../../store/actions";
import ButtonAction from "../atoms/ButtonAction";
import StopContentDetail from "../organisms/StopContentDetail";
import StopCard from "../molecules/StopCard";
import ScrollArea from "../molecules/ScrollArea";
import { indexesSortedById } from "../../services/naturalSort";
import { nextFreeStopId } from "../../services/uniqueIds";
import { useUnsavedChanges } from "../../hooks/unsavedChanges";

export default function StopContent() {
    const stops = useSelector((state: RootState) => state.stopState.data);
    const selectedStopIndex = useSelector((state: RootState) => state.stopState.selectedIndex);
    const selectedStop = useSelector((state: RootState) => state.appState.selectedStop);
    const isStopDetailOpen = useSelector((state: RootState) => state.appState.isStopDetailOpen);
    const dispatch = useDispatch();
    const stopListRef = useRef<HTMLDivElement>(null);
    const displayOrder = useMemo(() => indexesSortedById(stops, s => s.id.value), [stops]);

    const { guard } = useUnsavedChanges();

    const handleNewStop = () => guard(() => {
        dispatch(StopActions.selectStop(null));
        // Open detail panel in 'new' mode, which also sets mode to 'mark'
        dispatch(openStopDetail({
            mode: 'new',
            // A free stop_id from the start, so routes can use the stop before it is saved
            id: { value: nextFreeStopId(stops.map(s => s.id.value)), error: undefined },
            lat: null,
            lng: null
        }));
    });

    // One click: select the stop, fly to it and open its panel (where it can be moved, edited or deleted)
    const handleOpenStop = (index: number) => {
        if (isStopDetailOpen && selectedStop?.mode === 'edit' && selectedStop.stopIndex === index) return;
        guard(() => {
            const stop = stops[index];
            dispatch(StopActions.selectStop(index));
            dispatch(MapActions.flyToLocation({ lat: stop.lat, lng: stop.lng, zoom: 16 }));
            dispatch(openStopDetail({ mode: 'edit', ...stop, stopIndex: index }));
        });
    };

    return ( // TODO Can search stops by name or id (searchbox)
        
        <div className="flex min-h-0 w-full flex-1">
            <div
                className="flex-1 flex flex-col min-h-0 transition-all duration-300 ease-in-out"
                ref={stopListRef}
            >
                <div className="grid shrink-0 grid-cols-2 gap-2 pb-2 border-b border-glass-rule">
                    <button
                        type="button"
                        onClick={() => guard(() => dispatch(openPlanner()))}
                        className="flex w-full items-center justify-center rounded-md bg-[#ff7a2f] px-2 py-2 text-sm font-medium text-white hover:bg-[#f0691a]"
                    >
                        find POI
                    </button>
                    <ButtonAction label="new stop" onClick={handleNewStop} fullWidth />
                </div>
                <div className="shrink-0 py-2">
                    <h3 className="font-semibold text-ink">stop list ({stops.length})</h3>
                </div>
                <ScrollArea>
                    {stops.length === 0 ? (
                        <p className="text-ink-muted text-sm px-4 py-4 text-center">no stops created yet. click "new stop" to add one.</p>
                    ) : (
                        <ul className="space-y-0">
                            {/* Sorted by ID for display; each card keeps its position in the stop list */}
                            {displayOrder.map(index => (
                                <StopCard
                                    key={stops[index].id.value || `new-${index}`}
                                    stop={stops[index]}
                                    index={index}
                                    isSelected={selectedStopIndex === index}
                                    onSelect={() => handleOpenStop(index)}
                                />
                            ))}
                        </ul>
                    )}
                </ScrollArea>
            </div>
            <StopContentDetail />
        </div>
    );
}