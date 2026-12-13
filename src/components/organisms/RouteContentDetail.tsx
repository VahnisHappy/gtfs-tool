import { useEffect, useRef } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useForm, FormProvider } from "react-hook-form";
import type { RootState } from "../../store";
import { closeRouteDetail } from "../../store/slices/appSlice";
import { RouteActions } from "../../store/actions";
import { routesApi, ApiError } from "../../services/api";
import { routeIdInUse } from "../../services/uniqueIds";
import { routeTypeOptions } from "../../data";
import RouteOptional from "../molecules/RouteOptional";
import RouteStopsSection from "../molecules/RouteStopsSection";
import CancelSaveButton from "../molecules/CancelSaveButton";
import FormInput from "../molecules/FormInput";
import FormSelectInput from "../molecules/FormSelectInput";
import FormColorPicker from "../molecules/FormColorPicker";

interface RouteFormData {
    route_id: string;
    route_short_name: string;
    route_type: number;
    route_color: string;
    route_desc?: string;
    route_long_name?: string;
    route_url?: string;
    route_text_color?: string;
    route_sort_order?: number;
    continuous_pickup?: string;
    continuous_drop_off?: string;
    network_id?: string;
    cemv_support?: string;
    agent_id?: string;
}

export default function RouteContentDetail() {
    const dispatch = useDispatch();
    const isOpen = useSelector((state: RootState) => state.appState.isRouteDetailOpen);
    const selectedRoute = useSelector((state: RootState) => state.appState.selectedRoute);
    const routes = useSelector((state: RootState) => state.routeState.data);
    const stops = useSelector((state: RootState) => state.stopState.data);

    // Find the route currently being edited
    const editingRoute = routes.find(r => r.edit);
    const editingRouteRef = useRef(editingRoute);
    const isInitialMount = useRef(true);

    const methods = useForm<RouteFormData>({
        defaultValues: {
            route_id: '',
            route_short_name: '',
            route_type: 3, // Default to Bus
            route_color: '',
        }
    });

    const { handleSubmit, reset, watch } = methods;
    const watchedName = watch("route_short_name"); // Watch name for the header title
    const watchedColor = watch("route_color"); // Watch color for real-time map update

    // Sync color changes to Redux for real-time map update
    // Only sync user-initiated color changes, not initial form load
    useEffect(() => {
        if (isInitialMount.current) {
            return;
        }
        if (editingRoute && watchedColor && watchedColor !== editingRoute.color) {
            dispatch(RouteActions.setRouteColor(watchedColor));
        }
    }, [watchedColor, dispatch]);

    useEffect(() => {
        if (editingRoute) {
            // Track if this is a new route being edited
            const isNewRoute = editingRouteRef.current?.id.value !== editingRoute.id.value;
            editingRouteRef.current = editingRoute;

            if (isNewRoute || isInitialMount.current) {
                reset({
                    route_id: editingRoute.id.value,
                    route_short_name: editingRoute.name.value,
                    route_type: editingRoute.routeType,
                    route_color: editingRoute.color,
                });
                // Allow color sync after initial mount
                setTimeout(() => {
                    isInitialMount.current = false;
                }, 100);
            }
        } else if (selectedRoute?.mode === 'new') {
            reset({
                route_id: '',
                route_short_name: '',
                route_type: 3,
                route_color: '#00a8e8'
            });
            setTimeout(() => {
                isInitialMount.current = false;
            }, 100);
        }
    }, [editingRoute?.id.value, selectedRoute, reset]);

    const handleClose = () => {
        if (selectedRoute?.mode === 'new' && selectedRoute.routeIndex !== undefined) {
            dispatch(RouteActions.removeRoute(selectedRoute.routeIndex));
        }
        dispatch(closeRouteDetail());
    };


    const onSubmit = async (data: RouteFormData) => {
        if (!editingRoute) return;

        try {
            // Saving a new route (or a route under a new ID) with an ID that is already
            // used replaces that other route: ask first
            const originalId = selectedRoute?.mode === 'edit' ? selectedRoute.id.value : null;
            if (data.route_id !== originalId) {
                const otherIds = routes.filter(r => !r.edit).map(r => r.id.value);
                if (await routeIdInUse(data.route_id, otherIds, routesApi.getById)
                    && !window.confirm(`A route with ID "${data.route_id}" already exists in this project. Saving will replace it. Continue?`)) {
                    return;
                }
            }

            // Convert stopIndexes to stop IDs for saving to database
            const stopIds = editingRoute.stopIndexes
                .map(idx => stops[idx]?.id.value)
                .filter((id): id is string => !!id);

            // Ensure route_type is a number (select returns string)
            // Include route_path and route_stop_ids from editingRoute
            // Remove "#" from color for backend storage
            const apiData = {
                ...data,
                route_type: Number(data.route_type),
                route_color: data.route_color.replace('#', ''),
                route_path: editingRoute.path,
                route_stop_ids: stopIds,
            };

            if (selectedRoute?.mode === 'new') {
                await routesApi.create(apiData);

                const savedRoute = {
                    id: { value: data.route_id, error: false },
                    name: { value: data.route_short_name, error: false },
                    routeType: Number(data.route_type),
                    color: data.route_color,
                    stopIndexes: editingRoute.stopIndexes,
                    stopIds: stopIds,
                    path: editingRoute.path,
                    edit: false,
                    isNew: false
                };
                // A replaced route keeps its place in the list; the new route's placeholder
                // (appended last, so no other route moves) is dropped
                const replacedIndex = routes.findIndex((r, i) => i !== selectedRoute.routeIndex && r.id.value === data.route_id);
                if (replacedIndex >= 0) {
                    dispatch(RouteActions.updateRoute({ index: replacedIndex, route: savedRoute }));
                    dispatch(RouteActions.removeRoute(selectedRoute.routeIndex!));
                } else {
                    dispatch(RouteActions.updateRoute({ index: selectedRoute.routeIndex!, route: savedRoute }));
                }
            } else {
                await routesApi.update(data.route_id, apiData);

                if (selectedRoute?.routeIndex !== undefined) {
                    dispatch(RouteActions.updateRoute({
                        index: selectedRoute.routeIndex,
                        route: {
                            id: { value: data.route_id, error: false },
                            name: { value: data.route_short_name, error: false },
                            routeType: Number(data.route_type),
                            color: data.route_color,
                            stopIndexes: editingRoute.stopIndexes,
                            stopIds: stopIds,
                            path: editingRoute.path,
                            edit: false,
                            isNew: false
                        }
                    }));
                }
            }

            dispatch(closeRouteDetail());
        } catch (err) {
            console.error("Failed to save route:", err);
            if (err instanceof ApiError) {
                alert(`API Error: ${err.message}`);
            } else {
                alert("An unexpected error occurred.");
            }
        }
    };

    return (
        <aside
            className={`fixed right-0 top-0 h-screen w-[350px] shadow-xl z-50 bg-[#F5F7F9] ${isOpen ? 'translate-x-0' : 'translate-x-full'
                }`}
        >
            <div className="flex flex-col h-full">
                <div className="flex justify-between items-center p-4">
                    <h3 className="text-xl font-semibold">
                        {selectedRoute?.mode === 'new'
                            ? (watchedName || `new route`)
                            : `${watchedName} (edit)`
                        }
                    </h3>
                    <button
                        onClick={handleClose}
                        className="text-gray-400 hover:text-gray-600 text-md absolute right-4 top-4"
                        type="button"
                    >
                       <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" fill="#000000" viewBox="0 0 256 256"><path d="M205.66,194.34a8,8,0,0,1-11.32,11.32L128,139.31,61.66,205.66a8,8,0,0,1-11.32-11.32L116.69,128,50.34,61.66A8,8,0,0,1,61.66,50.34L128,116.69l66.34-66.35a8,8,0,0,1,11.32,11.32L139.31,128Z"></path></svg>
                    </button>
                </div>

                <FormProvider {...methods}>
                    <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col flex-1 overflow-hidden">
                        <div className="flex-1 overflow-y-auto p-4 space-y-4">
                            {editingRoute ? (
                                <>
                                    <div className="grid grid-cols-2 gap-3">
                                        <FormInput name="route_id" label="route id" placeholder="route id"rules={{ required: true }} />
                                        <FormInput name="route_short_name" label="route name" placeholder="route name" rules={{ required: true }}/>
                                    </div>

                                    <div className="grid grid-cols-2 gap-3">
                                        <FormSelectInput name="route_type" label="route type" options={routeTypeOptions} placeholder="select type" />
                                        <FormColorPicker name="route_color" label="route color" />
                                    </div>

                                    <RouteOptional />

                                    <RouteStopsSection stopIndexes={editingRoute.stopIndexes} />
                                </>
                            ) : (
                                <div className="flex items-center justify-center h-full">
                                    <p className="text-gray-500">no route selected</p>
                                </div>
                            )}
                        </div>

                        {editingRoute && (
                            <CancelSaveButton
                                onCancel={handleClose}
                                onSave={handleSubmit(onSubmit)}
                                disabled={false} // Use RHF's loading state
                            />
                        )}
                    </form>
                </FormProvider>
            </div>
        </aside>
    );
}