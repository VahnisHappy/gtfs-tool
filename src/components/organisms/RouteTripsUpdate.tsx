import { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import type { RootState } from '../../store';
import { offerTripsUpdate } from '../../store/slices/appSlice';
import { useUpdateTripsMutation } from '../../services/gtfsApi';
import { refitTrip } from '../../services/routeStopChange';
import { tripStopTimesPayload } from '../../services/tripStopTimes';
import ConfirmDialog from '../molecules/ConfirmDialog';
import Notice from '../molecules/Notice';
import { LINK_BUTTON, NOTE_BOX } from '../../theme/styles';

const trips = (n: number) => (n === 1 ? '1 trip' : `${n} trips`);

/** "T1, T2, T3 and 4 more" */
function someIds(ids: readonly string[]): string {
    const shown = ids.slice(0, 3).join(', ');
    return ids.length > 3 ? `${shown} and ${ids.length - 3} more` : shown;
}

/**
 * After a route save left trips on its old stops (the route panel or the
 * planner replacing a route; appState.tripsUpdateOffer): "update N trips"
 * gives the trips that had exactly the old stops the route's new ones, all in
 * one request (all or none), after a confirm that says what changes. Trips
 * with their own stops stay marked in the trip list, and the note says how
 * many, and so do trips in the other direction (the route's order would
 * turn them around). `className` places the note (the routes list, the planner); `contained`: the
 * confirm covers only the right panel it was opened from (the planner).
 */
export default function RouteTripsUpdate({ className = '', contained = false }: { className?: string, contained?: boolean }) {
    const dispatch = useDispatch();
    const offer = useSelector((state: RootState) => state.appState.tripsUpdateOffer);
    const allTrips = useSelector((state: RootState) => state.tripState.data);
    const routes = useSelector((state: RootState) => state.routeState.data);
    const stops = useSelector((state: RootState) => state.stopState.data);
    const [updateTrips, { isLoading }] = useUpdateTripsMutation();
    const [confirming, setConfirming] = useState(false);
    const [error, setError] = useState<string | null>(null);
    if (!offer) return null;

    const route = routes.find(r => r.id.value === offer.routeId);
    const routeName = route?.name.value || offer.routeId;
    const dismiss = () => {
        setError(null);
        dispatch(offerTripsUpdate(null));
    };
    const ownStops = offer.ownStops > 0 && (
        <p className="mt-1">
            {offer.ownStops === 1
                ? '1 more trip has its own stops. It is marked in the trip list, to check on its own.'
                : `${offer.ownStops} more trips have their own stops. They are marked in the trip list, to check one by one.`}
        </p>
    );
    const otherDirection = (offer.otherDirection ?? 0) > 0 && (
        <p className="mt-1">
            {offer.otherDirection === 1
                ? '1 trip runs in the other direction. Check it on its own.'
                : `${offer.otherDirection} trips run in the other direction. Check them one by one.`}
        </p>
    );

    const update = async () => {
        setError(null);
        if (!route) return;
        // Every trip's new stops first: one that can't take them stops the update before anything is sent
        const payload = [];
        for (const id of offer.tripIds) {
            const trip = allTrips.find(t => t.id.value === id);
            if (!trip) {
                setError(`Couldn't update the trips. Trip ${id} is no longer in the trip list. No trip was changed.`);
                setConfirming(false);
                return;
            }
            try {
                payload.push({ trip_id: id, stop_times: tripStopTimesPayload(refitTrip(trip, route, stops)) });
            } catch (err) {
                const reason = err instanceof Error ? err.message : 'unknown error';
                setError(`Couldn't update the trips. Trip ${id} can't take the route's stops: ${reason}. No trip was changed.`);
                setConfirming(false);
                return;
            }
        }
        try {
            await updateTrips({ trips: payload }).unwrap();
            dispatch(offerTripsUpdate({ ...offer, updated: payload.length }));
        } catch (err: unknown) {
            const data = (err as { data?: { message?: unknown } })?.data;
            const reason = typeof data?.message === 'string' ? data.message : 'the server could not be reached. No trip was changed.';
            setError(`Couldn't update the trips. ${reason}`);
        } finally {
            setConfirming(false);
        }
    };

    const count = offer.tripIds.length;
    // The trips it updates are those on the route's own list (routeStopChange)
    const newStopCount = route?.stopIds.length ?? 0;
    return (
        <div className={className}>
            <div role="status" className={NOTE_BOX}>
                {offer.updated !== undefined ? (
                    <p>{trips(offer.updated)} of route {routeName} updated to its new stops.</p>
                ) : count > 0 ? (
                    <p>Route {routeName} was saved. {count === 1 ? '1 trip still has' : `${count} trips still have`} its old stops.</p>
                ) : (
                    <p>Route {routeName} was saved.</p>
                )}
                {ownStops}
                {otherDirection}
                <div className="mt-2 flex flex-wrap gap-4">
                    {offer.updated === undefined && count > 0 && (
                        <button type="button" className={LINK_BUTTON} onClick={() => setConfirming(true)}>
                            update {trips(count)}
                        </button>
                    )}
                    <button type="button" className={LINK_BUTTON} onClick={dismiss}>dismiss</button>
                </div>
            </div>
            <Notice className="mt-2">{error}</Notice>
            <ConfirmDialog
                isOpen={confirming}
                contained={contained}
                title={`update ${trips(count)}?`}
                confirmLabel={`update ${trips(count)}`}
                busy={isLoading}
                busyLabel="updating..."
                initialFocus="confirm"
                onConfirm={update}
                onCancel={() => setConfirming(false)}
            >
                <p>
                    {count === 1 ? 'Its stops become' : 'Their stops become'} the {newStopCount} stops of route {routeName}.
                    {' '}Times at the first and last stop, and at stops that stay, are kept. The new stops get times from their distance along the route.
                    {' '}Distances along the shape are measured again on the route's line.
                </p>
                <p className="mt-2 text-ink-muted">{someIds(offer.tripIds)}</p>
            </ConfirmDialog>
        </div>
    );
}
