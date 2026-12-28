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
 * A calendar in the calendars list: its service id, with "ended" (danger) or "starts
 * later" (muted) on the right; under it its dates ("15 Jan – 15 Jul 2026"), with how many
 * trips use it on the right; then its weekdays. Screen readers hear the parts with commas
 */
export default function CalendarCard({ calendar, tripCount, isSelected, onSelect, today }: CalendarCardProps) {
    const dates = formatDateRange(calendar.startDate.value, calendar.endDate.value);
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
                    <div className="flex items-baseline gap-3">
                        <span className="min-w-0 flex-1 font-medium text-ink wrap-anywhere">
                            {calendar.id.value}
                        </span>
                        {/* Red on the selected row's tint would be under 4.5:1: the normal text colour there */}
                        {state === 'ended' && <span className={`shrink-0 text-xs font-medium ${isSelected ? 'text-ink' : 'text-danger-ink'}`}><span className="sr-only">, </span>ended</span>}
                        {state === 'later' && <span className="shrink-0 text-xs text-ink-muted"><span className="sr-only">, </span>starts later</span>}
                    </div>
                    <div className="flex items-baseline gap-3 text-xs">
                        {dates && <span className="min-w-0 flex-1 text-ink-muted"><span className="sr-only">, </span>{dates}</span>}
                        <span className="ml-auto shrink-0 tabular-nums text-ink-muted"><span className="sr-only">, </span>{tripCount === 0 ? 'no trips' : plural(tripCount, 'trip')}</span>
                    </div>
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
