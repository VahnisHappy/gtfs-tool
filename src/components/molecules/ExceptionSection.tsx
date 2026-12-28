import { useId } from "react";
import type { ExceptionDate } from "../../types";
import SelectDate from "../atoms/SelectDate";
import FieldError from "../atoms/FieldError";
import Tooltip from "../atoms/Tooltip";
import { aDateToString, formatDateWithWeekday, stringToADate } from "../../services/dates";
import { exceptionHint, exceptionProblems } from "../../services/saveRequirements";
import { SECONDARY_ACTION, radioOptionClass } from "../../theme/styles";

/** GTFS calendar_dates exception_type: 1 = service added, 2 = service removed */
const TYPES = [
    { value: '1', label: 'runs', gtfs: 'GTFS: calendar_dates.exception_type = 1' },
    { value: '2', label: 'does not run', gtfs: 'GTFS: calendar_dates.exception_type = 2' },
] as const;

interface ExceptionSectionProps {
    exceptions: ExceptionDate[];
    /** The calendar as edited (days Sunday first, dates YYYY-MM-DD): for the "no change" notes */
    calendar: {
        days: readonly (number | boolean | undefined)[];
        startDate: string | undefined;
        endDate: string | undefined;
    };
    /** Rows (by id) that were changed or went through a save attempt: these say what they lack */
    touchedIds: ReadonlySet<string>;
    onAddException: () => void;
    onRemoveException: (id: string) => void;
    onDateChange: (id: string, date: string) => void;
    onTypeChange: (id: string, type: string) => void;
}

export default function ExceptionSection({
    exceptions,
    calendar,
    touchedIds,
    onAddException,
    onRemoveException,
    onDateChange,
    onTypeChange
}: ExceptionSectionProps) {
    // Radio names unique on the page (row ids are only unique within one calendar)
    const nameBase = useId();
    const problems = exceptionProblems(exceptions.map(e => ({ date: e.date.value, type: e.type.value })));
    return (
        <section aria-labelledby="exception-dates-heading" className="border-t border-line pt-3">
            <div className="mb-2 flex items-start justify-between gap-2">
                <div className="min-w-0">
                    <h4 id="exception-dates-heading" className="mb-0!">exception dates</h4>
                    <p className="mt-0.5 text-xs text-ink-muted">Dates that differ from the weekly schedule, such as public holidays.</p>
                </div>
                <button
                    type="button"
                    onClick={onAddException}
                    className={SECONDARY_ACTION}
                >
                    <svg aria-hidden="true" viewBox="0 0 256 256" className="size-3.5" fill="currentColor">
                        <path d="M228,128a12,12,0,0,1-12,12H140v76a12,12,0,0,1-24,0V140H40a12,12,0,0,1,0-24h76V40a12,12,0,0,1,24,0v76h76A12,12,0,0,1,228,128Z" />
                    </svg>
                    add date
                </button>
            </div>

            {exceptions.length === 0 && (
                <p className="text-xs text-ink-muted italic py-2">no exception dates</p>
            )}

            {exceptions.length > 0 && (
                <ul className="divide-y divide-line">
                    {exceptions.map((exception, index) => {
                        const id = exception.id.value;
                        const { noDate, noType, duplicate } = problems[index];
                        const touched = touchedIds.has(id);
                        const date = stringToADate(exception.date.value);
                        const dateName = date ? formatDateWithWeekday(date) : 'date not chosen';
                        // A repeated date says so at once; a missing one waits for a touch or a save attempt
                        const dateError = duplicate ? 'This date is already in the list.' : noDate && touched ? 'pick a date' : undefined;
                        const typeError = noType && touched ? 'choose runs or does not run' : undefined;
                        // A row that changes nothing says so; it never blocks saving, and errors come first
                        const hint = dateError || typeError ? undefined
                            : exceptionHint({ date: exception.date.value, type: exception.type.value }, calendar);
                        const dateErrorId = `exception-${id}-date-error`;
                        const typeErrorId = `exception-${id}-type-error`;
                        const hintId = `exception-${id}-hint`;
                        const removeName = date ? `remove ${dateName}` : 'remove date';
                        return (
                            <li key={id} className="flex flex-col gap-1.5 px-2 py-3 bg-panel-inset/50 first:rounded-t-md last:rounded-b-md">
                                <div className="flex items-center gap-2">
                                    <div className="min-w-0 flex-1">
                                        <SelectDate
                                            label=""
                                            weekday
                                            value={date}
                                            onChange={(aDate) => onDateChange(id, aDateToString(aDate))}
                                            placeholder="select date"
                                            error={!!dateError}
                                            errorId={dateErrorId}
                                        />
                                    </div>
                                    <Tooltip id={`exception-${id}-remove`} text="remove date" placement="below-end" className="shrink-0">
                                        <button
                                            type="button"
                                            onClick={() => onRemoveException(id)}
                                            aria-label={removeName}
                                            className="flex size-8 items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-panel-hover hover:text-danger-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                                        >
                                            <svg aria-hidden="true" className="size-4" viewBox="0 0 20 20" fill="currentColor">
                                                <path fillRule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clipRule="evenodd" />
                                            </svg>
                                        </button>
                                    </Tooltip>
                                </div>
                                {/* Native radios with one name per row: arrow keys move between them. Each is
                                    described by the row's message (a blocked save focuses the first) */}
                                <div
                                    role="radiogroup"
                                    aria-label={dateName}
                                    className="flex flex-wrap gap-1"
                                >
                                    {TYPES.map(({ value, label, gtfs }) => {
                                        const selected = exception.type.value === value;
                                        const gtfsId = `${nameBase}-${id}-type-${value}-gtfs`;
                                        return (
                                            // The GTFS field it sets, on hover and keyboard focus; above: the last row
                                            // can be the bottom of the panel's scrolling box, which would cut it off
                                            <Tooltip key={value} id={gtfsId} text={gtfs} placement="above">
                                                {/* mb-0!: the global label margin would push the row open below the radios */}
                                                <label className={`${radioOptionClass(selected)} mb-0!`}>
                                                    <input
                                                        type="radio"
                                                        name={`${nameBase}-${id}-type`}
                                                        value={value}
                                                        checked={selected}
                                                        aria-invalid={typeError ? true : undefined}
                                                        aria-describedby={`${typeError ? typeErrorId : hint ? hintId : ''} ${gtfsId}`.trim()}
                                                        onChange={() => onTypeChange(id, value)}
                                                    />
                                                    <span className="font-medium">{label}</span>
                                                </label>
                                            </Tooltip>
                                        );
                                    })}
                                </div>
                                <FieldError id={dateErrorId} message={dateError} />
                                <FieldError id={typeErrorId} message={typeError} />
                                {hint && <p id={hintId} className="text-xs text-ink-muted">{hint}</p>}
                            </li>
                        );
                    })}
                </ul>
            )}
        </section>
    );
}
