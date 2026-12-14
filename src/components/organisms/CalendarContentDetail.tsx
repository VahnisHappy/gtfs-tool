import { useDispatch, useSelector } from "react-redux";
import { useForm, FormProvider, Controller } from "react-hook-form";
import type { RootState } from "../../store";
import { closeCalendarDetail } from "../../store/slices/appSlice";
import { useEffect, useState } from "react";
import type { Calendar, BooleanDays, ExceptionDate, ADate } from "../../types";
import SelectDate from "../atoms/SelectDate";
import { days } from "../../data";
import CancelSaveButton from "../molecules/CancelSaveButton";
import { CalendarActions } from "../../store/actions";
import FormInput from "../molecules/FormInput";
import ExceptionSection from "../molecules/ExceptionSection";
import { calendarsApi, calendarDatesApi, errorReason } from "../../services/api";
import ErrorMessage from "../molecules/ErrorMessage";
import { ID_LOCKED_HINT, idInUse } from "../../services/uniqueIds";
import { DETAIL_PANEL_FILL, PANEL_FRAME } from "../atoms/glass";
import DeleteDialog from "./DeleteDialog";
import { useDeleteFlow } from "../../hooks/useDeleteFlow";
import { useGuardedPanel } from "../../hooks/unsavedChanges";
import { calendarDeleteImpact } from "../../services/deleteImpact";

interface CalendarFormData {
    service_id: string;
    monday: number;
    tuesday: number;
    wednesday: number;
    thursday: number;
    friday: number;
    saturday: number;
    sunday: number;
    start_date: string;
    end_date: string;
}

export default function CalendarContentDetail() {
    const dispatch = useDispatch()
    const isOpen = useSelector((state: RootState) => state.appState.isCalendarDetailOpen)
    const selectedCalendar = useSelector((state: RootState) => state.appState.selectedCalendar)
    const calendars = useSelector((state: RootState) => state.calendarState.data)
    const trips = useSelector((state: RootState) => state.tripState.data)
    const [exceptions, setExceptions] = useState<ExceptionDate[]>([])
    const [saveError, setSaveError] = useState<string | null>(null)
    // An error belongs to the calendar it was shown for
    useEffect(() => {
        setSaveError(null)
    }, [isOpen, selectedCalendar])

    const methods = useForm<CalendarFormData>({
        defaultValues: {
            service_id: '',
            monday: 0,
            tuesday: 0,
            wednesday: 0,
            thursday: 0,
            friday: 0,
            saturday: 0,
            sunday: 0,
            start_date: '',
            end_date: ''
        }
    });

    const { handleSubmit, reset, watch, setValue } = methods;
    const watchedServiceId = watch("service_id");
    // Service IDs in use, and the one this calendar had before editing (null for a new calendar)
    const knownServiceIds = calendars.map(c => c.id.value).filter(id => id !== '');
    const originalServiceId = selectedCalendar?.mode === 'edit' ? selectedCalendar.id.value : null;
    const serviceIdTaken = !!watchedServiceId && watchedServiceId !== originalServiceId && knownServiceIds.includes(watchedServiceId);

    useEffect(() => {
        if (selectedCalendar && selectedCalendar.mode === 'edit') {
            // Convert date values to string format for date inputs
            const startDateStr = typeof selectedCalendar.startDate.value === 'string'
                ? selectedCalendar.startDate.value
                : '';
            const endDateStr = typeof selectedCalendar.endDate.value === 'string'
                ? selectedCalendar.endDate.value
                : '';

            reset({
                service_id: selectedCalendar.id.value,
                sunday: selectedCalendar.days[0] ? 1 : 0,
                monday: selectedCalendar.days[1] ? 1 : 0,
                tuesday: selectedCalendar.days[2] ? 1 : 0,
                wednesday: selectedCalendar.days[3] ? 1 : 0,
                thursday: selectedCalendar.days[4] ? 1 : 0,
                friday: selectedCalendar.days[5] ? 1 : 0,
                saturday: selectedCalendar.days[6] ? 1 : 0,
                start_date: startDateStr,
                end_date: endDateStr
            });
            setExceptions(selectedCalendar.exceptions || []);
        } else if (selectedCalendar && selectedCalendar.mode === 'new') {
            reset({
                service_id: '',
                monday: 0,
                tuesday: 0,
                wednesday: 0,
                thursday: 0,
                friday: 0,
                saturday: 0,
                sunday: 0,
                start_date: '',
                end_date: ''
            });
            setExceptions([]);
        }
    }, [selectedCalendar, reset]);

    /** Close and drop the changes (an unsaved new calendar's placeholder is removed) */
    const discard = () => {
        if (selectedCalendar?.mode === 'new') {
            dispatch(CalendarActions.removeLastCalendar());
        }
        dispatch(closeCalendarDetail());
    }

    // Unsaved changes: the form (days included) or the exception dates
    const exceptionsChanged = JSON.stringify(exceptions) !== JSON.stringify(selectedCalendar?.mode === 'edit' ? selectedCalendar.exceptions ?? [] : []);
    const isDirty = methods.formState.isDirty || exceptionsChanged;
    const requestClose = useGuardedPanel({
        isOpen: !!isOpen, isDirty, label: originalServiceId ? `calendar ${originalServiceId}` : 'the new calendar', discard,
    });

    const deletion = useDeleteFlow({
        impact: () => calendarDeleteImpact(originalServiceId ?? '', trips),
        remove: () => calendarsApi.delete(originalServiceId ?? ''),
        onDeleted: () => {
            const index = calendars.findIndex(c => c.id.value === originalServiceId);
            if (index >= 0) dispatch(CalendarActions.removeCalendar(index));
            dispatch(closeCalendarDetail());
        },
    });
    const calendarLabel = `calendar ${originalServiceId ?? ''}`;

    const handleAddException = () => {
        setExceptions([...exceptions, {
            id: { value: Date.now().toString(), error: undefined },
            date: { value: null, error: undefined },
            type: { value: '', error: undefined }
        }])
    }

    const handleRemoveException = (id: string) => {
        setExceptions(exceptions.filter(ex => ex.id.value !== id))
    }

    const handleExceptionDateChange = (id: string, date: string) => {
        setExceptions(exceptions.map(ex =>
            ex.id.value === id ? { ...ex, date: { value: date, error: undefined } } : ex
        ))
    }

    const handleExceptionTypeChange = (id: string, type: string) => {
        setExceptions(exceptions.map(ex =>
            ex.id.value === id ? { ...ex, type: { value: type, error: undefined } } : ex
        ))
    }

    const onSubmit = async (data: CalendarFormData) => {
        setSaveError(null);
        try {
            // Saving a new calendar (or a calendar under a new service ID) with a service ID
            // that is already used replaces that other calendar: ask first, before anything is saved
            let replacing = false;
            if (data.service_id !== originalServiceId) {
                replacing = await idInUse(data.service_id, knownServiceIds, calendarsApi.getById);
                if (replacing && !window.confirm(`A calendar with service ID "${data.service_id}" already exists in this project. Saving will replace it. Continue?`)) {
                    return;
                }
            }

            // Format dates from YYYY-MM-DD to YYYYMMDD for GTFS
            const formatDate = (dateStr: string) => dateStr.replace(/-/g, '');

            // Prepare calendar API data
            const calendarApiData = {
                service_id: data.service_id,
                monday: data.monday,
                tuesday: data.tuesday,
                wednesday: data.wednesday,
                thursday: data.thursday,
                friday: data.friday,
                saturday: data.saturday,
                sunday: data.sunday,
                start_date: formatDate(data.start_date),
                end_date: formatDate(data.end_date)
            };

            // Save to database
            if (selectedCalendar?.mode === 'edit') {
                // Use original service_id for API update (in case user changed it)
                const originalServiceId = selectedCalendar.id.value;
                await calendarsApi.update(originalServiceId, calendarApiData);

                // Delete all existing exception dates for this service and recreate
                try {
                    await calendarDatesApi.deleteByServiceId(originalServiceId);
                } catch (e) {
                    // Ignore error if no exception dates exist
                    console.log('No existing exception dates to delete');
                }
            } else {
                // Create new calendar
                await calendarsApi.create(calendarApiData);
            }
            if (replacing) {
                // The replaced calendar's exception dates would otherwise be merged into this one's
                try {
                    await calendarDatesApi.deleteByServiceId(data.service_id);
                } catch (e) {
                    // Ignore error if no exception dates exist
                    console.log('No existing exception dates to delete');
                }
            }

            // Save exception dates to calendar_dates table
            for (const exception of exceptions) {
                if (exception.date.value && exception.type.value) {
                    const exceptionDate = typeof exception.date.value === 'string'
                        ? formatDate(exception.date.value)
                        : '';

                    if (exceptionDate) {
                        await calendarDatesApi.create({
                            service_id: data.service_id,
                            date: exceptionDate,
                            exception_type: parseInt(exception.type.value, 10)
                        });
                    }
                }
            }

            // Convert form data to Calendar type for Redux
            const daysArray: BooleanDays = [
                data.sunday === 1,
                data.monday === 1,
                data.tuesday === 1,
                data.wednesday === 1,
                data.thursday === 1,
                data.friday === 1,
                data.saturday === 1
            ];

            const calendar: Calendar = {
                id: { value: data.service_id, error: undefined },
                startDate: { value: data.start_date, error: undefined },
                endDate: { value: data.end_date, error: undefined },
                days: daysArray,
                exception: exceptions.length,
                exceptions: exceptions
            };

            if (selectedCalendar?.mode === 'edit' && selectedCalendar.calendarIndex !== undefined) {
                dispatch(CalendarActions.updateCalendar({ index: selectedCalendar.calendarIndex, calendar }));
            } else {
                // In new mode, update the placeholder calendar that was added
                const lastIndex = calendars.length - 1;
                // A replaced calendar keeps its place in the list; the placeholder
                // (last, so no other calendar moves) is dropped
                const replacedIndex = calendars.findIndex((c, i) => i !== lastIndex && c.id.value === data.service_id);
                if (replacedIndex >= 0) {
                    dispatch(CalendarActions.updateCalendar({ index: replacedIndex, calendar }));
                    dispatch(CalendarActions.removeLastCalendar());
                } else if (lastIndex >= 0) {
                    dispatch(CalendarActions.updateCalendar({ index: lastIndex, calendar }));
                }
            }

            dispatch(closeCalendarDetail());
        } catch (error) {
            console.error('Failed to save calendar:', error);
            // The panel stays open with the user's values; saving again is safe (the API replaces what was saved)
            setSaveError(`Couldn't save the calendar: ${errorReason(error)}. Your changes are still here — try saving again.`);
        }
    }

    return (
        <aside
            aria-labelledby="calendar-panel-title"
            className={`fixed right-3 top-3 bottom-3 z-50 w-[338px] transition-transform duration-200 ${PANEL_FRAME} ${DETAIL_PANEL_FILL} ${isOpen ? 'translate-x-0' : 'invisible translate-x-[calc(100%+0.75rem)]'}`}
        >
            <div className="flex flex-col h-full">
                <div className="flex justify-between items-center p-4">
                    <h3 id="calendar-panel-title" className="text-xl font-semibold">
                        {selectedCalendar?.mode === 'new'
                            ? (watchedServiceId || 'new calendar')
                            : `${watchedServiceId} (edit)`
                        }
                    </h3>
                    <button
                        onClick={requestClose}
                        aria-label="Close calendar panel"
                        className="rounded text-ink-muted hover:text-ink text-md absolute right-4 top-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700"
                        type="button"
                    >
                        <svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" width="20" height="20" fill="currentColor" viewBox="0 0 256 256"><path d="M205.66,194.34a8,8,0,0,1-11.32,11.32L128,139.31,61.66,205.66a8,8,0,0,1-11.32-11.32L116.69,128,50.34,61.66A8,8,0,0,1,61.66,50.34L128,116.69l66.34-66.35a8,8,0,0,1,11.32,11.32L139.31,128Z"></path></svg>
                    </button>
                </div>

                <FormProvider {...methods}>
                    <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col flex-1 overflow-hidden">
                        <div className="flex-1 overflow-y-auto p-4 space-y-4">
                            <div>
                                <FormInput name="service_id" label="service id" placeholder="service id" rules={{ required: true }}
                                    readOnly={originalServiceId !== null} hint={originalServiceId !== null ? ID_LOCKED_HINT : undefined} />
                                {serviceIdTaken && (
                                    <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-300">
                                        A calendar with this service ID already exists — saving will replace it.
                                    </p>
                                )}
                            </div>

                            {/* Service Operates */}
                            <div className="flex flex-col">
                                <label >service operates</label>
                                <div className="grid grid-cols-7 gap-1">
                                    {days.map(({ index, key, label }) => {
                                        const dayFieldName = key === 'sun' ? 'sunday' :
                                            key === 'mon' ? 'monday' :
                                                key === 'tues' ? 'tuesday' :
                                                    key === 'wed' ? 'wednesday' :
                                                        key === 'thurs' ? 'thursday' :
                                                            key === 'fri' ? 'friday' :
                                                                'saturday';
                                        const isActive = watch(dayFieldName as keyof CalendarFormData) === 1;

                                        const dayColors: Record<string, string> = {
                                            sun: '#f00000',
                                            mon: '#ffe100',
                                            tues: '#ec4899',
                                            wed: '#22c55e',
                                            thurs: '#f97316',
                                            fri: '#4cc9f0',
                                            sat: '#a855f7',
                                        };
                                        const color = dayColors[key] || '#69D6FF';

                                        return (
                                            <div key={index} className="flex flex-col items-center">
                                                <span className="text-xs mb-1">{label}</span>
                                                <button
                                                    type="button"
                                                    onClick={() => setValue(dayFieldName as keyof CalendarFormData, isActive ? 0 : 1, { shouldDirty: true })}
                                                    className={`w-full h-12 border rounded transition-colors cursor-pointer ${isActive
                                                        ? ''
                                                        : 'bg-panel-tint border-glass-rule hover:bg-panel-hover'
                                                        }`}
                                                    style={isActive ? { backgroundColor: color, borderColor: color } : undefined}
                                                />
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>

                            {/* Start and End Date */}
                            <div className="grid grid-cols-2 gap-3">
                                <Controller
                                    name="start_date"
                                    control={methods.control}
                                    rules={{ required: true }}
                                    render={({ field, fieldState: { error } }) => (
                                        <SelectDate
                                            label="start date"
                                            error={!!error}
                                            value={(() => {
                                                const str = field.value;
                                                if (!str) return null;
                                                const [y, m, d] = str.split('-').map(Number);
                                                return (!y || isNaN(m) || !d) ? null : { date: d, month: m - 1, year: y };
                                            })()}
                                            onChange={(aDate: ADate | null) => {
                                                if (!aDate) { field.onChange(''); return; }
                                                const mm = String(aDate.month + 1).padStart(2, '0');
                                                const dd = String(aDate.date).padStart(2, '0');
                                                field.onChange(`${aDate.year}-${mm}-${dd}`);
                                            }}
                                            placeholder="select start date"
                                        />
                                    )}
                                />
                                <Controller
                                    name="end_date"
                                    control={methods.control}
                                    rules={{ required: true }}
                                    render={({ field, fieldState: { error } }) => (
                                        <SelectDate
                                            label="end date"
                                            error={!!error}
                                            value={(() => {
                                                const str = field.value;
                                                if (!str) return null;
                                                const [y, m, d] = str.split('-').map(Number);
                                                return (!y || isNaN(m) || !d) ? null : { date: d, month: m - 1, year: y };
                                            })()}
                                            onChange={(aDate: ADate | null) => {
                                                if (!aDate) { field.onChange(''); return; }
                                                const mm = String(aDate.month + 1).padStart(2, '0');
                                                const dd = String(aDate.date).padStart(2, '0');
                                                field.onChange(`${aDate.year}-${mm}-${dd}`);
                                            }}
                                            placeholder="select end date"
                                        />
                                    )}
                                />
                            </div>

                            {/* Exception Section */}
                            <ExceptionSection
                                exceptions={exceptions}
                                onAddException={handleAddException}
                                onRemoveException={handleRemoveException}
                                onDateChange={handleExceptionDateChange}
                                onTypeChange={handleExceptionTypeChange}
                            />
                        </div>

                        <ErrorMessage message={saveError} className="mx-4" />

                        <CancelSaveButton
                            onCancel={requestClose}
                            onSave={handleSubmit(onSubmit)}
                            disabled={false}
                            onDelete={originalServiceId !== null ? deletion.open : undefined}
                            deleteLabel={`delete ${calendarLabel}`}
                        />
                    </form>
                </FormProvider>
            </div>
            <DeleteDialog itemLabel={calendarLabel} state={deletion.state} onConfirm={deletion.confirm} onCancel={deletion.cancel} />
        </aside>
    )
}