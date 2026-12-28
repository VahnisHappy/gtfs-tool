import type { Calendar } from "../../types";
import { listRowClass } from "../../theme/styles";
import { days } from "../../data";
import { formatDateRange, serviceState } from "../../services/dates";

export type CalendarCardProps = {
    calendar: Calendar;
    /** How many trips use this calendar (its service id) */
    tripCount: number;
    isSelected: boolean;
    onSelect: () => void;
    /** Today, YYYY-MM-DD (local): whether the service has ended or starts later */
    today: string;
}

const plural = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`;

/** Full day names (title), Sunday first; the chips show the short labels sun … sat */
const dayNames = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
/** Background of an active day chip, Sunday first (full class names so Tailwind generates them) */
const dayColorClasses = ['bg-[#ef4444]', 'bg-[#ffe100]', 'bg-[#ec4899]', 'bg-[#22c55e]', 'bg-[#f97316]', 'bg-[#4cc9f0]', 'bg-[#a855f7]'];

/**
 * A calendar in the calendars list: its service id; under it its dates, how many trips use
 * it and its exception dates ("15 Jan – 15 Jul 2026 · 1 trip · 1 exception date"), and
 * "ended" (danger) or "starts later" (muted); then its weekdays
 */
export default function CalendarCard({ calendar, tripCount, isSelected, onSelect, today }: CalendarCardProps) {
    const exceptionCount = calendar.exceptions?.length ?? calendar.exception ?? 0;
    const facts = [
        formatDateRange(calendar.startDate.value, calendar.endDate.value),
        tripCount === 0 ? 'no trips' : plural(tripCount, 'trip'),
        exceptionCount > 0 ? plural(exceptionCount, 'exception date') : '',
    ].filter(Boolean).join(' · ');
    const state = serviceState(calendar.startDate.value, calendar.endDate.value, today);
    return (
        <li>
            <button
                type="button"
                onClick={onSelect}
                aria-pressed={!!isSelected}
                className={listRowClass(isSelected)}
            >
            <div className="space-y-1">
                <div>
                    <span className="block font-medium text-ink wrap-anywhere">
                        {calendar.id.value}
                    </span>
                    <span className="block text-xs text-ink-muted">
                        {facts}
                        {/* Red on the selected row's tint would be under 4.5:1: the normal text colour there */}
                        {state === 'ended' && <> · <span className={`font-medium ${isSelected ? 'text-ink' : 'text-danger-ink'}`}>ended</span></>}
                        {state === 'later' && ' · starts later'}
                    </span>
                </div>
                <div className="grid grid-cols-7 gap-1">
                    {calendar.days.map((isActive, idx) => (
                        <div
                            key={idx}
                            className={`h-6 flex items-center justify-center text-xs rounded ${isActive
                                    ? `${dayColorClasses[idx]} text-white font-medium`
                                    : 'bg-gray-200 text-gray-400'
                                }`}
                            title={dayNames[idx]}
                        >
                            {/* On or off is also said in words, not only by the colour */}
                            <span aria-hidden="true">{days[idx].label}</span>
                            <span className="sr-only">{`${dayNames[idx]} ${isActive ? 'on' : 'off'}`}</span>
                        </div>
                    ))}
                </div>
            </div>
        </button>
        </li>
    );
}
