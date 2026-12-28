/* eslint-disable react-refresh/only-export-components -- the default export is the group's
   lazy-loaded map of samples, not a component; the gallery needs no fast refresh */
import CalendarContent from '../../../components/templates/CalendarContent';
import CalendarContentDetail from '../../../components/organisms/CalendarContentDetail';
import UnsavedChangesProvider from '../../../components/organisms/UnsavedChangesProvider';
import { openCalendarDetail } from '../../../store/slices/appSlice';
import calendarSlice from '../../../store/slices/calendarSlice';
import tripSlice from '../../../store/slices/tripSlice';
import type { Calendar, Trip } from '../../../types';
import type { GalleryGroupSamples } from '../galleryContext';
import type { GalleryDispatch } from '../galleryStore';
import { ClickedOnce, LeftPanelState, ScreenState, StoreState } from '../Frame';

// ---- mock data -----------------------------------------------------------------------------
// "ended" and "starts later" are worked out from today's date: these are years apart from it

const year = new Date().getFullYear();
const cal = (id: string, start: string, end: string, days: boolean[], exceptions: Calendar['exceptions'] = []): Calendar => ({
    id: { value: id }, startDate: { value: start }, endDate: { value: end }, days: days as Calendar['days'],
    exception: exceptions.length, exceptions,
});
const WEEKDAYS = [false, true, true, true, true, true, false];
const CALENDARS = [
    // One year, a trip (its exception date isn't counted in the list)
    cal('weekday', `${year}-01-15`, `${year}-12-31`, WEEKDAYS, [{ id: { value: 'e1' }, date: { value: `${year}-03-02` }, type: { value: '2' } }]),
    // Two years, ended, two trips
    cal('winter', `${year - 2}-12-15`, `${year - 1}-01-15`, [true, false, false, false, false, false, true]),
    // Starts later, no trips
    cal('summer_next', `${year + 1}-06-01`, `${year + 1}-08-31`, [true, true, true, true, true, true, true]),
    // A long id
    cal('service_school_holidays_and_public_holidays_only', `${year}-01-01`, `${year + 1}-12-31`, [false, false, false, false, false, true, true], [
        { id: { value: 'e2' }, date: { value: `${year}-04-13` }, type: { value: '1' } },
        { id: { value: 'e3' }, date: { value: `${year}-04-14` }, type: { value: '1' } },
    ]),
];
const trip = (id: string, serviceId: string): Trip => ({ id: { value: id }, routeId: 'R1', serviceId, stopTimes: [] });
const TRIPS = [trip('t1', 'weekday'), trip('t2', 'winter'), trip('t3', 'winter')];

const fill = (calendars: Calendar[] = CALENDARS) => (d: GalleryDispatch) => {
    d(calendarSlice.actions.setCalendar(calendars));
    d(tripSlice.actions.setTrips(TRIPS));
};
const open = (index: number) => (d: GalleryDispatch) => {
    fill()(d);
    d(openCalendarDetail({ mode: 'edit', ...CALENDARS[index], calendarIndex: index }));
};

function Panel({ label, setup, height = 760, click }: { label: string; setup: (d: GalleryDispatch) => void; height?: number; click?: string }) {
    const panel = <UnsavedChangesProvider><CalendarContentDetail /></UnsavedChangesProvider>;
    return (
        <ScreenState label={label} width={420} height={height}>
            <StoreState setup={setup}>{click ? <ClickedOnce selector={click}>{panel}</ClickedOnce> : panel}</StoreState>
        </ScreenState>
    );
}

// ---- samples -------------------------------------------------------------------------------

const samples: GalleryGroupSamples = {
    CalendarContent: () => <>
        <LeftPanelState label="id with ended (danger) or starts later (muted) on the right; dates with trips on the right; both years when they differ; a long id" setup={fill()}>
            <CalendarContent />
        </LeftPanelState>
        <LeftPanelState label="empty" setup={fill([])}>
            <CalendarContent />
        </LeftPanelState>
    </>,

    CalendarContentDetail: () => <>
        <Panel label="weekdays: a check on each selected day; weekdays / weekend / every day under them (Tab: focus ring)" setup={open(0)} />
        <Panel label="ended: a neutral note (saving stays allowed)" setup={open(1)} />
        <Panel label="delete: says how many trips use it (the dialog covers the page, as in the app; with none: No trips use it.)" setup={open(1)} height={560} click='[aria-label="delete calendar winter"]' />
    </>,
};
export default samples;
