import type { ADate, ExceptionDate } from "../../types";
import SelectDate from "../atoms/SelectDate";

function stringToADate(str: string | null): ADate | null {
    if (!str) return null;
    const [year, month, day] = str.split('-').map(Number);
    if (!year || isNaN(month) || !day) return null;
    return { date: day, month: month - 1, year };
}

function aDateToString(d: ADate | null): string {
    if (!d) return '';
    const mm = String(d.month + 1).padStart(2, '0');
    const dd = String(d.date).padStart(2, '0');
    return `${d.year}-${mm}-${dd}`;
}

interface ExceptionSectionProps {
    exceptions: ExceptionDate[];
    onAddException: () => void;
    onRemoveException: (id: string) => void;
    onDateChange: (id: string, date: string) => void;
    onTypeChange: (id: string, type: string) => void;
}

export default function ExceptionSection({
    exceptions,
    onAddException,
    onRemoveException,
    onDateChange,
    onTypeChange
}: ExceptionSectionProps) {
    return (
        <div className="border-t pt-3">
            <h4>exception</h4>
            <button
                type="button"
                onClick={onAddException}
                className="mb-4 inline-flex h-9 items-center gap-1.5 rounded-md border border-glass-rule px-4 text-sm text-ink-soft transition-colors hover:bg-glass-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-accent-edge"
            >
                <svg aria-hidden="true" viewBox="0 0 256 256" className="size-4" fill="currentColor">
                    <path d="M228,128a12,12,0,0,1-12,12H140v76a12,12,0,0,1-24,0V140H40a12,12,0,0,1,0-24h76V40a12,12,0,0,1,24,0v76h76A12,12,0,0,1,228,128Z" />
                </svg>
                add exception date
            </button>

            {exceptions.length === 0 && (
                <p className="text-xs text-ink-muted italic py-2">no exception dates</p>
            )}

            <div className="space-y-2">
                {exceptions.map((exception) => (
                    <div key={exception.id.value} className="flex flex-col gap-1.5 p-2 rounded-md border border-glass-rule group relative">
                        <div className="flex items-center gap-2">
                            <div className="flex-1">
                                <SelectDate
                                    label=""
                                    value={stringToADate(typeof exception.date.value === 'string' ? exception.date.value : null)}
                                    onChange={(aDate) => onDateChange(exception.id.value, aDateToString(aDate))}
                                    placeholder="select date"
                                />
                            </div>
                            <button
                                type="button"
                                onClick={() => onRemoveException(exception.id.value)}
                                className="invisible group-hover:visible group-focus-within:visible focus-visible:visible p-1 text-ink-muted hover:text-danger-ink transition-all flex-shrink-0"
                                title="Remove exception"
                            >
                                <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" viewBox="0 0 20 20" fill="currentColor">
                                    <path fillRule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clipRule="evenodd" />
                                </svg>
                            </button>
                        </div>
                        <div className="flex rounded border border-glass-rule overflow-hidden">
                            <button
                                type="button"
                                onClick={() => onTypeChange(exception.id.value, '1')}
                                className={`flex-1 px-3 py-1.5 text-xs font-medium transition-colors ${exception.type.value === '1'
                                        ? 'bg-primary text-white'
                                        : 'bg-panel-tint text-ink-muted hover:bg-panel-hover'
                                    }`}
                                style={{ border: 'none', borderRight: '1px solid #D1D5DB' }}
                            >
                                service added
                            </button>
                            <button
                                type="button"
                                onClick={() => onTypeChange(exception.id.value, '2')}
                                className={`flex-1 px-3 py-1.5 text-xs font-medium transition-colors ${exception.type.value === '2'
                                        ? 'bg-[#00BFA5] text-white'
                                        : 'bg-panel-tint text-ink-muted hover:bg-panel-hover'
                                    }`}
                                style={{ border: 'none' }}
                            >
                                service removed
                            </button>
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
}
