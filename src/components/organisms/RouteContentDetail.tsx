import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ROUTE_FIELDS, fieldsPayload, savedFields, type RouteField } from "../../services/optionalFields";
import { useDispatch, useSelector } from "react-redux";
import { useForm, FormProvider } from "react-hook-form";
import type { RootState } from "../../store";
import { closeRouteDetail, offerTripsUpdate } from "../../store/slices/appSlice";
import { RouteActions } from "../../store/actions";
import { selectEditedRoute } from "../../store/slices/routeSlice";
import { detailTitle } from "../../services/panelTitle";
import { routesApi, errorReason, type CreateRoutePayload } from "../../services/api";
import Notice from "../molecules/Notice";
import { ID_FALLBACK_PREFIX, ID_LOCKED_HINT, ID_RULES, duplicateIdMessage, idInUse, suggestId } from "../../services/uniqueIds";
import { routeTypeOptions } from "../../data";
import RouteOptional from "../molecules/RouteOptional";
import RouteStopsSection from "../molecules/RouteStopsSection";
import RouteShapeWarning from "../molecules/RouteShapeWarning";
import { routeShapeStatus } from "../../services/routeShapeStatus";
import CancelSaveButton from "../molecules/CancelSaveButton";
import { routeMissing } from "../../services/saveRequirements";
import { MIN_ROUTE_STOPS } from "../../services/stripMap";
import FormInput from "../molecules/FormInput";
import FormSelectInput from "../molecules/FormSelectInput";
import FormColorPicker from "../molecules/FormColorPicker";
import RightPanel from './RightPanel';
import DeleteDialog from "./DeleteDialog";
import { useDeleteFlow } from "../../hooks/useDeleteFlow";
import { saveFromForm, useGuardedPanel } from "../../hooks/unsavedChanges";
import { routeDeleteImpact } from "../../services/deleteImpact";
import { routeFocus } from "../../services/stopHighlight";
import { routeBounds } from "../../services/mapFocus";
import { MapActions } from "../../store/actions";
import { gtfsApi } from "../../services/gtfsApi";
import { keepOldStopsNote, stopChangeImpact } from "../../services/routeStopChange";
import { NOTE_BOX } from "../../theme/styles";

interface RouteFormData {
    route_id: string;
    route_short_name: string;
    route_type: number;
    route_color: string;
    /** The optional routes.txt fields (RouteOptional), as text by their GTFS names */
    route_desc?: string;
    route_long_name?: string;
    route_url?: string;
    route_text_color?: string;
    route_sort_order?: string;
    continuous_pickup?: string;
    continuous_drop_off?: string;
    network_id?: string;
    cemv_support?: string;
}

export default function RouteContentDetail() {
    const dispatch = useDispatch();
    const isOpen = useSelector((state: RootState) => state.appState.isRouteDetailOpen);
    const selectedRoute = useSelector((state: RootState) => state.appState.selectedRoute);
    const routes = useSelector((state: RootState) => state.routeState.data);

    const trips = useSelector((state: RootState) => state.tripState.data);

    // The route being edited: a new route's draft, or the saved route opened
    const editingRoute = useSelector(selectEditedRoute);
    const isInitialMount = useRef(true);

    const methods = useForm<RouteFormData>({
        // Field errors show as soon as a value is invalid (typing or leaving the field), not only on save
        mode: 'all',
        defaultValues: {
            route_id: '',
            route_short_name: '',
            route_type: 3, // Default to Bus
            route_color: '',
        }
    });

    const { handleSubmit, reset, watch, setError } = methods;

    const isNew = selectedRoute?.mode === 'new';
    /** The other routes' ids (a new route isn't in the list, so that's all of them) */
    const otherRouteIds = routes.filter((r, i) => i !== selectedRoute?.routeIndex && r.id.value).map(r => r.id.value);
    /** A new route's suggested id (the project's pattern): only an example, shown as the placeholder */
    const suggestedId = isNew ? suggestId(otherRouteIds, ID_FALLBACK_PREFIX.route) : '';
    const typedId = (watch('route_id') ?? '').trim();
    /** A typed id another route has: shown under the field, and save is off */
    const idTaken = isNew && typedId !== '' && otherRouteIds.includes(typedId);
    /** A save that failed (server or network); field errors show under their fields */
    const [saveError, setSaveError] = useState<string | null>(null);
    useEffect(() => { setSaveError(null); }, [isOpen, selectedRoute?.routeIndex]);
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
            // Every optional field as saved or imported, so a save sends it back unchanged
            ...editingRoute.fields,
        });
        // Allow color sync after the form has loaded
        setTimeout(() => {
            isInitialMount.current = false;
        }, 100);
    }, [formKey, editingRoute, reset]);

    // An open saved route stays highlighted: on top at full strength, the other routes faded.
    // Its stops are not faded (in this panel the other stops are what gets added).
    const openRouteId = isOpen && selectedRoute?.mode === 'edit' ? editingRoute?.id.value || null : null;
    const openStopIds = editingRoute?.stopIds;
    useEffect(() => {
        routeFocus.setPanel('route', openRouteId ? { routeId: openRouteId, stopIds: new Set(openStopIds ?? []), fadeStops: false } : null);
    }, [openRouteId, openStopIds]);
    useEffect(() => () => routeFocus.setPanel('route', null), []);

    // Fit the map to the route (its shape, or its stops), clear of the side panels, once when it
    // opens; never while its stops are edited
    const stops = useSelector((state: RootState) => state.stopState.data);
    const fittedFor = useRef<string | null>(null);
    useEffect(() => {
        const key = openRouteId ? formKey : null;
        if (key === fittedFor.current) return;
        fittedFor.current = key;
        if (!key || !editingRoute) return;
        const bounds = routeBounds(editingRoute, stops);
        if (bounds) dispatch(MapActions.setBound(bounds));
    }, [openRouteId, formKey, editingRoute, stops, dispatch]);

    // Unsaved changes: the form, or the stops added/removed/reordered on the map or in the list
    const originalStopIds = selectedRoute?.stopIds ?? [];
    const stopsChanged = JSON.stringify(editingRoute?.stopIds ?? []) !== JSON.stringify(originalStopIds);
    const isDirty = methods.formState.isDirty || stopsChanged;

    /** A saved route's other stops: the trips that keep their old ones (said before saving, offered an update after) */
    const stopImpact = selectedRoute?.mode === 'edit' && stopsChanged
        ? stopChangeImpact(
            { stopIds: originalStopIds, variants: selectedRoute.variants },
            { stopIds: (editingRoute?.stopIds ?? []).filter(id => !!id), variants: selectedRoute.variants },
            trips.filter(t => t.routeId === selectedRoute.id.value),
        )
        : null;

    /** Close and drop the changes: a new route's draft goes (cancelEditingRoute), an edited one is restored as it was opened */
    const discard = () => {
        if (selectedRoute?.mode === 'edit' && selectedRoute.routeIndex !== undefined) {
            const r = selectedRoute;
            dispatch(RouteActions.updateRoute({
                index: r.routeIndex!,
                route: {
                    id: r.id, name: r.name, routeType: r.routeType, color: r.color,
                    stopIds: r.stopIds, path: r.path, variants: r.variants, edit: false, isNew: false,
                    ...(r.fields ? { fields: r.fields } : {}),
                },
            }));
        }
        dispatch(RouteActions.cancelEditingRoute());
        dispatch(closeRouteDetail());
    };

    const routeId = selectedRoute?.mode === 'edit' ? selectedRoute.id.value : '';
    const requestClose = useGuardedPanel({
        isOpen: !!isOpen, isDirty, kind: 'route', discard,
        name: isNew ? null : selectedRoute?.name?.value || routeId,
        // What the save button does (blocked while something is missing: every error shows)
        save: () => saveFromForm(handleSubmit, onSubmit, { blocked: missing.length > 0 || idTaken }),
    });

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
    // A new route has no name yet (only its index)
    const routeName = selectedRoute?.name?.value ?? '';
    const routeLabel = `route ${routeId}${routeName ? ` (${routeName})` : ''}`;

    // Segments of the changed stop sequence that couldn't be routed (straight lines until retried)
    const shapeStatus = useSyncExternalStore(routeShapeStatus.subscribe, routeShapeStatus.get);

    /** Required: a name, a type and at least two stops (save is off until then; the hint lists what's missing) */
    const stopCount = editingRoute?.stopIds.filter(id => !!id).length ?? 0;
    const missing = routeMissing({ id: typedId, name: watchedName, routeType: watch('route_type'), stopCount });
    /** After a save attempt, too few stops says so in red under the stop sequence */
    const stopsError = methods.formState.submitCount > 0 && stopCount < MIN_ROUTE_STOPS ? `add at least ${MIN_ROUTE_STOPS} stops` : undefined;

    const onSubmit = async (data: RouteFormData): Promise<boolean> => {
        if (!editingRoute || missing.length > 0) return false;
        setSaveError(null);
        // The id as typed (required: save is off while it's empty or taken)
        const routeId = isNew ? data.route_id.trim() : data.route_id;
        if (!routeId) return false;

        try {
            // A new route's id must be free, also on the server (a route that failed to load)
            if (isNew && await idInUse(routeId, otherRouteIds, routesApi.getById)) {
                setError('route_id', { type: 'taken', message: duplicateIdMessage('route', routeId) }, { shouldFocus: true });
                return false;
            }

            // The route's stops, by stop_id (route_stop_ids)
            const stopIds = editingRoute.stopIds.filter(id => !!id);

            // Ensure route_type is a number (select returns string)
            // Include route_path and route_stop_ids from editingRoute
            // Remove "#" from color for backend storage
            const apiData = {
                route_id: routeId,
                route_short_name: data.route_short_name,
                route_type: Number(data.route_type),
                route_color: data.route_color.replace('#', ''),
                // Editing, a field emptied on purpose is cleared (null); a new route leaves empty ones out
                ...fieldsPayload<CreateRoutePayload, RouteField>(data, ROUTE_FIELDS, selectedRoute?.mode === 'edit'),
                route_path: editingRoute.path,
                route_stop_ids: stopIds,
            };
            const fields = savedFields(data, ROUTE_FIELDS);

            if (selectedRoute?.mode === 'new') {
                await routesApi.create(apiData);

                const savedRoute = {
                    id: { value: routeId, error: false },
                    name: { value: data.route_short_name, error: false },
                    routeType: Number(data.route_type),
                    color: data.route_color,
                    stopIds: stopIds,
                    path: editingRoute.path,
                    fields,
                    edit: false,
                    isNew: false
                };
                // Saved: the new route joins the list, its draft is gone
                dispatch(RouteActions.saveDraftRoute(savedRoute));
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
                            variants: selectedRoute.variants,
                            fields,
                            edit: false,
                            isNew: false
                        }
                    }));
                }
                // The server marked the affected trips and emptied distances along an old line: reload them
                dispatch(gtfsApi.util.invalidateTags(['Trips']));
                if (stopImpact && stopImpact.affected.length > 0) {
                    dispatch(offerTripsUpdate({
                        routeId: data.route_id,
                        tripIds: stopImpact.updatable.map(t => t.id.value),
                        ownStops: stopImpact.affected.length - stopImpact.updatable.length - stopImpact.otherDirection.length,
                        otherDirection: stopImpact.otherDirection.length,
                    }));
                }
            }

            dispatch(closeRouteDetail());
            return true;
        } catch (err) {
            console.error("Failed to save route:", err);
            // The panel stays open with the user's values, so saving can be retried
            setSaveError(`Couldn't save the route: ${errorReason(err)}. Your changes are still here — try saving again.`);
            return false;
        }
    };

    return (
        <FormProvider {...methods}>
            <RightPanel
                isOpen={isOpen}
                titleId="route-panel-title"
                title={detailTitle('route', selectedRoute?.mode, watchedName)}
                onClose={requestClose}
                closeLabel="Close route panel"
                onSubmit={handleSubmit(onSubmit)}
                footer={<>
                        <Notice className="mx-4">{saveError}</Notice>
                        {editingRoute && (
                            <CancelSaveButton
                                onCancel={requestClose}
                                onSave={handleSubmit(onSubmit)}
                                disabled={missing.length > 0 || idTaken}
                                incomplete={missing}
                                // A blocked save is a save attempt: every field shows its error (nothing is saved)
                                onBlockedSave={handleSubmit(() => undefined)}
                                onDelete={selectedRoute?.mode === 'edit' ? deletion.open : undefined}
                                deleteLabel={`delete ${routeLabel}`}
                            />
                        )}
                </>}
                overlay={<DeleteDialog itemLabel={routeLabel} state={deletion.state} onConfirm={deletion.confirm} onCancel={deletion.cancel} />}
            >
                <div className={`p-4 space-y-4 ${editingRoute ? '' : 'h-full'}`}>
                            {editingRoute ? (
                                <>
                                    <div className="grid grid-cols-2 gap-3">
                                        {isNew ? (
                                            // Required; the suggested id is only its placeholder (an example)
                                            <FormInput name="route_id" label="route id" placeholder={suggestedId} errorWhileTyping
                                                rules={ID_RULES(otherRouteIds, 'route')} />
                                        ) : (
                                            <FormInput name="route_id" label="route id" placeholder="route id" readOnly hint={ID_LOCKED_HINT} />
                                        )}
                                        <FormInput name="route_short_name" label="route name" placeholder="route name" rules={{ required: true }}/>
                                    </div>

                                    <div className="grid grid-cols-2 gap-3">
                                        <FormSelectInput name="route_type" label="route type" options={routeTypeOptions} placeholder="select type" />
                                        <FormColorPicker name="route_color" label="route color" />
                                    </div>

                                    <RouteOptional />

                                    <RouteStopsSection stopIds={editingRoute.stopIds} color={watchedColor || editingRoute.color} error={stopsError} />
                                    {stopImpact && stopImpact.affected.length > 0 && (
                                        <p className={NOTE_BOX}>{keepOldStopsNote(stopImpact.affected.length)}</p>
                                    )}
                                    <RouteShapeWarning
                                        segments={shapeStatus.failed.map(f => ({ from: f.fromId, to: f.toId }))}
                                        routing={shapeStatus.routing}
                                        onRetry={routeShapeStatus.retry}
                                    />
                                </>
                            ) : (
                                <div className="flex items-center justify-center h-full">
                                    <p className="text-ink-muted">no route selected</p>
                                </div>
                            )}
                </div>
            </RightPanel>
        </FormProvider>
    );
}