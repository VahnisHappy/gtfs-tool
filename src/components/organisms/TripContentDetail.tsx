import { useDispatch, useSelector } from "react-redux";
import type { RootState } from "../../store";
import { closeTripDetail } from "../../store/slices/appSlice";
import tripSlice from "../../store/slices/tripSlice";
import { useEffect, useRef } from "react";
import FormSelectInput from "../molecules/FormSelectInput";
import CancelSaveButton from "../molecules/CancelSaveButton";
import TripStopSequence from "../molecules/TripStopSequence";
import TripOptional from "../molecules/TripOptional";
import { useForm, Controller, FormProvider } from "react-hook-form";
import type { Trip, StopTime, Time } from "../../types";
import { useAddTripMutation, useDeleteTripMutation, useUpdateTripMutation } from "../../services/gtfsApi";
import FormInput from "../molecules/FormInput";
import { routeStopSequence, tripStopTimesPayload } from "../../services/tripStopTimes";
import { ID_LOCKED_HINT } from "../../services/uniqueIds";
import RightPanel from './RightPanel';
import DeleteDialog from "./DeleteDialog";
import { useDeleteFlow } from "../../hooks/useDeleteFlow";
import { useGuardedPanel } from "../../hooks/unsavedChanges";
import { detailTitle } from "../../services/panelTitle";
import { tripLineBounds } from "../../services/mapFocus";
import { MapActions } from "../../store/actions";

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
    tripName: string;
    stopSequence: StopSequenceItem[];
    headsign: string;
    shortName: string;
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
    shortName: '',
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

    const methods = useForm<TripFormData>({ defaultValues: EMPTY_TRIP_FORM });

    const { control, handleSubmit, watch, setValue, reset } = methods;

    // Watch form values
    const routeId = watch('routeId');

    // Auto-populate stop sequence when route is selected (only for new trips, not edit mode)
    useEffect(() => {
        // Skip if in edit mode - the edit mode useEffect handles populating stop sequence
        if (isEditMode) return;
        
        const route = routeId ? routes.find(r => r.id.value === routeId) : undefined;
        setValue('stopSequence', route ? routeStopSequence(route, stops) : []);
    }, [routeId, routes, stops, setValue, isEditMode]);

    // Reset form when panel closes
    useEffect(() => {
        if (!isOpen) {
            reset();
        }
    }, [isOpen, reset]);

    // Helper to format Time object to HH:MM:SS string
    const formatTime = (time: Time | null | undefined): string => {
        if (!time) return '';
        const h = String(time.hour).padStart(2, '0');
        const m = String(time.minute).padStart(2, '0');
        const s = String(time.second || 0).padStart(2, '0');
        return `${h}:${m}:${s}`;
    };

    // Load the selected trip into the form once each time its panel opens (as the form's
    // starting values, so an unchanged trip is not "dirty")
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
                tripName: selectedTrip.id?.value || '', // Use trip ID as name since tripName doesn't exist
                routeId: selectedTrip.routeId ?? '',
                serviceId: selectedTrip.serviceId ?? '',
                stopSequence: sequence,
            });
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

    /** Header button: fit the trip's whole line (its route, as chosen in the form) on the map */
    const zoomBounds = tripLineBounds({ routeId, stopTimes: selectedTrip?.stopTimes ?? [] }, routes, stops);
    const handleZoomTo = () => {
        if (zoomBounds) dispatch(MapActions.setBound(zoomBounds));
    };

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
        try {
            // Validate required fields
            if (!data.tripId.trim()) {
                alert('Trip ID is required');
                return;
            }
            if (!data.routeId) {
                alert('Route selection is required');
                return;
            }
            if (!data.serviceId) {
                alert('Service selection is required');
                return;
            }

            // Convert to API format
            const apiData = {
                trip_id: data.tripId.trim(),
                route_id: data.routeId,
                service_id: data.serviceId,
                trip_headsign: data.headsign?.trim() || undefined,
                trip_short_name: data.shortName?.trim() || undefined,
                direction_id: data.direction ? parseInt(data.direction) : undefined,
                block_id: data.blockId?.trim() || undefined,
                wheelchair_accessible: data.wheelchairAccessible ? parseInt(data.wheelchairAccessible) : undefined,
                bikes_allowed: data.bikesAllowed ? parseInt(data.bikesAllowed) : undefined,
                stop_times: tripStopTimesPayload(data.stopSequence)
            };

            // Validate that we have stop times
            if (apiData.stop_times.length === 0) {
                alert('At least one stop with time is required');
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
                        id: { value: data.tripId },
                        routeId: data.routeId || null,
                        serviceId: data.serviceId || null,
                        stopTimes: stopTimesData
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
                    id: { value: data.tripId },
                    routeId: data.routeId || null,
                    serviceId: data.serviceId || null,
                    stopTimes: stopTimesData
                };
                
                // Add to Redux store
                dispatch(tripSlice.actions.addTrip(tripData));
            }
            
            dispatch(closeTripDetail());
        } catch (error: any) {
            console.error('Failed to save trip:', error);
            
            // Show more specific error message
            const errorMessage = error?.data?.message || error?.message || 'Failed to save trip. Please try again.';
            alert(`Error saving trip: ${errorMessage}`);
        }
    };

    return (
        <FormProvider {...methods}>
            <RightPanel
                isOpen={isOpen}
                titleId="trip-panel-title"
                title={detailTitle('trip', selectedTrip?.mode, watch('tripId'))}
                zoomTo={zoomBounds ? { label: 'zoom to trip', onZoom: handleZoomTo } : undefined}
                onClose={requestClose}
                closeLabel="Close trip panel"
                onSubmit={handleSubmit(onSubmit)}
                footer={
                <CancelSaveButton
                    onCancel={requestClose}
                    onSave={handleSubmit(onSubmit)}
                    onDelete={isEditMode ? deletion.open : undefined}
                    deleteLabel={`delete ${tripLabel}`}
                />
                }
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
                            placeholder="select"
                            rules={{ required: true }}
                        />
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                        <Controller
                            name="tripId"
                            control={control}
                            render={({ field }) => (
                               <FormInput label="trip id" {...field} placeholder="trip id"
                                    readOnly={isEditMode} hint={isEditMode ? ID_LOCKED_HINT : undefined}
                                    rules={{ required: true }}  
                                />
                            )}
                        />
                        <Controller
                            name="tripName"
                            control={control}
                            render={({ field }) => (
                                <FormInput label="trip name" {...field} placeholder="trip name"
                                    rules={{ required: true }}  
                                />
                            )}
                        />
                    </div>

        
                    <TripOptional />

                    <TripStopSequence />
                </div>
            </RightPanel>
        </FormProvider>
    );
}
