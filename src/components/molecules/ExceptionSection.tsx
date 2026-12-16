import type { ExceptionDate } from "../../types";
import SelectDate from "../atoms/SelectDate";
import FieldError from "../atoms/FieldError";
import Tooltip from "../atoms/Tooltip";
import { aDateToString, stringToADate } from "../../services/dates";
import { exceptionProblems } from "../../services/saveRequirements";

const TYPES = [
    { value: '1', label: 'service added' },
    { value: '2', label: 'service removed' },
] as const;

interface ExceptionSectionProps {
    exceptions: ExceptionDate[];
    /** Rows (by id) that were changed or went through a save attempt: these say what they lack */
    touchedIds: ReadonlySet<string>;
    onAddException: () => void;
    onRemoveException: (id: string) => void;
    onDateChange: (id: string, date: string) => void;
    onTypeChange: (id: string, type: string) => void;
}

export default function ExceptionSection({
    exceptions,
    touchedIds,
    onAddException,
    onRemoveException,
    onDateChange,
    onTypeChange
}: ExceptionSectionProps) {
    const problems = exceptionProblems(exceptions.map(e => ({ date: e.date.value, type: e.type.value })));
    return (
        <div className="border-t pt-3">
            <div className="mb-2 flex items-center justify-between gap-2">
                <h4 className="mb-0!">exception</h4>
                <button
                    type="button"
                    onClick={onAddException}
                    className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-glass-rule px-3 text-sm text-ink-soft transition-colors hover:bg-glass-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-accent-edge"
                >
                    <svg aria-hidden="true" viewBox="0 0 256 256" className="size-3.5" fill="currentColor">
                        <path d="M228,128a12,12,0,0,1-12,12H140v76a12,12,0,0,1-24,0V140H40a12,12,0,0,1,0-24h76V40a12,12,0,0,1,24,0v76h76A12,12,0,0,1,228,128Z" />
                    </svg>
                    add exception date
                </button>
            </div>

            {exceptions.length === 0 && (
                <p className="text-xs text-ink-muted italic py-2">no exception dates</p>
            )}

            <div className="space-y-2">
                {exceptions.map((exception, index) => {
                    const id = exception.id.value;
                    const { noDate, noType, duplicate } = problems[index];
                    const touched = touchedIds.has(id);
                    // A repeated date says so at once; a missing one waits for a touch or a save attempt
                    const dateError = duplicate ? 'this date is already listed' : noDate && touched ? 'pick a date' : undefined;
                    const typeError = noType && touched ? 'choose service added or removed' : undefined;
                    const dateErrorId = `exception-${id}-date-error`;
                    const typeErrorId = `exception-${id}-type-error`;
                    return (
                        <div key={id} className="flex flex-col gap-1.5 p-2 rounded-md border border-glass-rule">
                            <div className="flex items-center gap-2">
                                <div className="min-w-0 flex-1">
                                    <SelectDate
                                        label=""
                                        value={stringToADate(exception.date.value)}
                                        onChange={(aDate) => onDateChange(id, aDateToString(aDate))}
                                        placeholder="select date"
                                        error={!!dateError}
                                        errorId={dateErrorId}
                                    />
                                </div>
                                <Tooltip id={`exception-${id}-remove`} text="remove exception date" placement="below-end" className="shrink-0">
                                    <button
                                        type="button"
                                        onClick={() => onRemoveException(id)}
                                        aria-label="remove exception date"
                                        className="flex size-8 items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-panel-hover hover:text-danger-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-edge"
                                    >
                                        <svg aria-hidden="true" className="size-4" viewBox="0 0 20 20" fill="currentColor">
                                            <path fillRule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clipRule="evenodd" />
                                        </svg>
                                    </button>
                                </Tooltip>
                            </div>
                            <div role="group" aria-label="exception type" className="flex divide-x divide-glass-rule rounded border border-glass-rule overflow-hidden">
                                {TYPES.map(({ value, label }) => {
                                    const selected = exception.type.value === value;
                                    return (
                                        <button
                                            key={value}
                                            type="button"
                                            aria-pressed={selected}
                                            aria-describedby={typeError ? typeErrorId : undefined}
                                            onClick={() => onTypeChange(id, value)}
                                            className={`flex-1 px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-edge ${selected
                                                ? 'bg-primary text-white'
                                                : 'bg-panel-tint text-ink-muted hover:bg-panel-hover'
                                                }`}
                                        >
                                            {label}
                                        </button>
                                    );
                                })}
                            </div>
                            <FieldError id={dateErrorId} message={dateError} />
                            <FieldError id={typeErrorId} message={typeError} />
                        </div>
                    );
                })}
            </div>
        </div>
    );
}
