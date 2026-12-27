import { useSyncExternalStore } from "react";
import { useSelector, useDispatch } from "react-redux";
import { useMap } from "react-map-gl/mapbox";
import type { RootState } from "../../store";
import { StopActions, AppActions } from "../../store/actions";
import StopMarker from "../atoms/StopMarker";
import { stopHighlight, routeFocus } from "../../services/stopHighlight";
import { stopDrag, stopHover } from "../../services/mapLabels";
import type { Point, Stop } from "../../types";
import { PLANNER_DRAWING_MODES } from "../../data";

export type StopDisplayProps = {
    /** A stop clicked, and the map position under the pointer (null if the map isn't there) */
    onClick?: (index: number, point: Point | null) => void;
}

export default function StopDisplay({ onClick }: StopDisplayProps) {
    const dispatch = useDispatch();
    const stops = useSelector((state: RootState) => state.stopState.data);
    const selectedIndex = useSelector((state: RootState) => state.stopState.selectedIndex);
    const selectedStop = useSelector((state: RootState) => state.appState.selectedStop);
    const isStopDetailOpen = useSelector((state: RootState) => state.appState.isStopDetailOpen);
    const mode = useSelector((state: RootState) => state.appState.mode);
    const placing = mode === 'mark';
    // Drawing a planner area or point: a click on a stop places it there, and stops stay put
    const drawing = PLANNER_DRAWING_MODES.includes(mode);
    const { current: map } = useMap();
    // A stop hovered or focused in a list (the route's stop sequence): shown like the selection
    const highlighted = useSyncExternalStore(stopHighlight.subscribe, stopHighlight.get);
    // A trip open in its panel: its stops on top, the others faded (a route's focus fades no stops)
    const focus = useSyncExternalStore(routeFocus.subscribe, routeFocus.get);
    const stopFocus = focus?.fadeStops ? focus.stopIds : null;

    // Determine which stop is being edited (has detail panel open)
    const editingStopIndex = isStopDetailOpen && selectedStop?.stopIndex !== undefined
        ? selectedStop.stopIndex
        : null;

    /** The map position under the pointer of a click */
    const pointAt = (event: MouseEvent): Point | null => {
        if (!map) return null;
        const rect = map.getCanvas().getBoundingClientRect();
        const { lat, lng } = map.unproject([event.clientX - rect.left, event.clientY - rect.top]);
        return { lat, lng };
    };

    const handleDragEnd = (index: number, lat: number, lng: number) => {
        // Update stop coordinates in the stop state
        dispatch(StopActions.setCoordinates({ index, lat, lng }));
        // Also update the appState so StopContentDetail form fields sync
        dispatch(AppActions.updateStopCoordinates({ lat, lng, stopIndex: index }));
        // The stop holds its new position: its map label goes back to following it
        stopDrag.set(null);
    };

    // A new stop being placed: the panel's draft (not in the list until it's saved), draggable
    const draft: Stop | null = isStopDetailOpen && selectedStop?.mode === 'new'
        && typeof selectedStop.lat === 'number' && typeof selectedStop.lng === 'number'
        ? { id: { value: selectedStop.id?.value ?? '' }, name: { value: '' }, lat: selectedStop.lat, lng: selectedStop.lng, isNew: true }
        : null;

    return <>
        {draft && (
            <StopMarker
                key="draft"
                stop={draft}
                isSelected
                isDraggable={!drawing}
                isPlacing={placing || drawing}
                onDragEnd={(lat, lng) => dispatch(AppActions.updateStopCoordinates({ lat, lng }))}
            />
        )}
        {stops.map((stop, index) => (
            <StopMarker
                key={index}
                stop={stop}
                faded={!!stopFocus && !stopFocus.has(stop.id.value)}
                raised={!!stopFocus && stopFocus.has(stop.id.value)}
                isSelected={selectedIndex === index || editingStopIndex === index || (highlighted !== null && stop.id.value === highlighted)}
                isDraggable={editingStopIndex === index && !drawing}
                isPlacing={placing || drawing}
                onClick={(_stop, event) => onClick?.(index, pointAt(event))}
                // Its map label follows the marker while it's dragged
                onDrag={(lat, lng) => stopDrag.set({ index, lat, lng })}
                onDragEnd={(lat, lng) => handleDragEnd(index, lat, lng)}
                // Its name always shows while it's hovered
                onHover={hovered => {
                    if (hovered) stopHover.set(stop.id.value);
                    else if (stopHover.get() === stop.id.value) stopHover.set(null);
                }}
            />
        ))}
    </>
}