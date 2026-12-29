import StopContentDetail from '../../../components/organisms/StopContentDetail';
import UnsavedChangesProvider from '../../../components/organisms/UnsavedChangesProvider';
import { RouteActions, StopActions } from '../../../store/actions';
import { openStopDetail } from '../../../store/slices/appSlice';
import tripSlice from '../../../store/slices/tripSlice';
import type { Stop } from '../../../types';
import type { GalleryGroupSamples } from '../galleryContext';
import type { GalleryDispatch } from '../galleryStore';
import { ClickedOnce, ScreenState, StoreState } from '../Frame';

// ---- mock data -----------------------------------------------------------------------------

const STATION: Stop = { id: { value: 'P01' }, name: { value: 'Alexanderplatz station' }, lat: 52.5219, lng: 13.4132, fields: { location_type: '1' } };
/** A stop with every optional stops.txt field set (as imported) */
const PLATFORM: Stop = {
    id: { value: 'S04' }, name: { value: 'Alexanderplatz' }, lat: 52.5215, lng: 13.4125,
    fields: {
        stop_code: 'ALX4', tts_stop_name: 'Alexander Platz', stop_desc: 'Tram platform, north side', zone_id: 'A',
        stop_url: 'https://example.com/alx', location_type: '0', parent_station: 'P01', stop_timezone: 'Europe/Berlin',
        wheelchair_boarding: '1', level_id: 'L0', platform_code: '4', stop_access: '0',
    },
};

/** The stops, and the panel open on one of them */
const open = (stop: Stop, index: number) => (d: GalleryDispatch) => {
    d(StopActions.setStops([STATION, PLATFORM]));
    d(RouteActions.setRoutes([]));
    d(tripSlice.actions.setTrips([]));
    d(openStopDetail({ mode: 'edit', ...stop, stopIndex: index }));
};

const samples: GalleryGroupSamples = {
    StopContentDetail: () => <>
        <ScreenState label="every optional field as saved or imported, shown again" width={420} height={1000}>
            <StoreState setup={open(PLATFORM, 1)}>
                <ClickedOnce selector="button[aria-expanded]" delay={300}><UnsavedChangesProvider><StopContentDetail /></UnsavedChangesProvider></ClickedOnce>
            </StoreState>
        </ScreenState>
    </>,
};
export default samples;
