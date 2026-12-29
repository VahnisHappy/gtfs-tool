import { memo, useRef, useState } from "react";
import type { Trip } from "../../types";
import ListRow from "./ListRow";
import { formatClockTime, tripTimeSpan } from "../../services/tripStopTimes";
import Range from "../atoms/Range";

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
 * A trip in the trips list: first departure – last arrival, its name (its id when it has
 * none; cut short with "…", in full in a tooltip), and on the right the days it runs and
 * its number of stops. A missing calendar is named in the danger colour. Under it, "The
 * route's stops changed" when its route got other stops in the app (services/routeStopChange).
 */
function TripCard({ trip, index, days, isSelected, onSelect }: TripCardProps) {
    const span = tripTimeSpan(trip);
    const stopCount = trip.stopTimes.length;
    const id = trip.id.value;
    // Its name; the id only when it has none
    const title = trip.shortName || id;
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
                            <Range from={formatClockTime(span.start)} to={formatClockTime(span.end)} />
                        </span>
                    ) : (
                        <span className="block text-sm italic text-ink-muted">no times yet</span>
                    )}
                    {/* Commas only for screen readers: "06:15 to 06:55, Early bird, sat, sun, 3 stops" */}
                    <span className="sr-only">, </span>
                    <span ref={titleRef} className="block truncate text-xs text-ink-muted">{title}</span>
                </div>
                <div className="min-w-0 max-w-[45%] shrink-0 text-right text-xs">
                    <span className="sr-only">, </span>
                    {days !== null ? (
                        <span className="block text-ink">{days}</span>
                    ) : (
                        <span className={`block break-words font-medium ${missing}`}>
                            {trip.serviceId ? `service ${trip.serviceId} not found` : 'no service'}
                        </span>
                    )}
                    <span className="block tabular-nums text-ink-muted"><span className="sr-only">, </span>{stopCount} {stopCount === 1 ? 'stop' : 'stops'}</span>
                </div>
            </div>
            {/* Its route got other stops in the app; the trip panel offers the route's stops */}
            {trip.routeStopsChanged && (
                <span className="mt-1 block text-xs text-ink"><span className="sr-only">, </span>The route's stops changed</span>
            )}
        </ListRow>
    );
}

/** Rows re-render only when their own trip, days or selection change (lists of 1,000 trips) */
export default memo(TripCard);
