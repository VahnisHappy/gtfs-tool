import { useDispatch, useSelector } from "react-redux";
import { useForm, FormProvider, Controller } from "react-hook-form";
import type { RootState } from "../../store";
import { closeCalendarDetail } from "../../store/slices/appSlice";
import { useEffect, useState } from "react";
import type { BaseSyntheticEvent } from "react";
import type { Calendar, BooleanDays, ExceptionDate } from "../../types";
import SelectDate from "../atoms/SelectDate";
import { days } from "../../data";
import CancelSaveButton from "../molecules/CancelSaveButton";
import { calendarMissing, NO_RUNNING_DAY } from "../../services/saveRequirements";
import FieldError from "../atoms/FieldError";
import { fieldErrorText } from "../../services/fieldError";
import { CalendarActions } from "../../store/actions";
import FormInput from "../molecules/FormInput";
import ExceptionSection from "../molecules/ExceptionSection";
import { calendarsApi, calendarDatesApi, errorReason } from "../../services/api";
import Notice from "../molecules/Notice";
import { ID_FALLBACK_PREFIX, ID_LOCKED_HINT, ID_RULES, duplicateIdMessage, idInUse, suggestId } from "../../services/uniqueIds";
import RightPanel from './RightPanel';
import DeleteDialog from "./DeleteDialog";
import { useDeleteFlow } from "../../hooks/useDeleteFlow";
import { saveFromForm, useGuardedPanel } from "../../hooks/unsavedChanges";
import { calendarDeleteImpact } from "../../services/deleteImpact";
import { detailTitle } from "../../services/panelTitle";
import { aDateToString, serviceState, stringToADate, todayString } from "../../services/dates";
import { FOCUS_RING, LINK_BUTTON, NOTE_BOX } from "../../theme/styles";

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
    /** Exception rows (by id) that show what they lack: changed, or there at a save attempt (a row added later starts clean) */
    const [touchedExceptions, setTouchedExceptions] = useState<ReadonlySet<string>>(new Set())
    const [saveError, setSaveError] = useState<string | null>(null)
    // An error belongs to the calendar it was shown for
    useEffect(() => {
        setSaveError(null)
    }, [isOpen, selectedCalendar])

    const methods = useForm<CalendarFormData>({
        // Field errors show as soon as a value is invalid (typing or leaving the field), not only on save
        mode: 'all',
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

    const { handleSubmit, reset, watch, setValue, setError } = methods;
    /** A save was tried: the date fields show their errors (they have no blur of their own) */
    const saveTried = methods.formState.submitCount > 0;
    // Service IDs in use, and the one this calendar had before editing (null for a new calendar)
    const knownServiceIds = calendars.map(c => c.id.value).filter(id => id !== '');
    const originalServiceId = selectedCalendar?.mode === 'edit' ? selectedCalendar.id.value : null;
    const isNew = selectedCalendar?.mode === 'new';
    /** A new calendar's suggested service id (the project's pattern): only an example, shown as the placeholder */
    const suggestedId = isNew ? suggestId(knownServiceIds, ID_FALLBACK_PREFIX.calendar) : '';
    const typedId = (watch('service_id') ?? '').trim();
    /** A typed service id another calendar has: shown under the field, and save is off */
    const serviceIdTaken = isNew && typedId !== '' && knownServiceIds.includes(typedId);
    /** A new calendar that a failed save already created on the server: saving again updates it */
    const [createdId, setCreatedId] = useState<string | null>(null);

    useEffect(() => {
        setTouchedExceptions(new Set());
        setCreatedId(null);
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

    /**
     * Required: start and end dates (end not before start), and a day it runs: an operating
     * weekday or an added exception date. Every exception needs a date (each only once) and a
     * type. Save is off until then; the hint lists what's missing
     */
    const startDate = watch('start_date');
    const endDate = watch('end_date');
    const weekdays = [watch('sunday'), watch('monday'), watch('tuesday'), watch('wednesday'), watch('thursday'), watch('friday'), watch('saturday')];
    const missing = calendarMissing({
        id: typedId,
        startDate,
        endDate,
        days: weekdays,
        exceptions: exceptions.map(e => ({ date: typeof e.date.value === 'string' ? e.date.value : null, type: e.type.value })),
    });

    /** The end date has passed (today's local date): a warning, saving stays allowed */
    const hasEnded = serviceState(startDate, endDate, todayString()) === 'ended';

    /** Quick choices under the days: they set all seven at once, an unsaved change like a toggle */
    const DAY_FIELDS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'] as const;
    const setDays = (on: readonly number[]) => DAY_FIELDS.forEach((name, i) =>
        setValue(name, on.includes(i) ? 1 : 0, { shouldDirty: true }));
    const DAY_PRESETS = [
        { label: 'weekdays', days: [1, 2, 3, 4, 5] },
        { label: 'weekend', days: [0, 6] },
        { label: 'every day', days: [0, 1, 2, 3, 4, 5, 6] },
    ];

    /** After a save attempt, a calendar that never runs says so in red under the day toggles */
    const daysError = saveTried && missing.includes(NO_RUNNING_DAY)
        ? 'select at least one day or add a date it runs' : undefined;

    /** Close and drop the changes (a new calendar was never added to the list) */
    const discard = () => {
        dispatch(closeCalendarDetail());
    }

    // Unsaved changes: the form (days included) or the exception dates
    const exceptionsChanged = JSON.stringify(exceptions) !== JSON.stringify(selectedCalendar?.mode === 'edit' ? selectedCalendar.exceptions ?? [] : []);
    const isDirty = methods.formState.isDirty || exceptionsChanged;
    const requestClose = useGuardedPanel({
        isOpen: !!isOpen, isDirty, kind: 'calendar', discard,
        name: isNew ? null : originalServiceId,
        // What attemptSave does (the exception rows show their errors too)
        save: () => saveFromForm(handleSubmit, onSubmit, { blocked: saveBlocked, before: () => touchExceptions(exceptions.map(ex => ex.id.value)) }),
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

    const touchExceptions = (ids: string[]) => setTouchedExceptions(touched => new Set([...touched, ...ids]))

    const handleExceptionDateChange = (id: string, date: string) => {
        touchExceptions([id])
        setExceptions(exceptions.map(ex =>
            ex.id.value === id ? { ...ex, date: { value: date, error: undefined } } : ex
        ))
    }

    const handleExceptionTypeChange = (id: string, type: string) => {
        touchExceptions([id])
        setExceptions(exceptions.map(ex =>
            ex.id.value === id ? { ...ex, type: { value: type, error: undefined } } : ex
        ))
    }

    const onSubmit = async (data: CalendarFormData): Promise<boolean> => {
        setSaveError(null);
        // The id as typed (required: save is off while it's empty or taken)
        const serviceId = isNew ? data.service_id.trim() : data.service_id;
        if (!serviceId) return false;
        try {
            // A new calendar's service id must be free, also on the server (one that failed to load)
            if (isNew && serviceId !== createdId && await idInUse(serviceId, knownServiceIds, calendarsApi.getById)) {
                setError('service_id', { type: 'taken', message: duplicateIdMessage('service', serviceId) }, { shouldFocus: true });
                return false;
            }

            // Format dates from YYYY-MM-DD to YYYYMMDD for GTFS
            const formatDate = (dateStr: string) => dateStr.replace(/-/g, '');

            // Prepare calendar API data
            const calendarApiData = {
                service_id: serviceId,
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

            // A failed save created the calendar under an id the user has since changed: remove it
            if (isNew && createdId !== null && createdId !== serviceId) {
                await calendarDatesApi.deleteByServiceId(createdId);
                await calendarsApi.delete(createdId);
                setCreatedId(null);
            }
            // The calendar to update: the one being edited, or the one a failed save created
            const savedId = selectedCalendar?.mode === 'edit' ? selectedCalendar.id.value
                : createdId === serviceId ? createdId : null;

            // Save to database
            if (savedId !== null) {
                await calendarsApi.update(savedId, calendarApiData);

                // Delete all existing exception dates for this service and recreate. Having none is
                // not an error for the API, so any error stops the save: going on would bring
                // removed exceptions back
                try {
                    await calendarDatesApi.deleteByServiceId(savedId);
                } catch (err) {
                    throw new Error(`its old exception dates couldn't be cleared (${errorReason(err)})`, { cause: err });
                }
            } else {
                // Create new calendar
                await calendarsApi.create(calendarApiData);
                setCreatedId(serviceId);
            }

            // Save exception dates to calendar_dates table
            for (const exception of exceptions) {
                if (exception.date.value && exception.type.value) {
                    const exceptionDate = typeof exception.date.value === 'string'
                        ? formatDate(exception.date.value)
                        : '';

                    if (exceptionDate) {
                        await calendarDatesApi.create({
                            service_id: serviceId,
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
                id: { value: serviceId, error: undefined },
                startDate: { value: data.start_date, error: undefined },
                endDate: { value: data.end_date, error: undefined },
                days: daysArray,
                exception: exceptions.length,
                exceptions: exceptions
            };

            if (selectedCalendar?.mode === 'edit' && selectedCalendar.calendarIndex !== undefined) {
                dispatch(CalendarActions.updateCalendar({ index: selectedCalendar.calendarIndex, calendar }));
            } else {
                // Saved: the new calendar joins the list
                dispatch(CalendarActions.addCalendar(calendar));
            }

            dispatch(closeCalendarDetail());
            return true;
        } catch (error) {
            console.error('Failed to save calendar:', error);
            // The panel stays open with the user's values; saving again updates what was saved
            setSaveError(`Couldn't save the calendar: ${errorReason(error)}. Your changes are still here — try saving again.`);
            return false;
        }
    }

    const saveBlocked = missing.length > 0 || serviceIdTaken;
    /**
     * Every way to save (the button, blocked or not, and Enter in a field): all fields and
     * exception rows show their errors, and nothing is saved while something is missing
     */
    const attemptSave = (event?: BaseSyntheticEvent) => {
        touchExceptions(exceptions.map(ex => ex.id.value));
        return handleSubmit(saveBlocked ? () => undefined : onSubmit)(event);
    };

    return (
        <FormProvider {...methods}>
            <RightPanel
                isOpen={isOpen}
                titleId="calendar-panel-title"
                title={detailTitle('calendar', selectedCalendar?.mode, typedId)}
                onClose={requestClose}
                closeLabel="Close calendar panel"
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
                            onDelete={originalServiceId !== null ? deletion.open : undefined}
                            deleteLabel={`delete ${calendarLabel}`}
                        />
                </>}
                overlay={<DeleteDialog itemLabel={calendarLabel} tripCount state={deletion.state} onConfirm={deletion.confirm} onCancel={deletion.cancel} />}
            >
                <div className="p-4 space-y-4">
                            <div>
                                {isNew ? (
                                    // Required; the suggested service id is only its placeholder (an example)
                                    <FormInput name="service_id" label="service id" placeholder={suggestedId} errorWhileTyping
                                        rules={ID_RULES(knownServiceIds, 'service')} />
                                ) : (
                                    <FormInput name="service_id" label="service id" placeholder="service id" readOnly hint={ID_LOCKED_HINT} />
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
                                                    // A toggle: named by its day, on or off
                                                    aria-label={dayFieldName}
                                                    aria-pressed={isActive}
                                                    onClick={() => setValue(dayFieldName as keyof CalendarFormData, isActive ? 0 : 1, { shouldDirty: true })}
                                                    // Selected: the day's colour with a check (ink-fixed: at least 3.7:1 on every
                                                    // day's colour); hover darkens it, or tints an unselected day
                                                    className={`flex h-12 w-full cursor-pointer items-center justify-center rounded border transition-[filter,background-color] ${FOCUS_RING} ${isActive
                                                        ? 'text-ink-fixed hover:brightness-90'
                                                        : 'bg-[#f8f9fa] dark:bg-[#000814] border-[#d1d5db] dark:border-white/15 hover:bg-panel-hover dark:hover:bg-panel-hover'
                                                        }`}
                                                    style={isActive ? { backgroundColor: color, borderColor: color } : undefined}
                                                >
                                                    {isActive && (
                                                        <svg aria-hidden="true" viewBox="0 0 256 256" className="size-5" fill="currentColor">
                                                            <path d="M232.49,80.49l-128,128a12,12,0,0,1-17,0l-56-56a12,12,0,1,1,17-17L96,183,215.51,63.51a12,12,0,0,1,17,17Z" />
                                                        </svg>
                                                    )}
                                                </button>
                                            </div>
                                        );
                                    })}
                                </div>
                                <div className="mt-1.5 flex gap-3">
                                    {DAY_PRESETS.map(preset => (
                                        <button key={preset.label} type="button" className={LINK_BUTTON} onClick={() => setDays(preset.days)}>
                                            {preset.label}
                                        </button>
                                    ))}
                                </div>
                                <FieldError id="calendar-days-error" section message={daysError} />
                            </div>

                            {/* Start and End Date */}
                            <div className="grid grid-cols-2 gap-3">
                                <Controller
                                    name="start_date"
                                    control={methods.control}
                                    // A new start date re-checks the end date ("can't be before start date")
                                    rules={{ required: true, deps: ['end_date'] }}
                                    render={({ field, fieldState: { error, isTouched } }) => (
                                        <SelectDate
                                            label="start date"
                                            // Picking a date is changing and leaving the field
                                            error={!!error && (isTouched || saveTried)}
                                            errorMessage={fieldErrorText(error, 'start date')}
                                            value={stringToADate(field.value)}
                                            onChange={(aDate) => {
                                                field.onBlur();
                                                field.onChange(aDateToString(aDate));
                                            }}
                                            placeholder="select start date"
                                        />
                                    )}
                                />
                                <Controller
                                    name="end_date"
                                    control={methods.control}
                                    rules={{
                                        required: true,
                                        validate: (end: string, values) => !end || !values.start_date || end >= values.start_date || "end date can't be before start date",
                                    }}
                                    render={({ field, fieldState: { error, isTouched } }) => (
                                        <SelectDate
                                            label="end date"
                                            // Picking a date is changing and leaving the field
                                            error={!!error && (isTouched || saveTried)}
                                            errorMessage={fieldErrorText(error, 'end date')}
                                            value={stringToADate(field.value)}
                                            onChange={(aDate) => {
                                                field.onBlur();
                                                field.onChange(aDateToString(aDate));
                                            }}
                                            placeholder="select end date"
                                        />
                                    )}
                                />
                            </div>

                            {hasEnded && (
                                <p role="status" className={NOTE_BOX}>The end date has passed. Change it if this service still runs.</p>
                            )}

                            {/* Exception Section */}
                            <ExceptionSection
                                exceptions={exceptions}
                                calendar={{ days: weekdays, startDate, endDate }}
                                touchedIds={touchedExceptions}
                                onAddException={handleAddException}
                                onRemoveException={handleRemoveException}
                                onDateChange={handleExceptionDateChange}
                                onTypeChange={handleExceptionTypeChange}
                            />
                </div>
            </RightPanel>
        </FormProvider>
    )
}