/* eslint-disable react-refresh/only-export-components -- the default export is the group's
   lazy-loaded map of samples, not a component; the gallery needs no fast refresh */
import TripContent from '../../../components/templates/TripContent';
import TripContentDetail from '../../../components/organisms/TripContentDetail';
import UnsavedChangesProvider from '../../../components/organisms/UnsavedChangesProvider';
import { RouteActions, StopActions } from '../../../store/actions';
import { openTripDetail } from '../../../store/slices/appSlice';
import calendarSlice from '../../../store/slices/calendarSlice';
import tripSlice from '../../../store/slices/tripSlice';
import type { Calendar, Route, Stop, Time, Trip } from '../../../types';
import type { GalleryGroupSamples } from '../galleryContext';
import type { GalleryDispatch } from '../galleryStore';
import { ClickedOnce, LeftPanelState, ScreenState, StoreState } from '../Frame';

// ---- mock data -----------------------------------------------------------------------------

const route = (id: string, name: string, color: string, stopIds: string[] = []): Route => ({
    id: { value: id }, name: { value: name }, routeType: 3, stopIds, path: [], color, edit: false,
});
const calendar = (id: string, days: Calendar['days']): Calendar => ({
    id: { value: id }, startDate: { value: '2026-01-01' }, endDate: { value: '2026-12-31' }, days, exception: 0,
});
const stop = (id: string, name: string, lat: number, lng: number): Stop => ({ id: { value: id }, name: { value: name }, lat, lng });
const time = (text: string | null): { value: Time | null } => {
    if (!text) return { value: null };
    const [hour, minute] = text.split(':').map(Number);
    return { value: { hour, minute, second: 0 } };
};
/** A trip along `stopIds`, `times` one "HH:MM" (or null) per stop */
const trip = (id: string, routeId: string | null, serviceId: string | null, stopIds: string[], times: (string | null)[], shortName?: string, extra: Partial<Trip> = {}): Trip => ({
    id: { value: id }, routeId, serviceId, ...(shortName ? { shortName } : {}), ...extra,
    stopTimes: stopIds.map((stopId, i) => ({ stopId, arrivalTime: time(times[i]), departureTime: time(times[i]) })),
});

const WEEKDAYS: Calendar['days'] = [false, true, true, true, true, true, false];
const WEEKEND: Calendar['days'] = [true, false, false, false, false, false, true];
const EVERY_DAY: Calendar['days'] = [true, true, true, true, true, true, true];
const CALENDARS = [calendar('service_001', WEEKDAYS), calendar('service_002', WEEKEND), calendar('service_003', EVERY_DAY)];

const STOPS = [
    stop('S01', 'Hauptbahnhof', 52.5251, 13.3694),
    stop('S02', 'Friedrichstraße', 52.5203, 13.3869),
    stop('S03', '', 52.5186, 13.4083),
    stop('S04', 'Alexanderplatz', 52.5219, 13.4132),
];
const LINE = STOPS.map(s => s.id.value);
const ROUTES = [
    route('route_001', 'M1', '#bf0603', LINE),
    route('route_002', 'Ringbahn', '#0055aa', LINE),
    // A pale colour: the same bar as the others
    route('route_010', '', '#ffe100', LINE),
];

/** The app's store, filled with the sample's routes, calendars, stops and trips */
const fill = (trips: Trip[], routes: Route[] = ROUTES, calendars: Calendar[] = CALENDARS) => (d: GalleryDispatch) => {
    d(StopActions.setStops(STOPS));
    d(RouteActions.setRoutes(routes));
    d(calendarSlice.actions.setCalendar(calendars));
    d(tripSlice.actions.setTrips(trips));
};

/** The trips list on the left panel */
const ListState = ({ label, setup }: { label: string; setup: (d: GalleryDispatch) => void }) =>
    <LeftPanelState label={label} setup={setup}><TripContent /></LeftPanelState>;

/** A new stop on the way from Friedrichstraße to Alexanderplatz */
const NEW_STOP = stop('S05', 'Museumsinsel', 52.5200, 13.3990);
/** route_001 now runs S01, S02, S05 (new), S04: S03 dropped; trip_001 still has the old stops */
const CHANGED_ROUTE: Route = {
    ...route('route_001', 'M1', '#bf0603', ['S01', 'S02', 'S05', 'S04']),
    path: [STOPS[0], STOPS[1], NEW_STOP, STOPS[3]].map(s => ({ lat: s.lat, lng: s.lng })),
};
const changedRoute = (d: GalleryDispatch) => {
    const trips = [trip('trip_001', 'route_001', 'service_001', LINE, ['07:30', '07:36', '07:42', '07:48'], 'Morning run', { routeStopsChanged: true })];
    fill(trips, [CHANGED_ROUTE])(d);
    d(StopActions.setStops([...STOPS, NEW_STOP]));
    d(openTripDetail({ mode: 'edit', ...trips[0], tripIndex: 0 }));
};

// ---- samples -------------------------------------------------------------------------------

const samples: GalleryGroupSamples = {
    TripContent: () => <>
        <ListState label="one trip" setup={fill([trip('trip_001', 'route_001', 'service_001', LINE, ['07:30', '07:36', null, '07:48'])])} />
        <ListState label="several routes: routes tab order, then first departure; no times last" setup={fill([
            trip('trip_003', 'route_001', 'service_001', LINE, ['09:00', null, null, '09:18']),
            trip('trip_001', 'route_001', 'service_002', LINE, ['06:15', null, null, '06:33'], 'Early bird'),
            trip('trip_002', 'route_001', 'service_001', LINE, [null, null, null, null]),
            trip('trip_004', 'route_002', 'service_003', LINE, ['07:00', null, null, '07:20']),
            trip('trip_005', 'route_010', 'service_001', LINE, ['08:10', null, null, '08:30']),
        ])} />
        <ListState label="missing data: unknown route and service, none chosen" setup={fill([
            trip('trip_001', 'route_009', 'service_001', LINE, ['07:30', null, null, '07:48']),
            trip('trip_002', 'route_001', 'service_404', LINE, ['08:00', null, null, '08:18']),
            trip('trip_003', 'route_001', null, LINE, ['08:30', null, null, '08:48']),
            trip('trip_004', null, 'service_001', LINE, ['09:00', null, null, '09:18']),
        ])} />
        <ListState label="past midnight (saved as 24:40 and 25:10)" setup={fill([
            trip('night_01', 'route_001', 'service_002', LINE, ['24:40', null, null, '25:10']),
            trip('late_01', 'route_001', 'service_002', LINE, ['23:50', null, null, '24:20']),
        ])} />
        <ListState label="long names: cut with …, full in a tooltip on hover or focus" setup={fill(
            [trip('trip_with_a_very_long_identifier_0001', 'route_lng', 'service_001', LINE, ['07:30', null, null, '07:48'], 'Express via the old town and the university hospital')],
            [route('route_lng', 'Airport express via the old town, the university hospital and the trade fair', '#2e7d32', LINE)],
        )} />
        <ListState label="its route's stops changed in the app: said under the row, as plain text" setup={fill([
            trip('trip_001', 'route_001', 'service_001', LINE, ['07:30', null, null, '07:48']),
            trip('trip_002', 'route_001', 'service_001', LINE.slice(0, 3), ['08:00', null, '08:12'], 'Short run', { routeStopsChanged: true }),
        ])} />
        <ListState label="empty: no routes or services yet" setup={fill([], [], [])} />
        <ListState label="empty: a route, no service yet" setup={fill([], ROUTES, [])} />
        <ListState label="empty: routes and services" setup={fill([])} />
    </>,
    TripContentDetail: () => <>
        <ScreenState label="a saved trip: route and service pickers, arrive/depart headings, a stop without a name" width={420} height={760}>
            <StoreState setup={d => {
                const trips = [trip('trip_001', 'route_001', 'service_001', LINE, ['07:30', '07:36', null, '07:48'], 'Morning run')];
                fill(trips)(d);
                d(openTripDetail({ mode: 'edit', ...trips[0], tripIndex: 0 }));
            }}>
                <UnsavedChangesProvider><TripContentDetail /></UnsavedChangesProvider>
            </StoreState>
        </ScreenState>
        <ScreenState label="its route's stops changed: use the route's stops (in the form only) or keep these stops" width={420} height={760}>
            <StoreState setup={changedRoute}>
                <UnsavedChangesProvider><TripContentDetail /></UnsavedChangesProvider>
            </StoreState>
        </ScreenState>
        <ScreenState label="after use the route's stops: the first and last times and those of stops that stay are kept, the new stop's times by distance; nothing saved yet" width={420} height={760}>
            <StoreState setup={changedRoute}>
                <ClickedOnce selector="[role=status] button" delay={300}><UnsavedChangesProvider><TripContentDetail /></UnsavedChangesProvider></ClickedOnce>
            </StoreState>
        </ScreenState>
        <ScreenState label="a return trip (direction 1) whose route's stops changed: before using them, the note says they would follow the route's order" width={420} height={760}>
            <StoreState setup={d => {
                const trips = [trip('trip_001', 'route_001', 'service_001', [...LINE].reverse(), ['17:30', '17:36', '17:42', '17:48'], 'Evening return', { routeStopsChanged: true, directionId: 1 })];
                fill(trips, [CHANGED_ROUTE])(d);
                d(StopActions.setStops([...STOPS, NEW_STOP]));
                d(openTripDetail({ mode: 'edit', ...trips[0], tripIndex: 0 }));
            }}>
                <UnsavedChangesProvider><TripContentDetail /></UnsavedChangesProvider>
            </StoreState>
        </ScreenState>
        <ScreenState label="the route's stops can't be used (its route has no line to measure along)" width={420} height={560}>
            <StoreState setup={d => { changedRoute(d); d(RouteActions.setRoutes([{ ...CHANGED_ROUTE, path: [] }])); }}>
                <ClickedOnce selector="[role=status] button" delay={300}><UnsavedChangesProvider><TripContentDetail /></UnsavedChangesProvider></ClickedOnce>
            </StoreState>
        </ScreenState>
        <ScreenState label="every optional field as saved or imported, shown again: headsign, block id, direction (with its help line), access; no shape id (the app chooses the shape)" width={420} height={900}>
            <StoreState setup={d => {
                const trips = [trip('trip_001', 'route_001', 'service_001', LINE, ['07:30', '07:36', null, '07:48'], 'Morning run', {
                    directionId: 1,
                    fields: { trip_headsign: 'Hauptbahnhof', block_id: 'B12', wheelchair_accessible: '1', bikes_allowed: '2', cars_allowed: '2' },
                })];
                fill(trips)(d);
                d(openTripDetail({ mode: 'edit', ...trips[0], tripIndex: 0 }));
            }}>
                <ClickedOnce selector="button[aria-expanded]" delay={300}><UnsavedChangesProvider><TripContentDetail /></UnsavedChangesProvider></ClickedOnce>
            </StoreState>
        </ScreenState>
        <ScreenState label="a new trip" width={420} height={560}>
            <StoreState setup={d => { fill([])(d); d(openTripDetail({ mode: 'new' })); }}>
                <UnsavedChangesProvider><TripContentDetail /></UnsavedChangesProvider>
            </StoreState>
        </ScreenState>
    </>,
};
export default samples;
