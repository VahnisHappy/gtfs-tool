/* eslint-disable react-refresh/only-export-components -- the default export is the group's
   lazy-loaded map of samples, not a component; the gallery needs no fast refresh */
import type { ReactNode } from 'react';
import TripContent from '../../../components/templates/TripContent';
import TripContentDetail from '../../../components/organisms/TripContentDetail';
import UnsavedChangesProvider from '../../../components/organisms/UnsavedChangesProvider';
import { RouteActions, StopActions } from '../../../store/actions';
import { openTripDetail } from '../../../store/slices/appSlice';
import calendarSlice from '../../../store/slices/calendarSlice';
import tripSlice from '../../../store/slices/tripSlice';
import { PANEL_WIDTH } from '../../../services/mapFocus';
import { PANEL_FILL, PANEL_FRAME } from '../../../theme/styles';
import type { Calendar, Route, Stop, Time, Trip } from '../../../types';
import type { GalleryGroupSamples } from '../galleryContext';
import type { GalleryDispatch } from '../galleryStore';
import { ScreenState, State, StoreState } from '../Frame';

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
const trip = (id: string, routeId: string | null, serviceId: string | null, stopIds: string[], times: (string | null)[], shortName?: string): Trip => ({
    id: { value: id }, routeId, serviceId, ...(shortName ? { shortName } : {}),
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
    // Too light to see on the light panel: outlined
    route('route_010', '', '#ffe100', LINE),
];

/** The app's store, filled with the sample's routes, calendars, stops and trips */
const fill = (trips: Trip[], routes: Route[] = ROUTES, calendars: Calendar[] = CALENDARS) => (d: GalleryDispatch) => {
    d(StopActions.setStops(STOPS));
    d(RouteActions.setRoutes(routes));
    d(calendarSlice.actions.setCalendar(calendars));
    d(tripSlice.actions.setTrips(trips));
};

/** The left panel as on the map: its width and glass */
function ListState({ label, setup, children = <TripContent /> }: { label: string; setup: (d: GalleryDispatch) => void; children?: ReactNode }) {
    return (
        <State label={label}>
            <StoreState setup={setup}>
                <UnsavedChangesProvider>
                    <div style={{ width: PANEL_WIDTH.left }} className={`flex max-h-[520px] flex-col p-2 ${PANEL_FRAME} ${PANEL_FILL}`}>{children}</div>
                </UnsavedChangesProvider>
            </StoreState>
        </State>
    );
}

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
        <ListState label="empty: no routes or services yet" setup={fill([], [], [])} />
        <ListState label="empty: a route, no service yet" setup={fill([], ROUTES, [])} />
        <ListState label="empty: routes and services" setup={fill([])} />
    </>,
    TripContentDetail: () => <>
        <ScreenState label="a saved trip: route and service pickers, arrive/depart headings, a stop without a name" width={420} height={900}>
            <StoreState setup={d => {
                const trips = [trip('trip_001', 'route_001', 'service_001', LINE, ['07:30', '07:36', null, '07:48'], 'Morning run')];
                fill(trips)(d);
                d(openTripDetail({ mode: 'edit', ...trips[0], tripIndex: 0 }));
            }}>
                <UnsavedChangesProvider><TripContentDetail /></UnsavedChangesProvider>
            </StoreState>
        </ScreenState>
        <ScreenState label="a new trip" width={420} height={520}>
            <StoreState setup={d => { fill([])(d); d(openTripDetail({ mode: 'new' })); }}>
                <UnsavedChangesProvider><TripContentDetail /></UnsavedChangesProvider>
            </StoreState>
        </ScreenState>
    </>,
};
export default samples;
