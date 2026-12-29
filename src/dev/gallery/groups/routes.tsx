/* eslint-disable react-refresh/only-export-components -- the default export is the group's
   lazy-loaded map of samples, not a component; the gallery needs no fast refresh */
import RouteContent from '../../../components/templates/RouteContent';
import RouteContentDetail from '../../../components/organisms/RouteContentDetail';
import UnsavedChangesProvider from '../../../components/organisms/UnsavedChangesProvider';
import RouteTripsUpdate from '../../../components/organisms/RouteTripsUpdate';
import { RouteActions, StopActions } from '../../../store/actions';
import { offerTripsUpdate, openRouteDetail } from '../../../store/slices/appSlice';
import tripSlice from '../../../store/slices/tripSlice';
import { roundCorners } from '../../../services/roundCorners';
import type { Point, Route, Stop, Time, Trip } from '../../../types';
import type { TripsUpdateOffer } from '../../../store/states';
import type { GalleryGroupSamples } from '../galleryContext';
import type { GalleryDispatch } from '../galleryStore';
import { ClickedOnce, DialogPanelState, LeftPanelState, ScreenState, State, StoreState } from '../Frame';

// ---- the routes list -----------------------------------------------------------------------

const stop = (id: string, lat: number, lng: number): Stop => ({ id: { value: id }, name: { value: id }, lat, lng });
const STOPS = [stop('S1', 52.52, 13.37), stop('S2', 52.52, 13.39), stop('S3', 52.53, 13.40)];
const LINE = STOPS.map(s => ({ lat: s.lat, lng: s.lng }));
const route = (id: string, name: string, color: string, stopIds: string[], path: Point[] = LINE): Route => ({
    id: { value: id }, name: { value: name }, routeType: 3, stopIds, path, color, edit: false,
});
const trips = (routeId: string, n: number): Trip[] =>
    Array.from({ length: n }, (_, i) => ({ id: { value: `${routeId}-t${i}` }, routeId, serviceId: 'wk', stopTimes: [] }));

const ROUTES = [
    route('route_001', 'M1', '#FF3B30', ['S1', 'S2', 'S3']),
    route('route_002', 'Ringbahn', '#007AFF', ['S1', 'S2']),
    // A pale colour: the same bar as the others
    route('route_003', 'Harbour shuttle', '#FFCC00', ['S2', 'S3']),
    // No name: the id alone
    route('route_004', '', '#5856D6', ['S1', 'S3']),
    // No shape yet
    route('route_005', 'Night owl', '#1C1C1E', ['S3', 'S1'], []),
    route('route_006', 'Airport express via the old town, the university hospital and the trade fair', '#AF52DE', ['S1', 'S2', 'S3']),
];
const fill = (routes: Route[], open?: number) => (d: GalleryDispatch) => {
    d(StopActions.setStops(STOPS));
    d(RouteActions.setRoutes(routes));
    d(tripSlice.actions.setTrips([...trips('route_001', 12), ...trips('route_002', 1), ...trips('route_006', 3)]));
    if (open !== undefined) d(openRouteDetail({ mode: 'edit', ...routes[open], routeIndex: open }));
};

// ---- corners -------------------------------------------------------------------------------

const ORIGIN = { lat: 52.52, lng: 13.40 };
const KX = Math.cos(ORIGIN.lat * Math.PI / 180) * 111_320;
/** A point x m east and y m north */
const at = (x: number, y: number): Point => ({ lat: ORIGIN.lat + y / 110_540, lng: ORIGIN.lng + x / KX });
const metres = (p: Point) => [(p.lng - ORIGIN.lng) * KX, (p.lat - ORIGIN.lat) * 110_540];

const CORNERS: { label: string, line: Point[], stops?: Point[] }[] = [
    { label: '90°: an arc, radius 12 m at most, within 5 m of the corner', line: [at(0, 0), at(60, 0), at(60, 50)] },
    { label: '45°', line: [at(0, 0), at(60, 0), at(100, 40)] },
    { label: 'short segment: at most 40 % of it', line: [at(0, 0), at(60, 0), at(60, 8), at(110, 8)] },
    { label: 'U-turn (over 150°): kept', line: [at(0, 0), at(80, 0), at(0, 10)] },
    { label: 'stop on the corner: kept', line: [at(0, 0), at(60, 0), at(60, 50)], stops: [at(60, 0)] },
    { label: 'gentle turn (under 25°): kept', line: [at(0, 0), at(60, 0), at(110, 18)] },
];

/** A line before and after rounding, 4 px a metre: stored points grey, drawn line in the route colour */
function Corner({ line, stops = [] }: { line: Point[], stops?: Point[] }) {
    const scale = 4, pad = 12;
    const all = line.map(metres);
    const minX = Math.min(...all.map(p => p[0])), maxX = Math.max(...all.map(p => p[0]));
    const minY = Math.min(...all.map(p => p[1])), maxY = Math.max(...all.map(p => p[1]));
    const w = (maxX - minX) * scale + 2 * pad, h = (maxY - minY) * scale + 2 * pad;
    const toSvg = (p: Point) => { const [x, y] = metres(p); return [(x - minX) * scale + pad, (maxY - y) * scale + pad]; };
    const points = (path: Point[]) => path.map(toSvg).map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
    const rounded = roundCorners(line, stops);
    return (
        <svg width={w} height={h} className="rounded-md border border-line bg-surface">
            <polyline points={points(line)} fill="none" className="stroke-ink-muted" strokeWidth={1} strokeDasharray="4 3" />
            <polyline points={points(rounded)} fill="none" className="stroke-primary" strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" />
            {line.map((p, i) => { const [x, y] = toSvg(p); return <circle key={i} cx={x} cy={y} r={2} className="fill-ink-muted" />; })}
            {stops.map((p, i) => { const [x, y] = toSvg(p); return <circle key={`s${i}`} cx={x} cy={y} r={5} className="fill-surface stroke-ink" strokeWidth={2} />; })}
        </svg>
    );
}

// ---- samples -------------------------------------------------------------------------------

// ---- a route change and its trips ---------------------------------------------------------

const atMinute = (minute: number): { value: Time } => ({ value: { hour: 8, minute, second: 0 } });
/** A trip on route_001 along these stops, 10 minutes apart */
const tripOn = (id: string, stopIds: string[], routeStopsChanged = false): Trip => ({
    id: { value: id }, routeId: 'route_001', serviceId: 'wk',
    stopTimes: stopIds.map((stopId, i) => ({ stopId, arrivalTime: atMinute(i * 10), departureTime: atMinute(i * 10) })),
    ...(routeStopsChanged ? { routeStopsChanged } : {}),
});
/** route_001's trips: 3 on its whole old list, a short run and a loop */
const CHANGED_TRIPS = [
    tripOn('M1-0800', ['S1', 'S2', 'S3']), tripOn('M1-0830', ['S1', 'S2', 'S3']), tripOn('M1-0900', ['S1', 'S2', 'S3']),
    tripOn('M1-short', ['S2', 'S3'], true), tripOn('M1-loop', ['S1', 'S2', 'S3', 'S1'], true),
];
/** The routes list after route_001 lost stop S3, with this offer */
const offered = (offer: TripsUpdateOffer) => (d: GalleryDispatch) => {
    d(StopActions.setStops(STOPS));
    d(RouteActions.setRoutes([{ ...ROUTES[0], stopIds: ['S1', 'S2'] }, ...ROUTES.slice(1, 3)]));
    d(tripSlice.actions.setTrips(CHANGED_TRIPS));
    d(offerTripsUpdate(offer));
};
/** route_001 open in its panel with S3 removed, not saved yet */
const editing = (d: GalleryDispatch) => {
    d(StopActions.setStops(STOPS));
    d(RouteActions.setRoutes([{ ...ROUTES[0], stopIds: ['S1', 'S2'], edit: true }, ...ROUTES.slice(1, 3)]));
    d(tripSlice.actions.setTrips(CHANGED_TRIPS.map(t => ({ ...t, routeStopsChanged: false }))));
    d(offerTripsUpdate(null));
    d(openRouteDetail({ mode: 'edit', ...ROUTES[0], routeIndex: 0 }));
};

const samples: GalleryGroupSamples = {
    RouteContent: () => <>
        <LeftPanelState label="routes: colour bar, name with its id below, no name, no line drawn (right, in place of the trips), a pale colour, a long name (hover or Tab: brings it forward on the map, tooltip when cut)" setup={fill(ROUTES)}>
            <RouteContent />
        </LeftPanelState>
        <LeftPanelState label="a route open (selected row)" setup={fill(ROUTES, 1)}>
            <RouteContent />
        </LeftPanelState>
        <LeftPanelState label="empty" setup={fill([])}>
            <RouteContent />
        </LeftPanelState>
    </>,
    'route change and its trips': () => <>
        <ScreenState label="route panel, a stop removed: before saving, how many trips keep their old stops (those on the old list, and the short run and loop that visit S3)" width={420} height={760}>
            <StoreState setup={editing}><UnsavedChangesProvider><RouteContentDetail /></UnsavedChangesProvider></StoreState>
        </ScreenState>
        <LeftPanelState label="saved: update the trips on exactly the old stops; the short run and loop stay marked" setup={offered({ routeId: 'route_001', tripIds: ['M1-0800', 'M1-0830', 'M1-0900'], ownStops: 2 })}>
            <RouteContent />
        </LeftPanelState>
        <DialogPanelState label="update 3 trips?: says what changes (as in the planner, over its panel; from the routes list it covers the page)" height={480}>
            <StoreState setup={offered({ routeId: 'route_001', tripIds: ['M1-0800', 'M1-0830', 'M1-0900'], ownStops: 2 })}>
                <ClickedOnce selector="[role=status] button"><RouteTripsUpdate contained /></ClickedOnce>
            </StoreState>
        </DialogPanelState>
        <LeftPanelState label="updated" setup={offered({ routeId: 'route_001', tripIds: ['M1-0800', 'M1-0830', 'M1-0900'], ownStops: 2, updated: 3 })}>
            <RouteContent />
        </LeftPanelState>
        <LeftPanelState label="saved: only trips with their own stops (nothing to update)" setup={offered({ routeId: 'route_001', tripIds: [], ownStops: 1 })}>
            <RouteContent />
        </LeftPanelState>
        <LeftPanelState label="the planner replaced an imported route: the return trips are left out of the update (the route's order would turn them around) and stay marked" setup={offered({ routeId: 'route_001', tripIds: ['M1-0800', 'M1-0830', 'M1-0900'], ownStops: 0, otherDirection: 5 })}>
            <RouteContent />
        </LeftPanelState>
        <LeftPanelState label="the same with a short run too, and one return trip" setup={offered({ routeId: 'route_001', tripIds: ['M1-0800', 'M1-0830', 'M1-0900'], ownStops: 1, otherDirection: 1 })}>
            <RouteContent />
        </LeftPanelState>
    </>,
    RouteContentDetail: () => <>
        <ScreenState label="every optional field as saved or imported, shown again (the text colour has no field: it is kept as stored)" width={420} height={900}>
            <StoreState setup={d => {
                const route = {
                    ...ROUTES[0],
                    fields: {
                        route_long_name: 'Hauptbahnhof – Alexanderplatz', route_url: 'https://example.com/m1', continuous_pickup: '1', continuous_drop_off: '1',
                        network_id: 'tram', cemv_support: '1', route_sort_order: '4', route_desc: 'Every 10 minutes', route_text_color: 'FFFFFF',
                    },
                };
                d(StopActions.setStops(STOPS));
                d(RouteActions.setRoutes([{ ...route, edit: true }, ...ROUTES.slice(1, 3)]));
                d(tripSlice.actions.setTrips([]));
                d(offerTripsUpdate(null));
                d(openRouteDetail({ mode: 'edit', ...route, routeIndex: 0 }));
            }}>
                <ClickedOnce selector="button[aria-expanded]" delay={300}><UnsavedChangesProvider><RouteContentDetail /></UnsavedChangesProvider></ClickedOnce>
            </StoreState>
        </ScreenState>
    </>,
    'route corners': () => <>
        {CORNERS.map(c => (
            <State key={c.label} label={c.label}><Corner line={c.line} stops={c.stops} /></State>
        ))}
    </>,
};
export default samples;
