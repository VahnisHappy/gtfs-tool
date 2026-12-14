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
import { DETAIL_PANEL_FILL, PANEL_FRAME } from "../atoms/glass";
import DeleteDialog from "./DeleteDialog";
import { useDeleteFlow } from "../../hooks/useDeleteFlow";
import { useGuardedPanel } from "../../hooks/unsavedChanges";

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
        <aside
            aria-labelledby="trip-panel-title"
            className={`fixed right-3 top-3 bottom-3 z-50 w-[338px] transition-transform duration-200 ${PANEL_FRAME} ${DETAIL_PANEL_FILL} ${isOpen ? 'translate-x-0' : 'invisible translate-x-[calc(100%+0.75rem)]'}`}
        >
            <FormProvider {...methods}>
                <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col h-full">
                <div className="flex justify-between items-center p-4">
                    <h3 id="trip-panel-title" className="text-xl font-semibold">
                        {isEditMode ? (watch('tripId') || 'edit trip') : (watch('tripName') || 'new trip')}
                    </h3>
                    <button
                        onClick={requestClose}
                        aria-label="Close trip panel"
                        className="rounded text-ink-muted hover:text-ink text-md absolute right-4 top-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700"
                        type="button"
                    >
                        <svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" width="20" height="20" fill="currentColor" viewBox="0 0 256 256"><path d="M205.66,194.34a8,8,0,0,1-11.32,11.32L128,139.31,61.66,205.66a8,8,0,0,1-11.32-11.32L116.69,128,50.34,61.66A8,8,0,0,1,61.66,50.34L128,116.69l66.34-66.35a8,8,0,0,1,11.32,11.32L139.31,128Z"></path></svg>
                    </button>
                </div>

                <div className="flex-1 overflow-y-auto p-4 space-y-4">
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

                <CancelSaveButton
                    onCancel={requestClose}
                    onSave={handleSubmit(onSubmit)}
                    onDelete={isEditMode ? deletion.open : undefined}
                    deleteLabel={`delete ${tripLabel}`}
                />
            </form>
            </FormProvider>
            <DeleteDialog itemLabel={tripLabel} state={deletion.state} onConfirm={deletion.confirm} onCancel={deletion.cancel} />
        </aside>
    );
}
