import { useDispatch, useSelector } from "react-redux"
import type { RootState } from "../../store"
import { openRouteDetail } from "../../store/slices/appSlice"
import { RouteActions, AppActions, MapActions } from "../../store/actions"
import ButtonAction from "../atoms/ButtonAction"
import RouteContentDetail from "../organisms/RouteContentDetail"
import { useMemo, useRef } from "react"
import RouteCard from "../molecules/RouteCard"
import ScrollArea from "../molecules/ScrollArea"
import { indexesSortedById } from "../../services/naturalSort"
import { routeBounds } from "../../services/mapFocus"
import { useUnsavedChanges } from "../../hooks/unsavedChanges"

export default function RouteContent() {
    const routes = useSelector((state: RootState) => state.routeState.data)
    const dispatch = useDispatch()
    const stops = useSelector((state: RootState) => state.stopState.data)
    const isRouteDetailOpen = useSelector((state: RootState) => state.appState.isRouteDetailOpen)
    const selectedRoute = useSelector((state: RootState) => state.appState.selectedRoute);
    // The selected route is the one whose panel is open
    const selectedRouteIndex = isRouteDetailOpen ? selectedRoute?.routeIndex ?? null : null;
    const routeListRef = useRef<HTMLDivElement>(null);
    const displayOrder = useMemo(() => indexesSortedById(routes, r => r.id.value), [routes]);

    const { guard } = useUnsavedChanges()

    const handleNewRoute = () => guard(() => {
        // Generate random color for new route
        const colors = ['#bf0603'];
        const initialColor = colors[Math.floor(Math.random() * colors.length)];

        dispatch(RouteActions.createRoute(initialColor));
        // New route is added at the end, so its index is current routes.length
        dispatch(
            openRouteDetail({
                mode: 'new',
                routeIndex: routes.length
            })
        );
    })

    // One click: select the route, fit it on the map and open its panel (stops can be added on the map)
    const handleOpenRoute = (index: number) => {
        if (isRouteDetailOpen && selectedRoute?.mode === 'edit' && selectedRoute.routeIndex === index) return;
        guard(() => {
            const route = routes[index];
            dispatch(RouteActions.startEditingRoute(index));
            dispatch(AppActions.setMode('draw')); // Set mode to draw so stops can be added
            dispatch(openRouteDetail({ mode: 'edit', ...route, routeIndex: index }));
            const bounds = routeBounds(route, stops);
            if (bounds) dispatch(MapActions.setBound(bounds));
        })
    }

    return (
        <div className="flex min-h-0 w-full flex-1">
            <div
                className="flex-1 flex flex-col min-h-0 transition-all duration-300 ease-in-out"
                ref={routeListRef}
            >
                <div className="flex shrink-0 items-center gap-2 justify-end pb-2 border-b border-glass-rule">
                        <ButtonAction label="new route" onClick={handleNewRoute} />
                </div>
                <div className="shrink-0 py-2">
                    <h3 className="font-semibold text-ink">route list ({routes.length})</h3>
                </div>
                <ScrollArea>
                    {routes.length === 0 ? (
                        <p className="text-ink-muted text-sm px-4 py-4 text-center">no route created yet. click "new route" and select at least 2 stops to add one.</p>
                    ) : (
                        <ul className="space-y-0">
                            {/* Sorted by ID for display; each card keeps its position in the route list */}
                            {displayOrder.map(index => (
                                <RouteCard
                                    key={index}
                                    route={routes[index]}
                                    index={index}
                                    isSelected={selectedRouteIndex === index}
                                    onSelect={() => handleOpenRoute(index)}
                                />
                            ))}
                        </ul>
                    )}
                </ScrollArea>
            </div>
            <RouteContentDetail />
        </div>
    )
}