import { useEffect, useRef } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useForm, FormProvider } from "react-hook-form";
import type { RootState } from "../../store";
import { closeRouteDetail } from "../../store/slices/appSlice";
import { RouteActions } from "../../store/actions";
import { routesApi, ApiError } from "../../services/api";
import { ID_LOCKED_HINT, idInUse } from "../../services/uniqueIds";
import { routeTypeOptions } from "../../data";
import RouteOptional from "../molecules/RouteOptional";
import RouteStopsSection from "../molecules/RouteStopsSection";
import CancelSaveButton from "../molecules/CancelSaveButton";
import FormInput from "../molecules/FormInput";
import FormSelectInput from "../molecules/FormSelectInput";
import FormColorPicker from "../molecules/FormColorPicker";
import { DETAIL_PANEL_FILL, PANEL_FRAME } from "../atoms/glass";
import DeleteDialog from "./DeleteDialog";
import { useDeleteFlow } from "../../hooks/useDeleteFlow";
import { useGuardedPanel } from "../../hooks/unsavedChanges";
import { routeDeleteImpact } from "../../services/deleteImpact";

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

    const trips = useSelector((state: RootState) => state.tripState.data);

    // Find the route currently being edited
    const editingRoute = routes.find(r => r.edit);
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

    // Reset the form each time the panel opens for a route (new or existing), and only then
    const formKey = isOpen && selectedRoute ? `${selectedRoute.mode}:${selectedRoute.routeIndex ?? ''}:${editingRoute?.id.value ?? ''}` : null;
    const lastFormKey = useRef<string | null>(null);
    useEffect(() => {
        if (formKey === lastFormKey.current) return;
        lastFormKey.current = formKey;
        if (!formKey || !editingRoute) return;
        isInitialMount.current = true;
        reset({
            route_id: editingRoute.id.value,
            route_short_name: editingRoute.name.value,
            route_type: editingRoute.routeType,
            route_color: editingRoute.color || '#00a8e8',
        });
        // Allow color sync after the form has loaded
        setTimeout(() => {
            isInitialMount.current = false;
        }, 100);
    }, [formKey, editingRoute, reset]);

    // Unsaved changes: the form, or the stops added/removed/reordered on the map or in the list
    const originalStopIds = selectedRoute?.stopIds ?? [];
    const stopsChanged = JSON.stringify(editingRoute?.stopIds ?? []) !== JSON.stringify(originalStopIds);
    const isDirty = methods.formState.isDirty || stopsChanged;

    /** Close and drop the changes: remove an unsaved new route, restore an edited one as it was opened */
    const discard = () => {
        if (selectedRoute?.routeIndex !== undefined) {
            if (selectedRoute.mode === 'new') {
                dispatch(RouteActions.removeRoute(selectedRoute.routeIndex));
            } else {
                const r = selectedRoute;
                dispatch(RouteActions.updateRoute({
                    index: r.routeIndex!,
                    route: {
                        id: r.id, name: r.name, routeType: r.routeType, color: r.color,
                        stopIds: r.stopIds, path: r.path, variants: r.variants, edit: false, isNew: false,
                    },
                }));
            }
        }
        dispatch(RouteActions.cancelEditingRoute());
        dispatch(closeRouteDetail());
    };

    const routeId = selectedRoute?.mode === 'edit' ? selectedRoute.id.value : '';
    const requestClose = useGuardedPanel({ isOpen: !!isOpen, isDirty, label: routeId ? `route ${routeId}` : 'the new route', discard });

    const deletion = useDeleteFlow({
        impact: () => routeDeleteImpact(routeId, trips),
        remove: () => routesApi.delete(routeId),
        onDeleted: () => {
            const index = routes.findIndex(r => r.id.value === routeId);
            if (index >= 0) dispatch(RouteActions.removeRoute(index));
            dispatch(RouteActions.cancelEditingRoute());
            dispatch(closeRouteDetail());
        },
    });
    const routeLabel = `route ${routeId}${selectedRoute?.name.value ? ` (${selectedRoute.name.value})` : ''}`;

    const onSubmit = async (data: RouteFormData) => {
        if (!editingRoute) return;

        try {
            // Saving a new route (or a route under a new ID) with an ID that is already
            // used replaces that other route: ask first
            const originalId = selectedRoute?.mode === 'edit' ? selectedRoute.id.value : null;
            if (data.route_id !== originalId) {
                const otherIds = routes.filter(r => !r.edit).map(r => r.id.value);
                if (await idInUse(data.route_id, otherIds, routesApi.getById)
                    && !window.confirm(`A route with ID "${data.route_id}" already exists in this project. Saving will replace it. Continue?`)) {
                    return;
                }
            }

            // The route's stops, by stop_id (route_stop_ids)
            const stopIds = editingRoute.stopIds.filter(id => !!id);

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
            aria-labelledby="route-panel-title"
            className={`fixed right-3 top-3 bottom-3 z-50 w-[338px] transition-transform duration-200 ${PANEL_FRAME} ${DETAIL_PANEL_FILL} ${isOpen ? 'translate-x-0' : 'invisible translate-x-[calc(100%+0.75rem)]'}`}
        >
            <div className="flex flex-col h-full">
                <div className="flex justify-between items-center p-4">
                    <h3 id="route-panel-title" className="text-xl font-semibold">
                        {selectedRoute?.mode === 'new'
                            ? (watchedName || `new route`)
                            : `${watchedName} (edit)`
                        }
                    </h3>
                    <button
                        onClick={requestClose}
                        aria-label="Close route panel"
                        className="rounded text-ink-muted hover:text-ink text-md absolute right-4 top-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700"
                        type="button"
                    >
                       <svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" width="20" height="20" fill="currentColor" viewBox="0 0 256 256"><path d="M205.66,194.34a8,8,0,0,1-11.32,11.32L128,139.31,61.66,205.66a8,8,0,0,1-11.32-11.32L116.69,128,50.34,61.66A8,8,0,0,1,61.66,50.34L128,116.69l66.34-66.35a8,8,0,0,1,11.32,11.32L139.31,128Z"></path></svg>
                    </button>
                </div>

                <FormProvider {...methods}>
                    <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col flex-1 overflow-hidden">
                        <div className="flex-1 overflow-y-auto p-4 space-y-4">
                            {editingRoute ? (
                                <>
                                    <div className="grid grid-cols-2 gap-3">
                                        <FormInput name="route_id" label="route id" placeholder="route id" rules={{ required: true }}
                                            readOnly={selectedRoute?.mode === 'edit'} hint={selectedRoute?.mode === 'edit' ? ID_LOCKED_HINT : undefined} />
                                        <FormInput name="route_short_name" label="route name" placeholder="route name" rules={{ required: true }}/>
                                    </div>

                                    <div className="grid grid-cols-2 gap-3">
                                        <FormSelectInput name="route_type" label="route type" options={routeTypeOptions} placeholder="select type" />
                                        <FormColorPicker name="route_color" label="route color" />
                                    </div>

                                    <RouteOptional />

                                    <RouteStopsSection stopIds={editingRoute.stopIds} />
                                </>
                            ) : (
                                <div className="flex items-center justify-center h-full">
                                    <p className="text-ink-muted">no route selected</p>
                                </div>
                            )}
                        </div>

                        {editingRoute && (
                            <CancelSaveButton
                                onCancel={requestClose}
                                onSave={handleSubmit(onSubmit)}
                                disabled={false} // Use RHF's loading state
                                onDelete={selectedRoute?.mode === 'edit' ? deletion.open : undefined}
                                deleteLabel={`delete ${routeLabel}`}
                            />
                        )}
                    </form>
                </FormProvider>
            </div>
            <DeleteDialog itemLabel={routeLabel} state={deletion.state} onConfirm={deletion.confirm} onCancel={deletion.cancel} />
        </aside>
    );
}