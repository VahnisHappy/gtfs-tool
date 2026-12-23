import type { Trip } from "../../types";
import { listRowClass } from "../../theme/styles";

export type TripCardProps = {
    trip: Trip;
    routeName?: string;
    calendarId?: string;
    isSelected?: boolean;
    onSelect: () => void;
}

export default function TripCard({ trip, routeName, calendarId, isSelected, onSelect }: TripCardProps) {
    const stopCount = trip.stopTimes.length;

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
                        {trip.id.value}
                    </span>
                </div>
                <div className="text-xs text-ink-muted space-y-0.5">
                    {routeName && (
                        <div>route: {routeName}</div>
                    )}
                    {calendarId && (
                        <div>service: {calendarId}</div>
                    )}
                    <div>{stopCount} stop{stopCount !== 1 ? 's' : ''}</div>
                </div>
            </div>
        </button>
        </li>
    );
}
