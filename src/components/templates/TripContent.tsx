import { useMemo } from "react";
import { useDispatch, useSelector } from "react-redux";
import type { RootState } from "../../store";
import { openTripDetail } from "../../store/slices/appSlice";
import ButtonAction from "../atoms/ButtonAction";
import TripCard from "../molecules/TripCard";
import { useUnsavedChanges } from "../../hooks/unsavedChanges";
import ListCount from "../molecules/ListCount";
import LoadFailed from "../molecules/LoadFailed";
import ScrollArea from "../molecules/ScrollArea";
import { indexesSortedById } from "../../services/naturalSort";

export default function TripContent() {
    const trips = useSelector((state: RootState) => state.tripState.data);
    const isTripDetailOpen = useSelector((state: RootState) => state.appState.isTripDetailOpen);
    const selectedTripDetail = useSelector((state: RootState) => state.appState.selectedTrip);
    /** The trips couldn't be loaded: an empty list doesn't mean there are none */
    const loadFailed = useSelector((state: RootState) => state.loadState.trips.error !== null);
    const dispatch = useDispatch();
    const { guard } = useUnsavedChanges();
    // Sorted by id (the lists hold saved items only: a new one is in its panel until saved)
    const displayOrder = useMemo(() => indexesSortedById(trips, item => item.id.value), [trips]);

    // The highlighted row is the trip whose panel is open
    const selectedTrip = isTripDetailOpen && selectedTripDetail?.mode === 'edit'
        ? selectedTripDetail.tripIndex ?? null
        : null;

    const handleNewTrip = () => guard(() => {
        dispatch(openTripDetail({ mode: 'new' }));
    });

    /**
     * Row click: select the trip and open its panel. The map stays where it is ("zoom to
     * trip" in the panel fits it). A click on the selected trip deselects it and closes the
     * panel (asking first about unsaved changes).
     */
    const handleOpenTrip = (index: number) => {
        if (selectedTrip === index) {
            guard();
            return;
        }
        guard(() => {
            dispatch(openTripDetail({ mode: 'edit', ...trips[index], tripIndex: index }));
        });
    };

    return (
        <div className="flex min-h-0 w-full flex-1">
            <div className="flex-1 flex flex-col min-h-0 transition-all duration-300 ease-in-out">
                <div className="shrink-0 pb-2 border-b border-glass-rule">
                    <ButtonAction label="new trip" onClick={handleNewTrip} fullWidth />
                </div>

            <LoadFailed kind="trips" />
            <ListCount count={trips.length} noun="trip" />
            <ScrollArea>
                    {displayOrder.length === 0 ? !loadFailed && (
                        <p className="text-ink-muted text-sm px-4 py-4 text-center">no trips available. click "new trip" to create one.</p>
                    ) : (
                        <ul className="space-y-0">
                        {/* Sorted by trip ID for display; each card keeps its position in the trip list */}
                        {displayOrder.map(index => {
                            const trip = trips[index];
                            const routeName = trip.routeId ?? undefined;
                            const calendarId = trip.serviceId ?? undefined;

                            return (
                                <TripCard
                                    key={index}
                                    trip={trip}
                                    routeName={routeName}
                                    calendarId={calendarId}
                                    isSelected={selectedTrip === index}
                                    onSelect={() => handleOpenTrip(index)}
                                />
                            );
                        })}
                    </ul>
                    )}
            </ScrollArea>
            </div>
        </div>
    )
}