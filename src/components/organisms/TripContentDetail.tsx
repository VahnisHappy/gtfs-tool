import { useDispatch, useSelector } from "react-redux";
import type { RootState } from "../../store";
import { closeTripDetail } from "../../store/slices/appSlice";
import tripSlice from "../../store/slices/tripSlice";
import { useEffect, useRef, useState } from "react";
import FormSelectInput from "../molecules/FormSelectInput";
import CancelSaveButton from "../molecules/CancelSaveButton";
import { tripMissing } from "../../services/saveRequirements";
import TripStopSequence from "../molecules/TripStopSequence";
import TripOptional from "../molecules/TripOptional";
import { useForm, FormProvider } from "react-hook-form";
import type { Trip, StopTime, Time } from "../../types";
import { useAddTripMutation, useDeleteTripMutation, useUpdateTripMutation } from "../../services/gtfsApi";
import FormInput from "../molecules/FormInput";
import { routeStopSequence, tripStopTimesPayload } from "../../services/tripStopTimes";
import { ID_FALLBACK_PREFIX, ID_LOCKED_HINT, ID_RULES, suggestId } from "../../services/uniqueIds";
import ErrorMessage from "../molecules/ErrorMessage";
import RightPanel from './RightPanel';
import DeleteDialog from "./DeleteDialog";
import { useDeleteFlow } from "../../hooks/useDeleteFlow";
import { useGuardedPanel } from "../../hooks/unsavedChanges";
import { detailTitle } from "../../services/panelTitle";

interface StopTimeData {
    arrivalTime: string;
    departureTime: string;
}

interface StopSequenceItem {
    stopId: string;
    stopName: string;
    stopTime?: StopTimeData;
}

interface TripFormData {
    /** route_id of the trip's route ('' = none chosen) */
    routeId: string;
    /** service_id of the trip's calendar ('' = none chosen) */
    serviceId: string;
    tripId: string;
    /** GTFS trip_short_name (optional) */
    tripName: string;
    stopSequence: StopSequenceItem[];
    headsign: string;
    direction: string;
    blockId: string;
    wheelchairAccessible: string;
    bikesAllowed: string;
}

const EMPTY_TRIP_FORM: TripFormData = {
    routeId: '',
    serviceId: '',
    tripId: '',
    tripName: '',
    stopSequence: [],
    headsign: '',
    direction: '',
    blockId: '',
    wheelchairAccessible: '',
    bikesAllowed: ''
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
    
    // Options by ID (items not saved yet have no ID and can't be referenced)
    const routeOptions = routes.filter(r => r.id.value).map(r => ({ value: r.id.value, label: r.id.value }));
    const serviceOptions = calendars.filter(c => c.id.value).map(c => ({ value: c.id.value, label: c.id.value }));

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

    // Watch form values
    const routeId = watch('routeId');
    /** Required: route, calendar, and arrival and departure times at the first and last stop (the hint lists what's missing) */
    const missing = tripMissing({ id: typedId, routeId, serviceId: watch('serviceId'), stopSequence: watch('stopSequence') ?? [] });
    /** After a save attempt, missing first/last stop times say so in red under the stop sequence */
    const timesError = methods.formState.submitCount > 0 && missing.some(m => m.endsWith('stop times'))
        ? 'add times for the first and last stop' : undefined;

    // Auto-populate stop sequence when route is selected (only for new trips, not edit mode)
    useEffect(() => {
        // Skip if in edit mode - the edit mode useEffect handles populating stop sequence
        if (isEditMode) return;
        
        const route = routeId ? routes.find(r => r.id.value === routeId) : undefined;
        setValue('stopSequence', route ? routeStopSequence(route, stops) : []);
    }, [routeId, routes, stops, setValue, isEditMode]);


    // Helper to format Time object to HH:MM:SS string
    const formatTime = (time: Time | null | undefined): string => {
        if (!time) return '';
        const h = String(time.hour).padStart(2, '0');
        const m = String(time.minute).padStart(2, '0');
        const s = String(time.second || 0).padStart(2, '0');
        return `${h}:${m}:${s}`;
    };

    // Load the selected trip into the form once each time its panel opens (as the form's
    // starting values, so an unchanged trip is not "dirty"); a new trip starts empty. Done on
    // opening rather than closing, so the form keeps its values while the panel slides out
    const formKey = isOpen && selectedTrip ? `${selectedTrip.mode}:${selectedTrip.tripIndex ?? ''}:${selectedTrip.id?.value ?? ''}` : null;
    const lastFormKey = useRef<string | null>(null);
    useEffect(() => {
        if (formKey === lastFormKey.current) return;
        lastFormKey.current = formKey;
        if (isOpen && isEditMode && selectedTrip) {
            // Optional fields are not stored in Trip type, so we leave them empty for edit
            // They would need to be fetched from the backend if we want to populate them
            let sequence: StopSequenceItem[] = [];

            // Build stop sequence from trip's stopTimes
            if (selectedTrip.stopTimes && selectedTrip.stopTimes.length > 0) {
                sequence = selectedTrip.stopTimes.map((st: StopTime) => {
                    const stop = stops.find(s => s.id.value === st.stopId);
                    return {
                        stopId: st.stopId,
                        stopName: stop?.name.value || '',
                        stopTime: {
                            arrivalTime: formatTime(st.arrivalTime?.value),
                            departureTime: formatTime(st.departureTime?.value)
                        }
                    };
                });
            }
            reset({
                ...EMPTY_TRIP_FORM,
                tripId: selectedTrip.id?.value || '',
                tripName: selectedTrip.shortName ?? '',
                routeId: selectedTrip.routeId ?? '',
                serviceId: selectedTrip.serviceId ?? '',
                stopSequence: sequence,
            });
        } else if (isOpen) {
            reset(EMPTY_TRIP_FORM);
        }
    }, [formKey, isOpen, isEditMode, selectedTrip, stops, reset]);

    /** Close and drop the changes (nothing is stored before saving) */
    const discard = () => {
        dispatch(closeTripDetail());
    };

    const tripId = isEditMode ? selectedTrip?.id?.value ?? '' : '';
    const requestClose = useGuardedPanel({
        isOpen: !!isOpen, isDirty: methods.formState.isDirty, label: tripId ? `trip ${tripId}` : 'the new trip', discard,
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

    const onSubmit = async (data: TripFormData) => {
        setSaveError(null);
        // The id as typed (required: save is off while it's empty or taken)
        const tripIdToSave = isEditMode ? data.tripId : data.tripId.trim();
        if (!tripIdToSave) return;
        const shortName = data.tripName?.trim() || undefined;
        try {
            // Convert to API format
            const apiData = {
                trip_id: tripIdToSave,
                route_id: data.routeId,
                service_id: data.serviceId,
                trip_headsign: data.headsign?.trim() || undefined,
                trip_short_name: shortName,
                direction_id: data.direction ? parseInt(data.direction) : undefined,
                block_id: data.blockId?.trim() || undefined,
                wheelchair_accessible: data.wheelchairAccessible ? parseInt(data.wheelchairAccessible) : undefined,
                bikes_allowed: data.bikesAllowed ? parseInt(data.bikesAllowed) : undefined,
                stop_times: tripStopTimesPayload(data.stopSequence)
            };

            // Validate that we have stop times
            if (apiData.stop_times.length === 0) {
                setSaveError('At least one stop needs a time before the trip can be saved.');
                return;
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
                    const stopTimesData: StopTime[] = data.stopSequence.map((s) => ({
                        arrivalTime: { value: parseTimeString(s.stopTime?.arrivalTime || '') },
                        departureTime: { value: parseTimeString(s.stopTime?.departureTime || '') },
                        stopId: s.stopId
                    }));
                    const tripData: Trip = {
                        id: { value: tripIdToSave },
                        routeId: data.routeId || null,
                        serviceId: data.serviceId || null,
                        stopTimes: stopTimesData,
                        ...(shortName ? { shortName } : {}),
                    };
                    dispatch(tripSlice.actions.updateTrip({ index: tripIndex, trip: tripData }));
                }
            } else {
                result = await addTrip(apiData).unwrap();
                console.log('Trip saved successfully:', result);
                
                // Convert API response to local format for Redux
                const stopTimesData: StopTime[] = data.stopSequence.map((s) => ({
                    arrivalTime: { value: parseTimeString(s.stopTime?.arrivalTime || '') },
                    departureTime: { value: parseTimeString(s.stopTime?.departureTime || '') },
                    stopId: s.stopId
                }));

                const tripData: Trip = {
                    id: { value: tripIdToSave },
                    routeId: data.routeId || null,
                    serviceId: data.serviceId || null,
                    stopTimes: stopTimesData,
                    ...(shortName ? { shortName } : {}),
                };
                
                // Add to Redux store
                dispatch(tripSlice.actions.addTrip(tripData));
            }
            
            dispatch(closeTripDetail());
        } catch (error: any) {
            console.error('Failed to save trip:', error);
            
            // The panel stays open with the user's values, so saving can be retried
            const reason = error?.data?.message || error?.message || 'unknown error';
            setSaveError(`Couldn't save the trip: ${reason}. Your changes are still here — try saving again.`);
        }
    };

    return (
        <FormProvider {...methods}>
            <RightPanel
                isOpen={isOpen}
                titleId="trip-panel-title"
                title={detailTitle('trip', selectedTrip?.mode, watch('tripName') || watch('tripId'))}
                onClose={requestClose}
                closeLabel="Close trip panel"
                onSubmit={handleSubmit(onSubmit)}
                footer={<>
                    <ErrorMessage message={saveError} className="mx-4" />
                    <CancelSaveButton
                        onCancel={requestClose}
                        onSave={handleSubmit(onSubmit)}
                        disabled={missing.length > 0 || idTaken}
                        incomplete={missing}
                        // A blocked save is a save attempt: every field shows its error (nothing is saved)
                        onBlockedSave={handleSubmit(() => undefined)}
                        onDelete={isEditMode ? deletion.open : undefined}
                        deleteLabel={`delete ${tripLabel}`}
                    />
                </>}
                overlay={<DeleteDialog itemLabel={tripLabel} state={deletion.state} onConfirm={deletion.confirm} onCancel={deletion.cancel} />}
            >
                <div className="p-4 space-y-4">
                    <div className="grid grid-cols-2 gap-3">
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
                            placeholder="select calendar"
                            rules={{ required: true }}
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

                    <TripStopSequence error={timesError} />
                </div>
            </RightPanel>
        </FormProvider>
    );
}
