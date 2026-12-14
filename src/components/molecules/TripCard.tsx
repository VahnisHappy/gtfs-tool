import type { Trip } from "../../types";
import { listRowClass } from "./listRow";

export type TripCardProps = {
    trip: Trip;
    routeName?: string;
    calendarId?: string;
    isSelected?: boolean;
    onSelect: () => void;
}

export default function TripCard({ trip, routeName, calendarId, isSelected, onSelect }: TripCardProps) {
    const isEmpty = !trip.id.value;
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
                    {isEmpty ? (
                        <span className="text-ink-muted italic">
                            new trip (unsaved)
                        </span>
                    ) : (
                        <span className="font-medium text-ink">
                            {trip.id.value}
                        </span>
                    )}
                </div>
                {!isEmpty && (
                    <div className="text-xs text-ink-muted space-y-0.5">
                        {routeName && (
                            <div>route: {routeName}</div>
                        )}
                        {calendarId && (
                            <div>service: {calendarId}</div>
                        )}
                        <div>{stopCount} stop{stopCount !== 1 ? 's' : ''}</div>
                    </div>
                )}
            </div>
        </button>
        </li>
    );
}
