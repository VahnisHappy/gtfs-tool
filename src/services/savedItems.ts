import type { Calendar, Route, Stop, Trip } from '../types';
import { indexesSortedById } from './naturalSort';

/**
 * Whether an item is saved, so it's listed: a "new …" item being created is
 * only in its panel (its title says what's being made), and a new stop also
 * on the map, until it's saved.
 */
export const isSaved = {
    stop: (stop: Stop) => !stop.isNew,
    route: (route: Route) => !route.isNew,
    /** A new calendar's placeholder has no service id yet */
    calendar: (calendar: Calendar) => calendar.id.value !== '',
    trip: (trip: Trip) => trip.id.value !== '',
};

/** The saved items' positions in the list, sorted by id for display */
export function savedDisplayOrder<T extends { id: { value: string } }>(items: readonly T[], saved: (item: T) => boolean): number[] {
    return indexesSortedById(items, item => item.id.value).filter(index => saved(items[index]));
}
