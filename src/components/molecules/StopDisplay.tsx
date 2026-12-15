import { useSyncExternalStore } from "react";
import { useSelector, useDispatch } from "react-redux";
import type { RootState } from "../../store";
import { StopActions, AppActions } from "../../store/actions";
import StopMarker from "../atoms/StopMarker";
import { stopHighlight } from "../../services/stopHighlight";
import { stopDrag } from "../../services/mapLabels";

export type StopDisplayProps = {
    onClick?: (index: number) => void;
}

export default function StopDisplay({ onClick }: StopDisplayProps) {
    const dispatch = useDispatch();
    const stops = useSelector((state: RootState) => state.stopState.data);
    const selectedIndex = useSelector((state: RootState) => state.stopState.selectedIndex);
    const selectedStop = useSelector((state: RootState) => state.appState.selectedStop);
    const isStopDetailOpen = useSelector((state: RootState) => state.appState.isStopDetailOpen);
    const placing = useSelector((state: RootState) => state.appState.mode === 'mark');
    // A stop hovered or focused in a list (the route's stop sequence): shown like the selection
    const highlighted = useSyncExternalStore(stopHighlight.subscribe, stopHighlight.get);

    // Determine which stop is being edited (has detail panel open)
    const editingStopIndex = isStopDetailOpen && selectedStop?.stopIndex !== undefined
        ? selectedStop.stopIndex
        : null;

    const handleDragEnd = (index: number, lat: number, lng: number) => {
        // Update stop coordinates in the stop state
        dispatch(StopActions.setCoordinates({ index, lat, lng }));
        // Also update the appState so StopContentDetail form fields sync
        dispatch(AppActions.updateStopCoordinates({ lat, lng, stopIndex: index }));
        // The stop holds its new position: its map label goes back to following it
        stopDrag.set(null);
    };

    return <>
        {stops.map((stop, index) => (
            <StopMarker
                key={index}
                stop={stop}
                isSelected={selectedIndex === index || (highlighted !== null && stop.id.value === highlighted)}
                isDraggable={editingStopIndex === index}
                isPlacing={placing}
                onClick={() => onClick?.(index)}
                // Its map label follows the marker while it's dragged
                onDrag={(lat, lng) => stopDrag.set({ index, lat, lng })}
                onDragEnd={(lat, lng) => handleDragEnd(index, lat, lng)}
            />
        ))}
    </>
}