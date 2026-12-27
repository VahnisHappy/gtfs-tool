import { useRef, useState } from "react";
import type { Stop } from "../../types";
import { Marker } from 'react-map-gl/mapbox';
import type { MarkerDragEvent, MarkerEvent } from 'react-map-gl/mapbox';
import { STOP_MARKER_HIT_AREA, stopMarkerDotClass } from '../../theme/styles';

export type StopMarkerProps = {
    stop: Stop;
    isSelected?: boolean;
    isDraggable?: boolean;
    /** A click here places something (a new stop, an area vertex, a planner point), so the cursor is a crosshair */
    isPlacing?: boolean;
    /** A click (not the one that ends a drag), with its mouse event */
    onClick?: (stop: Stop, event: MouseEvent) => void;
    /** The marker is being dragged and is here now */
    onDrag?: (lat: number, lng: number) => void;
    onDragEnd?: (lat: number, lng: number) => void;
    /** Not one of the open trip's stops: about 25 % (FADE_OPACITY), still clickable */
    faded?: boolean;
    /** One of the open trip's stops: above the others, as a selected one */
    raised?: boolean;
    /** The pointer is over the marker (true) or has left it (false) */
    onHover?: (hovered: boolean) => void;
}

export default function StopMarker({ stop, isSelected = false, isDraggable = false, isPlacing = false, onClick, onDrag, onDragEnd, faded = false, raised = false, onHover }: StopMarkerProps) {
    const [dragCoords, setDragCoords] = useState<{ lat: number; lng: number } | null>(null);
    const [isDragging, setIsDragging] = useState(false);
    /** A drag just ended: the click that the browser sends on release is not a click on the stop */
    const dragEnded = useRef(false);

    const handleDragStart = () => {
        setIsDragging(true);
        setDragCoords({ lat: stop.lat, lng: stop.lng });
    };

    const handleDrag = (e: MarkerDragEvent) => {
        setDragCoords({ lat: e.lngLat.lat, lng: e.lngLat.lng });
        onDrag?.(e.lngLat.lat, e.lngLat.lng);
    };

    const handleDragEnd = (e: MarkerDragEvent) => {
        setIsDragging(false);
        dragEnded.current = true;
        setDragCoords({ lat: e.lngLat.lat, lng: e.lngLat.lng });
        onDragEnd?.(e.lngLat.lat, e.lngLat.lng);
        // Keep overlay visible briefly, then clear
        setTimeout(() => setDragCoords(null), 2000);
    };

    return (
        <>
            <Marker
                longitude={stop.lng}
                latitude={stop.lat}
                draggable={isDraggable}
                onDragStart={handleDragStart}
                onDrag={handleDrag}
                onDragEnd={handleDragEnd}
                onClick={(e: MarkerEvent<MouseEvent>) => {
                    if (dragEnded.current) {
                        dragEnded.current = false;
                        return;
                    }
                    onClick?.(stop, e.originalEvent);
                }}
                // Anchored at its centre: a selected marker grows in place
                anchor="center"
                // Above the other stops, below the map's controls (z-index 2)
                className={isSelected || raised ? 'z-1' : ''}
            >
                {/* A 24 x 24 px transparent hit area (easy to click and drag) around the small visible dot */}
                <div
                    // A new press starts fresh, so a drag that ended without a click can't swallow this one
                    onPointerDown={() => { dragEnded.current = false; }}
                    onPointerEnter={() => onHover?.(true)}
                    onPointerLeave={() => onHover?.(false)}
                    // Faded on the hit area, not the marker (Mapbox sets the marker's own opacity)
                    data-faded={faded || undefined}
                    className={`${STOP_MARKER_HIT_AREA} ${faded ? 'opacity-25' : ''} ${isDraggable ? 'cursor-grab active:cursor-grabbing' : isPlacing ? 'cursor-crosshair' : 'cursor-pointer'}`}>
                    {/* The dot: theme/styles.ts (one size, scaled around its centre; white ring) */}
                    <div className={stopMarkerDotClass(isSelected, isDraggable)} />
                </div>
            </Marker>

            {/* Coordinate overlay during and after drag */}
            {isDraggable && dragCoords && (
                <Marker
                    longitude={dragCoords.lng}
                    latitude={dragCoords.lat}
                    anchor="bottom"
                    offset={[0, -24]}
                >
                    <div className={`pointer-events-none whitespace-nowrap rounded-lg px-2.5 py-1.5 font-mono text-[11px] text-white shadow-[0_2px_8px_rgba(0,0,0,0.3)] transition-colors duration-200 ${isDragging ? 'bg-black/85' : 'bg-primary/90'}`}>
                        <div className="mb-0.5 text-[10px] font-semibold text-white/80">
                            {isDragging ? 'Dragging...' : 'New position'}
                        </div>
                        <div>Lat: {dragCoords.lat.toFixed(6)}</div>
                        <div>Lng: {dragCoords.lng.toFixed(6)}</div>
                    </div>
                </Marker>
            )}
        </>
    );
}