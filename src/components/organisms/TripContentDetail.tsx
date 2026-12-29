import { useDispatch, useSelector } from "react-redux";
import type { RootState } from "../../store";
import { closeTripDetail } from "../../store/slices/appSlice";
import tripSlice from "../../store/slices/tripSlice";
import { useEffect, useMemo, useRef, useState } from "react";
import FormSelectInput from "../molecules/FormSelectInput";
import CancelSaveButton from "../molecules/CancelSaveButton";
import { tripMissing } from "../../services/saveRequirements";
import TripStopSequence from "../molecules/TripStopSequence";
import TripOptional from "../molecules/TripOptional";
import { useForm, FormProvider } from "react-hook-form";
import type { Trip, StopTime, Time } from "../../types";
import { useAddTripMutation, useDeleteTripMutation, useKeepTripStopsMutation, useUpdateTripMutation } from "../../services/gtfsApi";
import { refitTripStops, routeStopsFor, runsOtherDirection } from "../../services/routeStopChange";
import { TRIP_FIELDS, fieldsPayload, savedFields, type TripField } from "../../services/optionalFields";
import { LINK_BUTTON, NOTE_BOX } from "../../theme/styles";
import FormInput from "../molecules/FormInput";
import { routeStopSequence, tripStopSequence, tripStopTimesPayload } from "../../services/tripStopTimes";
import type { TripStopSequenceItem } from "../../services/tripStopTimes";
import { ID_FALLBACK_PREFIX, ID_LOCKED_HINT, ID_RULES, suggestId } from "../../services/uniqueIds";
import Notice from "../molecules/Notice";
import RightPanel from './RightPanel';
import DeleteDialog from "./DeleteDialog";
import { useDeleteFlow } from "../../hooks/useDeleteFlow";
import { saveFromForm, useGuardedPanel } from "../../hooks/unsavedChanges";
import { detailTitle } from "../../services/panelTitle";
import { weekdaysLabel } from "../../services/dates";
import { routeBounds } from "../../services/mapFocus";
import { routeFocus } from "../../services/stopHighlight";
import { MapActions } from "../../store/actions";

interface TripFormData {
    /** route_id of the trip's route ('' = none chosen) */
    routeId: string;
    /** service_id of the trip's calendar ('' = none chosen) */
    serviceId: string;
    tripId: string;
    /** GTFS trip_short_name (optional) */
    tripName: string;
    stopSequence: TripStopSequenceItem[];
    /** GTFS direction_id as text ('' = not set) */
    direction: string;
    /** The optional trips.txt fields (TripOptional), as text by their GTFS names */
    trip_headsign: string;
    block_id: string;
    wheelchair_accessible: string;
    bikes_allowed: string;
    cars_allowed: string;
}

/** The optional trips.txt fields as the trips API takes them */
type TripFieldsPayload = { trip_headsign: string, block_id: string, wheelchair_accessible: number, bikes_allowed: number, cars_allowed: number };

const EMPTY_TRIP_FORM: TripFormData = {
    routeId: '',
    serviceId: '',
    tripId: '',
    tripName: '',
    stopSequence: [],
    direction: '',
    trip_headsign: '',
    block_id: '',
    wheelchair_accessible: '',
    bikes_allowed: '',
    cars_allowed: '',
};

export default function TripContentDetail() {
    const isOpen = useSelector((state: RootState) => state.appState.isTripDetailOpen);
    const selectedTrip = useSelector((state: RootState) => state.appState.selectedTrip);
    const dispatch = useDispatch();
    const [addTrip] = useAddTripMutation();
    const [updateTrip] = useUpdateTripMutation();

    const routes = useSelector((state: RootState) => state.routeState.data);
    const calendars = useSelector((state: RootState) => state.calendarState.data);
    const stops = useSelector((state: RootState) => state.stopState?.data || []);
    const trips = useSelector((state: RootState) => state.tripState.data);
    
    const isEditMode = selectedTrip?.mode === 'edit';
    
    // Options by ID (items not saved yet have no ID and can't be referenced; the id is what is
    // saved): a route by its colour line and name, a service by its days
    const routeOptions = useMemo(() => routes.filter(r => r.id.value).map(r => ({
        value: r.id.value,
        label: r.name.value && r.name.value !== r.id.value ? `${r.name.value} (${r.id.value})` : r.id.value,
        color: r.color,
    })), [routes]);
    const serviceOptions = useMemo(() => calendars.filter(c => c.id.value)
        .map(c => ({ value: c.id.value, label: `${c.id.value} (${weekdaysLabel(c.days)})` })), [calendars]);

    // Field errors show as soon as a value is invalid (typing or leaving the field), not only on save
    const methods = useForm<TripFormData>({ mode: 'all', defaultValues: EMPTY_TRIP_FORM });

    const { handleSubmit, watch, setValue, reset } = methods;

    /** The other trips' ids */
    const otherTripIds = trips.filter((_, i) => i !== selectedTrip?.tripIndex).map(t => t.id.value).filter(Boolean);
    /** A new trip's suggested id (the project's pattern): only an example, shown as the placeholder */
    const suggestedId = isEditMode ? '' : suggestId(otherTripIds, ID_FALLBACK_PREFIX.trip);
    const typedId = (watch('tripId') ?? '').trim();
    /** A typed id another trip has: shown under the field, and save is off */
    const idTaken = !isEditMode && typedId !== '' && otherTripIds.includes(typedId);
    /** A save that failed (server or network, or no stop times); field errors show under their fields */
    const [saveError, setSaveError] = useState<string | null>(null);
    useEffect(() => { setSaveError(null); }, [isOpen, selectedTrip]);
    /** The note on a trip whose route's stops changed: offered, the route's stops in the form, kept, or why not */
    const [routeChange, setRouteChange] = useState<{ step: 'offer' | 'applied' | 'kept' } | { step: 'error', message: string }>({ step: 'offer' });
    useEffect(() => { setRouteChange({ step: 'offer' }); }, [isOpen, selectedTrip]);
    const [keepTripStops, { isLoading: keeping }] = useKeepTripStopsMutation();

    // Watch form values
    const routeId = watch('routeId');
    /** Required: route, calendar, and arrival and departure times at the first and last stop (the hint lists what's missing) */
    const missing = tripMissing({ id: typedId, routeId, serviceId: watch('serviceId'), stopSequence: watch('stopSequence') ?? [] });
    /** After a save attempt, missing first/last stop times say so in red under the stop sequence */
    const timesError = methods.formState.submitCount > 0 && missing.some(m => m.endsWith('stop times'))
        ? 'add times for the first and last stop' : undefined;

    // The stops come from the chosen route. A saved trip keeps its own stops and times until
    // another route is chosen (and gets them back with its own route)
    const sequenceRouteId = useRef('');
    useEffect(() => {
        const routeChanged = sequenceRouteId.current !== routeId;
        sequenceRouteId.current = routeId;
        if (isEditMode) {
            if (!routeChanged || !selectedTrip) return;
            if (routeId === (selectedTrip.routeId ?? '')) {
                setValue('stopSequence', tripStopSequence(selectedTrip, stops), { shouldDirty: true });
                return;
            }
        }
        const route = routeId ? routes.find(r => r.id.value === routeId) : undefined;
        setValue('stopSequence', route ? routeStopSequence(route, stops) : []);
    }, [routeId, routes, stops, setValue, isEditMode, selectedTrip]);

    // Load the selected trip into the form once each time its panel opens (as the form's
    // starting values, so an unchanged trip is not "dirty"); a new trip starts empty. Done on
    // opening rather than closing, so the form keeps its values while the panel slides out
    const formKey = isOpen && selectedTrip ? `${selectedTrip.mode}:${selectedTrip.tripIndex ?? ''}:${selectedTrip.id?.value ?? ''}` : null;
    const lastFormKey = useRef<string | null>(null);
    useEffect(() => {
        if (formKey === lastFormKey.current) return;
        lastFormKey.current = formKey;
        if (isOpen && isEditMode && selectedTrip) {
            // Every field as saved or imported, so a save sends it back unchanged
            reset({
                ...EMPTY_TRIP_FORM,
                ...selectedTrip.fields,
                tripId: selectedTrip.id?.value || '',
                tripName: selectedTrip.shortName ?? '',
                routeId: selectedTrip.routeId ?? '',
                serviceId: selectedTrip.serviceId ?? '',
                direction: selectedTrip.directionId != null ? String(selectedTrip.directionId) : '',
                stopSequence: tripStopSequence(selectedTrip, stops),
            });
        } else if (isOpen) {
            reset(EMPTY_TRIP_FORM);
        }
    }, [formKey, isOpen, isEditMode, selectedTrip, stops, reset]);

    // The map while the panel is open: this trip's route and stops at full strength, the rest
    // faded (routeFocus), from when a route is chosen; everything back when it closes
    const sequenceStopIds = (watch('stopSequence') ?? []).map(s => s.stopId).join('\n');
    useEffect(() => {
        routeFocus.setPanel('trip', isOpen && routeId ? { routeId, stopIds: new Set(sequenceStopIds ? sequenceStopIds.split('\n') : []), fadeStops: true } : null);
    }, [isOpen, routeId, sequenceStopIds]);
    useEffect(() => () => routeFocus.setPanel('trip', null), []);

    // Fit the map to the trip's route (its shape, or its stops without one), clear of both
    // side panels, when the panel opens and when another route is chosen; never on time edits
    const fittedFor = useRef<string | null>(null);
    useEffect(() => {
        const key = isOpen && routeId ? `${formKey}|${routeId}` : null;
        if (key === fittedFor.current) return;
        fittedFor.current = key;
        const route = key ? routes.find(r => r.id.value === routeId) : undefined;
        if (!route) return;
        const bounds = routeBounds(route, stops);
        if (bounds) dispatch(MapActions.setBound(bounds));
    }, [isOpen, formKey, routeId, routes, stops, dispatch]);

    /** Close and drop the changes (nothing is stored before saving) */
    const discard = () => {
        dispatch(closeTripDetail());
    };

    const tripId = isEditMode ? selectedTrip?.id?.value ?? '' : '';
    const requestClose = useGuardedPanel({
        isOpen: !!isOpen, isDirty: methods.formState.isDirty, kind: 'trip', discard,
        name: selectedTrip?.mode === 'new' ? null : selectedTrip?.shortName || tripId,
        // What attemptSave does (blocked while something is missing: every error shows)
        save: () => saveFromForm(handleSubmit, onSubmit, { blocked: saveBlocked }),
    });

    const [deleteTrip] = useDeleteTripMutation();
    const deletion = useDeleteFlow({
        // Nothing refers to a trip: its stop_times go with it
        impact: () => ({ blockingTrips: [], routesUpdated: [], routesDeleted: [] }),
        remove: () => deleteTrip(tripId).unwrap(),
        onDeleted: () => {
            const index = trips.findIndex(t => t.id.value === tripId);
            if (index >= 0) dispatch(tripSlice.actions.removeTrip(index));
            dispatch(closeTripDetail());
        },
    });
    const tripLabel = `trip ${tripId}`;

    // Parse time string (HH:MM:SS) to Time object
    const parseTimeString = (timeStr: string): Time | null => {
        if (!timeStr) return null;
        const parts = timeStr.split(':').map(Number);
        if (parts.length < 2) return null;
        return {
            hour: parts[0] || 0,
            minute: parts[1] || 0,
            second: parts[2] || 0
        };
    };

    const toStopTime = ({ stopId, stopTime }: TripStopSequenceItem): StopTime => {
        const { arrivalTime = '', departureTime = '', ...options } = stopTime ?? {};
        return { ...options, stopId, arrivalTime: { value: parseTimeString(arrivalTime) }, departureTime: { value: parseTimeString(departureTime) } };
    };

    const onSubmit = async (data: TripFormData): Promise<boolean> => {
        setSaveError(null);
        // The id as typed (required: save is off while it's empty or taken)
        const tripIdToSave = isEditMode ? data.tripId : data.tripId.trim();
        if (!tripIdToSave) return false;
        const shortName = data.tripName?.trim() || undefined;
        const directionId = data.direction ? parseInt(data.direction) : undefined;
        // Editing, a field emptied on purpose is cleared (null); a new trip leaves empty ones out
        const cleared = isEditMode ? null : undefined;
        try {
            // Convert to API format
            const apiData = {
                trip_id: tripIdToSave,
                route_id: data.routeId,
                service_id: data.serviceId,
                trip_short_name: shortName ?? cleared,
                direction_id: directionId ?? cleared,
                ...fieldsPayload<TripFieldsPayload, TripField>(data, TRIP_FIELDS, isEditMode),
                stop_times: tripStopTimesPayload(data.stopSequence)
            };
            const fields = savedFields(data, TRIP_FIELDS);

            // Validate that we have stop times
            if (apiData.stop_times.length === 0) {
                setSaveError('At least one stop needs a time before the trip can be saved.');
                return false;
            }

            console.log('Sending trip data to API:', apiData);

            // Save to database via API (create or update based on mode)
            let result;
            if (isEditMode && selectedTrip?.id?.value) {
                result = await updateTrip({ id: selectedTrip.id.value, ...apiData }).unwrap();
                console.log('Trip updated successfully:', result);
                
                // Update in Redux store
                const tripIndex = selectedTrip.tripIndex;
                if (tripIndex !== undefined) {
                    const stopTimesData: StopTime[] = data.stopSequence.map(toStopTime);
                    // Still marked unless it now has its route's current stops (as the server decides)
                    const savedRoute = routes.find(r => r.id.value === data.routeId);
                    const routeStops = savedRoute ? routeStopsFor(savedRoute, directionId) : [];
                    const onRoute = routeStops.join('\n') === stopTimesData.map(st => st.stopId).join('\n');
                    const tripData: Trip = {
                        id: { value: tripIdToSave },
                        routeId: data.routeId || null,
                        serviceId: data.serviceId || null,
                        stopTimes: stopTimesData,
                        ...(shortName ? { shortName } : {}),
                        ...(directionId !== undefined ? { directionId } : {}),
                        ...(selectedTrip.routeStopsChanged && !onRoute ? { routeStopsChanged: true } : {}),
                        fields,
                    };
                    dispatch(tripSlice.actions.updateTrip({ index: tripIndex, trip: tripData }));
                }
            } else {
                result = await addTrip(apiData).unwrap();
                console.log('Trip saved successfully:', result);
                
                // Convert API response to local format for Redux
                const stopTimesData: StopTime[] = data.stopSequence.map(toStopTime);

                const tripData: Trip = {
                    id: { value: tripIdToSave },
                    routeId: data.routeId || null,
                    serviceId: data.serviceId || null,
                    stopTimes: stopTimesData,
                    ...(shortName ? { shortName } : {}),
                    ...(directionId !== undefined ? { directionId } : {}),
                    fields,
                };
                
                // Add to Redux store
                dispatch(tripSlice.actions.addTrip(tripData));
            }
            
            dispatch(closeTripDetail());
            return true;
        } catch (error: any) {
            console.error('Failed to save trip:', error);
            
            // The panel stays open with the user's values, so saving can be retried
            const reason = error?.data?.message || error?.message || 'unknown error';
            if (error?.status === 400 && typeof reason === 'string') {
                // The server refused the trip itself (e.g. a stop deleted in another tab): it says
                // what to change, and saving again as it is won't help
                setSaveError(`Couldn't save the trip. ${/[.!?]$/.test(reason) ? reason : `${reason}.`} Your changes are still here.`);
            } else {
                setSaveError(`Couldn't save the trip: ${reason}. Your changes are still here — try saving again.`);
            }
            return false;
        }
    };

    // Its route's stops changed in the app (routeStopChange): its own route chosen, the note offers
    // the route's current stops (in the form only: nothing is saved until save) or keeping these
    const tripRoute = isEditMode && selectedTrip?.routeStopsChanged && routeId === selectedTrip.routeId
        ? routes.find(r => r.id.value === routeId)
        : undefined;
    const applyRouteStops = () => {
        if (!tripRoute || !selectedTrip) return;
        try {
            const sequence = refitTripStops(methods.getValues('stopSequence') ?? [], tripRoute, routeStopsFor(tripRoute, selectedTrip.directionId), stops);
            setValue('stopSequence', sequence, { shouldDirty: true });
            setRouteChange({ step: 'applied' });
        } catch (err) {
            setRouteChange({ step: 'error', message: `Couldn't use the route's stops: ${err instanceof Error ? err.message : 'unknown error'}.` });
        }
    };
    const keepStops = async () => {
        try {
            await keepTripStops(tripId).unwrap();
            setRouteChange({ step: 'kept' });
        } catch (err) {
            setRouteChange({ step: 'error', message: `Couldn't keep these stops: ${(err as { data?: { message?: string } })?.data?.message ?? 'the server could not be reached'}. Try again.` });
        }
    };
    const routeChangeNote = tripRoute && routeChange.step !== 'kept' && (
        <div role="status" className={NOTE_BOX}>
            {routeChange.step === 'applied' ? (
                <p>These are the route's stops now. The first and last times and the times of stops that stay are kept; the new stops have times from their distance along the route. Check them, then save.</p>
            ) : (
                <>
                    <p>The route's stops changed.</p>
                    {runsOtherDirection(tripRoute, selectedTrip?.directionId) && (
                        <p className="mt-1">This trip runs in the other direction. The route's stops would follow the route's order, not this trip's.</p>
                    )}
                    {routeChange.step === 'error' && <p className="mt-1">{routeChange.message}</p>}
                    <div className="mt-2 flex flex-wrap gap-4">
                        <button type="button" className={LINK_BUTTON} onClick={applyRouteStops}>use the route's stops</button>
                        <button type="button" className={LINK_BUTTON} onClick={keepStops} disabled={keeping}>keep these stops</button>
                    </div>
                </>
            )}
        </div>
    );

    const saveBlocked = missing.length > 0 || idTaken;
    /** Every way to save: blocked, it only shows every field's error */
    const attemptSave = handleSubmit(saveBlocked ? () => undefined : onSubmit);

    return (
        <FormProvider {...methods}>
            <RightPanel
                isOpen={isOpen}
                titleId="trip-panel-title"
                title={detailTitle('trip', selectedTrip?.mode, watch('tripName') || watch('tripId'))}
                onClose={requestClose}
                closeLabel="Close trip panel"
                onSubmit={attemptSave}
                footer={<>
                    <Notice className="mx-4">{saveError}</Notice>
                    <CancelSaveButton
                        onCancel={requestClose}
                        onSave={attemptSave}
                        disabled={saveBlocked}
                        incomplete={missing}
                        // A blocked save is a save attempt: every field shows its error (nothing is saved)
                        onBlockedSave={attemptSave}
                        onDelete={isEditMode ? deletion.open : undefined}
                        deleteLabel={`delete ${tripLabel}`}
                    />
                </>}
                overlay={<DeleteDialog itemLabel={tripLabel} state={deletion.state} onConfirm={deletion.confirm} onCancel={deletion.cancel} />}
            >
                <div className="p-4 space-y-4">
                    {/* One row each: the chosen route's name and the service's days need the width */}
                    <div className="space-y-3">
                        <FormSelectInput
                            name="routeId"
                            label="route id"
                            options={routeOptions}
                            placeholder="select route"
                            rules={{ required: true }}
                        />
                        <FormSelectInput
                            name="serviceId"
                            label="service id"
                            options={serviceOptions}
                            placeholder="select service"
                            rules={{ required: 'select a service' }}
                        />
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                        {isEditMode ? (
                            <FormInput name="tripId" label="trip id" placeholder="trip id" readOnly hint={ID_LOCKED_HINT} />
                        ) : (
                            // Required; the suggested id is only its placeholder (an example)
                            <FormInput name="tripId" label="trip id" placeholder={suggestedId} errorWhileTyping
                                rules={ID_RULES(otherTripIds, 'trip')} />
                        )}
                        {/* GTFS trip_short_name: optional */}
                        <FormInput name="tripName" label="trip name" placeholder="trip name" />
                    </div>

        
                    <TripOptional />

                    {routeChangeNote}

                    {/* Another trip or route starts over: rows collapsed, no errors shown */}
                    <TripStopSequence key={`${formKey}:${routeId}`} routeId={routeId} error={timesError} />
                </div>
            </RightPanel>
        </FormProvider>
    );
}
