import { useDispatch, useSelector } from "react-redux"
import type { RootState } from "../../store"
import { openRouteDetail } from "../../store/slices/appSlice"
import { RouteActions } from "../../store/actions"
import ButtonAction from "../atoms/ButtonAction"
import RouteLine from "../atoms/RouteLine"
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react"
import ListRow from "../molecules/ListRow"
import { newRouteColor } from "../../theme/colors"
import ListCount from "../molecules/ListCount"
import LoadFailed from "../molecules/LoadFailed"
import ScrollArea from "../molecules/ScrollArea"
import { indexesSortedById } from "../../services/naturalSort";
import { useUnsavedChanges } from "../../hooks/unsavedChanges"
import { useOpenRoute } from "../../hooks/useRoutePanel"
import { routeFocus } from "../../services/stopHighlight"
import type { Route } from "../../types"
import RouteTripsUpdate from "../organisms/RouteTripsUpdate";

const plural = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`;

/**
 * A route in the routes list: its colour as an upright bar, its name with its id below
 * (the id alone without a name), and on the right its number of stops and trips ("no line
 * drawn" in place of the trips without a shape). Hovering or focusing it brings the route forward on the map (routeFocus, the
 * others faded; the map doesn't move); leaving it puts everything back. A name cut short
 * is shown in full in a tooltip.
 */
const RouteRow = memo(function RouteRow({ route, index, trips, isSelected, onSelect }: {
    route: Route, index: number, trips: number, isSelected: boolean, onSelect: (index: number) => void,
}) {
    const id = route.id.value;
    const name = route.name.value.trim();
    const noLine = !(route.path?.length >= 2);
    const titleRef = useRef<HTMLSpanElement>(null);
    // Measured only when the row is hovered or focused
    const [cut, setCut] = useState(false);
    const reveal = () => {
        const el = titleRef.current;
        if (el) setCut(el.scrollWidth > el.clientWidth);
        routeFocus.setHover({ routeId: id, stopIds: new Set(route.stopIds), fadeStops: false });
    };
    const conceal = () => {
        if (routeFocus.get()?.routeId === id) routeFocus.setHover(null);
    };
    return (
        <ListRow
            isSelected={isSelected}
            onSelect={() => onSelect(index)}
            onReveal={reveal}
            onConceal={conceal}
            tooltip={{ id: `route-row-${index}-full`, text: name ? `${name} (${id})` : id, show: cut }}
        >
            <div className="flex items-center gap-2.5">
                <RouteLine color={route.color} />
                <div className="min-w-0 flex-1">
                    <span ref={titleRef} className="block truncate text-sm font-medium text-ink">{name || id}</span>
                    {/* Commas only for screen readers: "Sukhumvit, R1, 3 stops, 2 trips" */}
                    {name && <><span className="sr-only">, </span><span className="block truncate text-xs text-ink-muted">{id}</span></>}
                </div>
                <div className="shrink-0 text-right text-xs tabular-nums">
                    <span className="block text-ink"><span className="sr-only">, </span>{plural(route.stopIds.length, 'stop')}</span>
                    {/* No line: that, in place of the trip count */}
                    <span className="block text-ink-muted"><span className="sr-only">, </span>{noLine ? 'no line drawn' : trips === 0 ? 'no trips' : plural(trips, 'trip')}</span>
                </div>
            </div>
        </ListRow>
    );
});

export default function RouteContent() {
    const routes = useSelector((state: RootState) => state.routeState.data)
    const trips = useSelector((state: RootState) => state.tripState.data)
    /** The routes couldn't be loaded: an empty list doesn't mean there are none */
    const loadFailed = useSelector((state: RootState) => state.loadState.routes.error !== null)
    const dispatch = useDispatch()
    const isRouteDetailOpen = useSelector((state: RootState) => state.appState.isRouteDetailOpen)
    const selectedRoute = useSelector((state: RootState) => state.appState.selectedRoute);
    // The selected route is the one whose panel is open
    const selectedRouteIndex = isRouteDetailOpen ? selectedRoute?.routeIndex ?? null : null;
    // Sorted by id (the lists hold saved items only: a new one is in its panel until saved)
    const displayOrder = useMemo(() => indexesSortedById(routes, item => item.id.value), [routes]);
    /** Each route's number of trips, by route_id */
    const tripCounts = useMemo(() => {
        const counts = new Map<string, number>();
        for (const trip of trips) if (trip.routeId) counts.set(trip.routeId, (counts.get(trip.routeId) ?? 0) + 1);
        return counts;
    }, [trips]);

    const { guard } = useUnsavedChanges()
    // Another tab: a hovered row's focus goes with the list
    useEffect(() => () => routeFocus.setHover(null), [])

    const handleNewRoute = () => guard(() => {
        // The first colour no route uses yet (the least used once all are); the panel can change it
        const initialColor = newRouteColor(routes.map(r => r.color));

        // A draft, apart from the list until it's saved
        dispatch(RouteActions.createRoute(initialColor));
        dispatch(openRouteDetail({ mode: 'new' }));
    })

    /**
     * Row click: open the route's panel (stops can be added on the map; the panel fits the
     * map to the route). A click on the selected route closes it (asking first about
     * unsaved changes).
     */
    const openRoute = useOpenRoute()
    const handleOpenRoute = useCallback((index: number) => openRoute(index), [openRoute])

    return (
        <div className="flex min-h-0 w-full flex-1">
            <div className="flex-1 flex flex-col min-h-0 min-w-0 transition-all duration-300 ease-in-out">
                <div className="shrink-0 pb-2 border-b border-line">
                    <ButtonAction label="new route" onClick={handleNewRoute} fullWidth />
                </div>
                <LoadFailed kind="routes" />
                <RouteTripsUpdate className="pt-2" />
                <ListCount count={routes.length} noun="route" />
                <ScrollArea>
                    {displayOrder.length === 0 ? !loadFailed && (
                        <div className="space-y-1 px-4 py-4 text-center">
                            <p className="text-sm font-medium text-ink">no routes yet</p>
                            <p className="text-xs text-ink-muted">A route is the line a bus follows, through its stops.</p>
                        </div>
                    ) : (
                        // Leaving the list puts the map back (a row left by scrolling away gets no leave event)
                        <ul className="space-y-0" onPointerLeave={() => routeFocus.setHover(null)}>
                            {/* Sorted by ID for display; each row keeps its position in the route list */}
                            {displayOrder.map(index => (
                                <RouteRow
                                    key={index}
                                    route={routes[index]}
                                    index={index}
                                    trips={tripCounts.get(routes[index].id.value) ?? 0}
                                    isSelected={selectedRouteIndex === index}
                                    onSelect={handleOpenRoute}
                                />
                            ))}
                        </ul>
                    )}
                </ScrollArea>
            </div>
        </div>
    )
}
