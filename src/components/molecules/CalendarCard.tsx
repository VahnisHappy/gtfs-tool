import type { Calendar } from "../../types";
import { listRowClass } from "../../theme/styles";
import { days } from "../../data";

export type CalendarCardProps = {
    calendar: Calendar;
    isSelected: boolean;
    onSelect: () => void;
}

/** Full day names (title), Sunday first; the chips show the short labels sun … sat */
const dayNames = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
/** Background of an active day chip, Sunday first (full class names so Tailwind generates them) */
const dayColorClasses = ['bg-[#ef4444]', 'bg-[#ffe100]', 'bg-[#ec4899]', 'bg-[#22c55e]', 'bg-[#f97316]', 'bg-[#4cc9f0]', 'bg-[#a855f7]'];

export default function CalendarCard({ calendar, isSelected, onSelect }: CalendarCardProps) {
    return (
        <li>
            <button
                type="button"
                onClick={onSelect}
                aria-pressed={!!isSelected}
                className={listRowClass(isSelected)}
            >
            <div className="space-y-1">
                <div className="flex items-center justify-between">
                    <span className="font-medium text-ink">
                        {calendar.id.value}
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
