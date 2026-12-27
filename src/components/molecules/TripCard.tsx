import { memo, useRef, useState } from "react";
import type { Trip } from "../../types";
import ListRow from "./ListRow";
import { formatClockTime, tripTimeSpan } from "../../services/tripStopTimes";

export type TripCardProps = {
    trip: Trip;
    /** Its position in the trip list (what onSelect gets back) */
    index: number;
    /** Its calendar's weekdays ("mon–fri"); null when its calendar is not set or not found */
    days: string | null;
    isSelected: boolean;
    onSelect: (index: number) => void;
}

/**
 * A trip in the trips list: first departure → last arrival, its name and id (cut short
 * with "…", in full in a tooltip), the days it runs and its number of stops. A missing
 * calendar is named in the danger colour.
 */
function TripCard({ trip, index, days, isSelected, onSelect }: TripCardProps) {
    const span = tripTimeSpan(trip);
    const stopCount = trip.stopTimes.length;
    const id = trip.id.value;
    const title = trip.shortName ? `${trip.shortName} · ${id}` : id;
    const titleRef = useRef<HTMLSpanElement>(null);
    // Measured only when the row is hovered or focused (1,000 rows are not measured on every render)
    const [cut, setCut] = useState(false);
    const checkCut = () => {
        const el = titleRef.current;
        if (el) setCut(el.scrollWidth > el.clientWidth);
    };
    // In the selected row's tint the danger red is under 4.5:1: the row's own ink there
    const missing = isSelected ? 'text-ink' : 'text-danger-ink';

    return (
        <ListRow
            isSelected={isSelected}
            onSelect={() => onSelect(index)}
            onReveal={checkCut}
            tooltip={{ id: `trip-row-${index}-full`, text: title, show: cut }}
        >
            <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                    {span ? (
                        <span className="block text-sm tabular-nums text-ink">
                            {formatClockTime(span.start)} → {formatClockTime(span.end)}
                        </span>
                    ) : (
                        <span className="block text-sm italic text-ink-muted">no times yet</span>
                    )}
                    <span ref={titleRef} className="block truncate text-xs text-ink-muted">{title}</span>
                </div>
                <div className="min-w-0 max-w-[45%] shrink-0 text-right text-xs">
                    {days !== null ? (
                        <span className="block text-ink">{days}</span>
                    ) : (
                        <span className={`block break-words font-medium ${missing}`}>
                            {trip.serviceId ? `service ${trip.serviceId} not found` : 'no service'}
                        </span>
                    )}
                    <span className="block tabular-nums text-ink-muted">{stopCount} {stopCount === 1 ? 'stop' : 'stops'}</span>
                </div>
            </div>
        </ListRow>
    );
}

/** Rows re-render only when their own trip, days or selection change (lists of 1,000 trips) */
export default memo(TripCard);
