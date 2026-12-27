import { useDispatch, useSelector } from "react-redux"
import type { RootState } from "../../store"
import { openRouteDetail } from "../../store/slices/appSlice"
import { RouteActions, AppActions } from "../../store/actions"
import ButtonAction from "../atoms/ButtonAction"
import { useMemo, useRef } from "react"
import ListRow from "../molecules/ListRow"
import { newRouteColor } from "../../theme/colors"
import ListCount from "../molecules/ListCount"
import LoadFailed from "../molecules/LoadFailed"
import ScrollArea from "../molecules/ScrollArea"
import { indexesSortedById } from "../../services/naturalSort";
import { useUnsavedChanges } from "../../hooks/unsavedChanges"

export default function RouteContent() {
    const routes = useSelector((state: RootState) => state.routeState.data)
    /** The routes couldn't be loaded: an empty list doesn't mean there are none */
    const loadFailed = useSelector((state: RootState) => state.loadState.routes.error !== null)
    const dispatch = useDispatch()
    const isRouteDetailOpen = useSelector((state: RootState) => state.appState.isRouteDetailOpen)
    const selectedRoute = useSelector((state: RootState) => state.appState.selectedRoute);
    // The selected route is the one whose panel is open
    const selectedRouteIndex = isRouteDetailOpen ? selectedRoute?.routeIndex ?? null : null;
    const routeListRef = useRef<HTMLDivElement>(null);
    // Sorted by id (the lists hold saved items only: a new one is in its panel until saved)
    const displayOrder = useMemo(() => indexesSortedById(routes, item => item.id.value), [routes]);

    const { guard } = useUnsavedChanges()

    const handleNewRoute = () => guard(() => {
        // The first colour no route uses yet (the least used once all are); the panel can change it
        const initialColor = newRouteColor(routes.map(r => r.color));

        // A draft, apart from the list until it's saved
        dispatch(RouteActions.createRoute(initialColor));
        dispatch(openRouteDetail({ mode: 'new' }));
    })

    /**
     * Row click: select the route and open its panel (stops can be added on the map). The
     * map stays where it is ("zoom to route" in the panel fits it). A click on the selected
     * route deselects it and closes the panel (asking first about unsaved changes).
     */
    const handleOpenRoute = (index: number) => {
        if (isRouteDetailOpen && selectedRoute?.mode === 'edit' && selectedRoute.routeIndex === index) {
            guard();
            return;
        }
        guard(() => {
            const route = routes[index];
            dispatch(RouteActions.startEditingRoute(index));
            dispatch(AppActions.setMode('draw')); // Set mode to draw so stops can be added
            dispatch(openRouteDetail({ mode: 'edit', ...route, routeIndex: index }));
        })
    }

    return (
        <div className="flex min-h-0 w-full flex-1">
            <div
                className="flex-1 flex flex-col min-h-0 transition-all duration-300 ease-in-out"
                ref={routeListRef}
            >
                <div className="shrink-0 pb-2 border-b border-line">
                    <ButtonAction label="new route" onClick={handleNewRoute} fullWidth />
                </div>
                <LoadFailed kind="routes" />
                <ListCount count={routes.length} noun="route" />
                <ScrollArea>
                    {displayOrder.length === 0 ? !loadFailed && (
                        <p className="text-ink-muted text-sm px-4 py-4 text-center">no route created yet. click "new route" and select at least 2 stops to add one.</p>
                    ) : (
                        <ul className="space-y-0">
                            {/* Sorted by ID for display; each row keeps its position in the route list */}
                            {displayOrder.map(index => (
                                <ListRow
                                    key={index}
                                    id={routes[index].id.value}
                                    name={routes[index].name.value}
                                    isSelected={selectedRouteIndex === index}
                                    onSelect={() => handleOpenRoute(index)}
                                />
                            ))}
                        </ul>
                    )}
                </ScrollArea>
            </div>
        </div>
    )
}