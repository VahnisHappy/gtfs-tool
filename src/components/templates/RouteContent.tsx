import { useDispatch, useSelector } from "react-redux"
import type { RootState } from "../../store"
import { openRouteDetail } from "../../store/slices/appSlice"
import { RouteActions, AppActions } from "../../store/actions"
import ButtonAction from "../atoms/ButtonAction"
import RouteContentDetail from "../organisms/RouteContentDetail"
import { useMemo, useRef, useState } from "react"
import EditDeleteButton from "../molecules/EditDeleteButton"
import RouteCard from "../molecules/RouteCard"
import ScrollArea from "../molecules/ScrollArea"
import { ApiError, deleteConflict, routesApi } from "../../services/api"
import { indexesSortedById } from "../../services/naturalSort"

export default function RouteContent() {
    const routes = useSelector((state: RootState) => state.routeState.data)
    const dispatch = useDispatch()
    // const isRouteDetailOpen = useSelector((state: RootState) => state.appState.isRouteDetailOpen)
    const [selectedRouteIndex, setSelectedRouteIndex] = useState<number | null>(null);
    const selectedRoute = useSelector((state: RootState) => state.appState.selectedRoute);
    const routeListRef = useRef<HTMLDivElement>(null);
    const displayOrder = useMemo(() => indexesSortedById(routes, r => r.id.value), [routes]);

    const handleNewRoute = () => {
        setSelectedRouteIndex(null)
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
    }

    const handEditRoute = () => {
        if (selectedRouteIndex === null) return;
        const route = routes[selectedRouteIndex];
        dispatch(RouteActions.startEditingRoute(selectedRouteIndex));
        dispatch(AppActions.setMode('draw')); // Set mode to draw so stops can be added
        dispatch(openRouteDetail({
            mode: 'edit',
            ...route,
            routeIndex: selectedRouteIndex

        }))
    }

    const handleDelteRoute = async () => {
        if (selectedRouteIndex === null) return;
        
        const route = routes[selectedRouteIndex];

        if (window.confirm(`Are you sure you want to delete "route: ${route.name.value}"?`)) {
            try{
                await routesApi.delete(route.id.value)
                console.log('Route deleted from backend succesfully')

                dispatch(RouteActions.removeRoute(selectedRouteIndex));
                setSelectedRouteIndex(null);
            } catch (err) {
                console.error('Failed to delete route:', err);
                
                const conflict = deleteConflict(err)
                if (conflict) {
                    alert(`Route ${route.id.value} is used by trips: ${conflict.tripIds.join(', ')}. Remove it from these trips first.`)
                } else if (err instanceof ApiError) {
                    alert(`Failed to delete route: ${err.message}`)
                } else alert
                    ('An unexpected error occurred. Please try again.')
            }
        }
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
                <div className="shrink-0 py-2 flex justify-between">
                    <h3 className="font-semibold">route list ({routes.length})</h3>
                     <EditDeleteButton onEdit={handEditRoute} onDelete={handleDelteRoute} disabled={selectedRouteIndex === null} isEditing={selectedRoute?.mode === 'edit'} />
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
                                    onSelect={() => {
                                        setSelectedRouteIndex(prevIndex => prevIndex === index ? null : index);
                                    }}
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