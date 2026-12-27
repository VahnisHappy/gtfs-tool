import { useCallback, useLayoutEffect, useMemo, useRef } from "react";
import { useDispatch, useSelector } from "react-redux";
import type { RootState } from "../../store";
import { openTripDetail } from "../../store/slices/appSlice";
import ButtonAction from "../atoms/ButtonAction";
import RouteLine from "../atoms/RouteLine";
import TripCard from "../molecules/TripCard";
import { useUnsavedChanges } from "../../hooks/unsavedChanges";
import ListCount from "../molecules/ListCount";
import LoadFailed from "../molecules/LoadFailed";
import ScrollArea from "../molecules/ScrollArea";
import { groupTripsByRoute, type TripGroup } from "../../services/tripStopTimes";
import { weekdaysLabel } from "../../services/dates";

/** A route group's heading: the route's colour line and short name (its id without one); a missing route in the danger colour */
function GroupHeading({ group, id }: { group: TripGroup, id: string }) {
    if (group.route) {
        return (
            <h3 id={id} className="mb-0! flex min-w-0 items-center gap-2 px-2 pt-3 pb-1 text-xs font-semibold text-ink">
                <RouteLine color={group.route.color} />
                <span className="truncate" title={group.route.name.value || group.route.id.value}>{group.route.name.value || group.route.id.value}</span>
            </h3>
        );
    }
    return (
        <h3 id={id} className="mb-0! break-words px-2 pt-3 pb-1 text-xs font-semibold text-danger-ink">
            {group.routeId ? `route ${group.routeId} not found` : 'no route'}
        </h3>
    );
}

export default function TripContent() {
    const trips = useSelector((state: RootState) => state.tripState.data);
    const routes = useSelector((state: RootState) => state.routeState.data);
    const calendars = useSelector((state: RootState) => state.calendarState.data);
    const isTripDetailOpen = useSelector((state: RootState) => state.appState.isTripDetailOpen);
    const selectedTripDetail = useSelector((state: RootState) => state.appState.selectedTrip);
    /** The trips couldn't be loaded: an empty list doesn't mean there are none */
    const loadFailed = useSelector((state: RootState) => state.loadState.trips.error !== null);
    const dispatch = useDispatch();
    const { guard } = useUnsavedChanges();
    // By route (as the routes tab), then by first departure (the lists hold saved items only:
    // a new one is in its panel until saved)
    const groups = useMemo(() => groupTripsByRoute(trips, routes), [trips, routes]);
    /** Each calendar's weekdays, by service_id */
    const daysById = useMemo(() => new Map(calendars.map(c => [c.id.value, weekdaysLabel(c.days)])), [calendars]);

    // The highlighted row is the trip whose panel is open
    const selectedTrip = isTripDetailOpen && selectedTripDetail?.mode === 'edit'
        ? selectedTripDetail.tripIndex ?? null
        : null;

    const handleNewTrip = () => guard(() => {
        dispatch(openTripDetail({ mode: 'new' }));
    });

    /**
     * Row click: select the trip and open its panel (the panel fits the map to its route).
     * A click on the selected trip deselects it and closes the panel (asking first about
     * unsaved changes). Read through a ref, so the rows' handler stays the same function
     * and only the rows that change re-render.
     */
    const latest = useRef({ trips, selectedTrip, guard });
    useLayoutEffect(() => { latest.current = { trips, selectedTrip, guard }; });
    const handleOpenTrip = useCallback((index: number) => {
        const { trips, selectedTrip, guard } = latest.current;
        if (selectedTrip === index) {
            guard();
            return;
        }
        guard(() => {
            dispatch(openTripDetail({ mode: 'edit', ...trips[index], tripIndex: index }));
        });
    }, [dispatch]);

    const hasRoutes = routes.some(r => r.id.value);
    const hasCalendars = calendars.some(c => c.id.value);
    const firstAdd = !hasRoutes && !hasCalendars ? 'a route (routes tab) and a service (calendar tab)'
        : !hasRoutes ? 'a route (routes tab)'
        : !hasCalendars ? 'a service (calendar tab)'
        : null;

    return (
        <div className="flex min-h-0 w-full flex-1">
            <div className="flex-1 flex flex-col min-h-0 min-w-0 transition-all duration-300 ease-in-out">
                <div className="shrink-0 pb-2 border-b border-line">
                    <ButtonAction label="new trip" onClick={handleNewTrip} fullWidth />
                </div>

            <LoadFailed kind="trips" />
            <ListCount count={trips.length} noun="trip" />
            <ScrollArea>
                    {trips.length === 0 ? !loadFailed && (
                        <div className="space-y-1 px-4 py-4 text-center">
                            <p className="text-sm font-medium text-ink">no trips yet</p>
                            <p className="text-xs text-ink-muted">A trip is one vehicle run along a route at a set time.</p>
                            {firstAdd && <p className="text-xs text-ink">To add one, first add {firstAdd}.</p>}
                        </div>
                    ) : (
                        groups.map(group => {
                            const headingId = `trip-group-${group.key}`;
                            return (
                                <section key={group.key} aria-labelledby={headingId}>
                                    <GroupHeading group={group} id={headingId} />
                                    <ul className="space-y-0">
                                        {group.tripIndexes.map(index => {
                                            const serviceId = trips[index].serviceId;
                                            return (
                                                <TripCard
                                                    key={index}
                                                    trip={trips[index]}
                                                    index={index}
                                                    days={serviceId ? daysById.get(serviceId) ?? null : null}
                                                    isSelected={selectedTrip === index}
                                                    onSelect={handleOpenTrip}
                                                />
                                            );
                                        })}
                                    </ul>
                                </section>
                            );
                        })
                    )}
            </ScrollArea>
            </div>
        </div>
    )
}
