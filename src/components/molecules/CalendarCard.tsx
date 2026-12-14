import type { Calendar } from "../../types";
import { listRowClass } from "./listRow";

export type CalendarCardProps = {
    calendar: Calendar;
    isSelected: boolean;
    onSelect: () => void;
}

const dayLabels = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
/** Background of an active day chip, Sunday first (full class names so Tailwind generates them) */
const dayColorClasses = ['bg-[#ef4444]', 'bg-[#ffe100]', 'bg-[#ec4899]', 'bg-[#22c55e]', 'bg-[#f97316]', 'bg-[#4cc9f0]', 'bg-[#a855f7]'];

export default function CalendarCard({ calendar, isSelected, onSelect }: CalendarCardProps) {
    return (
        <li>
            <button
                type="button"
                onClick={onSelect}
                aria-current={isSelected ? 'true' : undefined}
                className={listRowClass(isSelected)}
            >
            <div className="space-y-1">
                <div className="flex items-center justify-between">
                    <span className="font-semibold text-ink">
                        {calendar.id.value}
                    </span>
                </div>
                <div className="flex gap-1">
                    {calendar.days.map((isActive, idx) => (
                        <div
                            key={idx}
                            className={`w-6 h-6 flex items-center justify-center text-xs rounded ${isActive
                                    ? `${dayColorClasses[idx]} text-white font-medium`
                                    : 'bg-gray-200 text-gray-400'
                                }`}
                            title={['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][idx]}
                        >
                            {dayLabels[idx]}
                        </div>
                    ))}
                </div>
            </div>
        </button>
        </li>
    );
}
