/* eslint-disable react-refresh/only-export-components -- the default export is the group's
   lazy-loaded map of samples, not a component; the gallery needs no fast refresh */
import AutoCalculateSection from '../../../components/molecules/AutoCalculateSection';
import ExceptionSection from '../../../components/molecules/ExceptionSection';
import { calculateStopTimes } from '../../../services/autoStopTimes';
import type { ExceptionDate, Route } from '../../../types';
import SearchLocation from '../../../components/molecules/SearchLocation';
import RouteShapeWarning from '../../../components/molecules/RouteShapeWarning';
import { UnsavedChangesDialog } from '../../../components/organisms/UnsavedChangesProvider';
import DeleteDialog from '../../../components/organisms/DeleteDialog';
import type { DeleteImpact } from '../../../services/deleteImpact';
import { geoApi, type GeocodingResult } from '../../../services/api';
import { PANEL_WIDTH } from '../../../services/mapFocus';
import { DETAIL_PANEL_FILL, PANEL_FRAME, TOP_CONTROLS_RIGHT } from '../../../theme/styles';
import { useEffect, useRef, useState } from 'react';
import { noop, type GalleryGroupSamples } from '../galleryContext';
import { DialogPanelState, PanelState, ScreenState, State, StoreState } from '../Frame';
import { openPlanner } from '../../../store/slices/appSlice';

/** The real message for a start time that is not a time (the check runs before the route is needed) */
function startTimeError(startTime: string): string {
    try {
        calculateStopTimes([], { id: { value: 'R1' }, stopIds: [], path: [] } as Pick<Route, 'id' | 'stopIds' | 'path'>, { startTime, speedKph: 40, dwellSeconds: 30 });
        return '';
    } catch (err) {
        return (err as Error).message;
    }
}

// ---- map search ----------------------------------------------------------------------------

/**
 * The search provider, stubbed (the gallery makes no API calls): a query with
 * "zzz" finds nothing, one with "fail" fails as an unreachable server does,
 * anything else finds three places
 */
geoApi.geocode = async (q: string): Promise<GeocodingResult[]> => {
    await new Promise(resolve => setTimeout(resolve, 250));
    if (/fail/i.test(q)) throw new TypeError('Failed to fetch');
    if (/zzz/i.test(q)) return [];
    return [
        { place_id: 1, display_name: `${q}platz, Mitte, Berlin, 10178, Deutschland`, lat: '52.5219', lon: '13.4132' },
        { place_id: 2, display_name: `${q} Hauptbahnhof, Europaplatz, Moabit, Berlin, 10557, Deutschland`, lat: '52.5251', lon: '13.3694' },
        { place_id: 3, display_name: `${q}straße, Friedrichshain, Berlin, 10243, Deutschland`, lat: '52.5155', lon: '13.4420' },
    ] as unknown as GeocodingResult[];
};

/** Stands in for the Mapbox map: choosing a result moves it, which does nothing here */
const FAKE_MAP = { fitBounds: noop, flyTo: noop } as unknown as mapboxgl.Map;

type SearchStep = { label: string; query?: string; open: boolean; panel?: boolean };
const SEARCH_STATES: SearchStep[] = [
    { label: 'closed', open: false },
    { label: 'open, empty (focused)', open: true },
    { label: 'typing with results', open: true, query: 'Alexander' },
    { label: 'no results', open: true, query: 'zzzqx' },
    { label: 'search failed', open: true, query: 'fail' },
    { label: 'with the right panel open', open: true, query: 'Alexander', panel: true },
];

/** Puts the search in a state as a user would: opens it, types, presses Enter */
function SearchScript({ step }: { step: SearchStep }) {
    const ref = useRef<HTMLDivElement>(null);
    const done = useRef(false);
    useEffect(() => {
        if (done.current) return;
        done.current = true;
        const root = ref.current!;
        if (!step.open) return;
        root.querySelector<HTMLButtonElement>('button[aria-expanded]')!.click();
        if (!step.query) return;
        setTimeout(() => {
            const input = root.querySelector('input')!;
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, step.query);
            input.dispatchEvent(new Event('input', { bubbles: true }));
            input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        }, 50);
    }, [step]);
    return (
        <div ref={ref} className={`absolute top-3 z-[1000] flex items-start gap-3 ${TOP_CONTROLS_RIGHT[step.panel ? 'open' : 'closed']}`}>
            <SearchLocation map={FAKE_MAP} />
        </div>
    );
}

/** One state at a time (as in the app, only one map popover is ever open), on a map-sized box */
function SearchStates() {
    const [index, setIndex] = useState(0);
    const step = SEARCH_STATES[index];
    return (
        <State label="pick a state (it is reached by clicking and typing, as a user would)">
            <div className="mb-2 flex flex-wrap gap-1.5" role="group" aria-label="search states">
                {SEARCH_STATES.map((s, i) => (
                    <button key={s.label} type="button" data-state={i} onClick={() => setIndex(i)}
                        className={`rounded-md border border-line px-2 py-1 font-mono text-xs ${i === index ? 'bg-nav-selected text-nav-selected-ink' : 'text-ink'}`}>
                        {s.label}
                    </button>
                ))}
            </div>
            <ScreenState label={step.label} width={900} height={440}>
                {/* the map: a plain backdrop with a stand-in marker, to show what the results sit above */}
                <div className="absolute inset-0 bg-[#e8e4dc] dark:bg-[#2e2e2e]">
                    {/* Mapbox's stylesheet makes .mapboxgl-map relative: it fills this box instead */}
                    <div className="mapboxgl-map h-full w-full">
                        <div className="absolute top-[64px] right-[120px] z-[2] size-5 rounded-full border-2 border-white bg-stop-gravity" />
                    </div>
                </div>
                {step.panel && (
                    <div style={{ width: PANEL_WIDTH.right }} className={`absolute top-2.5 right-2.5 bottom-2.5 z-[1001] p-4 text-sm text-ink ${PANEL_FRAME} ${DETAIL_PANEL_FILL}`}>
                        right panel (stand-in)
                    </div>
                )}
                {/* a right panel open in the store too (the planner), so the search knows its room */}
                <StoreState key={index} setup={step.panel ? dispatch => dispatch(openPlanner()) : undefined}>
                    <SearchScript step={step} />
                </StoreState>
            </ScreenState>
        </State>
    );
}

// ---- exception dates ------------------------------------------------------------------------

/** A Mon-Fri calendar for all of 2026 (days Sunday first) */
const WEEKDAY_CALENDAR = { days: [0, 1, 1, 1, 1, 1, 0], startDate: '2026-01-01', endDate: '2026-12-31' };
const exceptionRow = (id: string, date: string, type: string): ExceptionDate => ({ id: { value: id }, date: { value: date }, type: { value: type } });

/** The section with its rows in local state, so the radios, add and remove work as in the panel */
function ExceptionStates({ initial }: { initial: ExceptionDate[] }) {
    const [rows, setRows] = useState(initial);
    const change = (id: string, key: 'date' | 'type', value: string) =>
        setRows(rows.map(row => row.id.value === id ? { ...row, [key]: { value } } : row));
    return (
        <ExceptionSection
            exceptions={rows}
            calendar={WEEKDAY_CALENDAR}
            touchedIds={new Set()}
            onAddException={() => setRows([...rows, exceptionRow(String(Date.now()), '', '')])}
            onRemoveException={id => setRows(rows.filter(row => row.id.value !== id))}
            onDateChange={(id, date) => change(id, 'date', date)}
            onTypeChange={(id, type) => change(id, 'type', type)}
        />
    );
}

/** A delete dialog as a detail panel opens it (the impact the panel worked out) */
const deleteState = (impact: Partial<DeleteImpact>, busy = false) => ({
    isOpen: true, busy, error: null, impact: { blockingTrips: [], routesUpdated: [], routesDeleted: [], ...impact },
});
/** The dialogs' narrowest room: a 260 px panel, where the answers wrap */
const NARROW = 260;
/** The page, as "save your changes?" covers it in the app (the dialog at its widest) */
const PAGE = 520;

const samples: GalleryGroupSamples = {
    AutoCalculateSection: () => <>
        <DialogPanelState label="fill in times: the trip has times">
            <AutoCalculateSection hasTimes stopCount={12} onCalculate={noop} initial={{}} />
        </DialogPanelState>
        <DialogPanelState label="no existing times">
            <AutoCalculateSection hasTimes={false} stopCount={12} onCalculate={noop} initial={{}} />
        </DialogPanelState>
        <DialogPanelState label="with a validation error">
            <AutoCalculateSection hasTimes stopCount={12} onCalculate={noop} initial={{ startTime: '8 am', error: startTimeError('8 am') }} />
        </DialogPanelState>
    </>,
    ExceptionSection: () => <>
        <PanelState label="no dates" padded>
            <ExceptionStates initial={[]} />
        </PanelState>
        <PanelState label="one date (a Mon-Fri calendar for 2026)" padded>
            <ExceptionStates initial={[exceptionRow('a', '2026-12-25', '2')]} />
        </PanelState>
        <PanelState label="three dates: a no-change note and a duplicate" padded>
            <ExceptionStates initial={[
                exceptionRow('a', '2026-05-01', '2'),
                exceptionRow('b', '2026-05-03', '2'),
                exceptionRow('c', '2026-05-01', '1'),
            ]} />
        </PanelState>
    </>,
    ConfirmDialog: () => <>
        <DialogPanelState label="save your changes?: an edited stop (focus starts on save)" width={PAGE} height={300}>
            <UnsavedChangesDialog contained pending={{ kind: 'stop', name: 'Siam Square' }} saving={false} onSave={noop} onDiscard={noop} onKeepEditing={noop} />
        </DialogPanelState>
        <DialogPanelState label="a new trip" width={PAGE} height={300}>
            <UnsavedChangesDialog contained pending={{ kind: 'trip', name: null }} saving={false} onSave={noop} onDiscard={noop} onKeepEditing={noop} />
        </DialogPanelState>
        <DialogPanelState label="saving… (every answer waits)" width={PAGE} height={300}>
            <UnsavedChangesDialog contained pending={{ kind: 'calendar', name: 'weekday' }} saving onSave={noop} onDiscard={noop} onKeepEditing={noop} />
        </DialogPanelState>
        <DialogPanelState label="narrow: the answers wrap" width={NARROW} height={340}>
            <UnsavedChangesDialog contained pending={{ kind: 'route', name: 'Sukhumvit Line' }} saving={false} onSave={noop} onDiscard={noop} onKeepEditing={noop} />
        </DialogPanelState>
        <DialogPanelState label="delete: cancel (focused) and a solid delete" height={380}>
            <DeleteDialog contained itemLabel="stop station_003 (Siam)" state={deleteState({ routesUpdated: ['R1', 'R4'] })} onConfirm={noop} onCancel={noop} />
        </DialogPanelState>
        <DialogPanelState label="delete a calendar no trips use" height={300}>
            <DeleteDialog contained tripCount itemLabel="calendar winter" state={deleteState({})} onConfirm={noop} onCancel={noop} />
        </DialogPanelState>
        <DialogPanelState label="can't delete: used by trips" height={360}>
            <DeleteDialog contained tripCount itemLabel="calendar weekday" state={deleteState({ blockingTrips: ['T1', 'T2', 'T3'] })} onConfirm={noop} onCancel={noop} />
        </DialogPanelState>
        <DialogPanelState label="narrow delete, deleting…" width={NARROW} height={340}>
            <DeleteDialog contained itemLabel="route R1 (Sukhumvit)" state={deleteState({}, true)} onConfirm={noop} onCancel={noop} />
        </DialogPanelState>
    </>,
    SearchLocation: () => <SearchStates />,
    RouteShapeWarning: () => <>
        <PanelState label="one segment couldn't be routed: a neutral note (no border, no icon), saving stays allowed" padded>
            <RouteShapeWarning segments={[{ from: 'station_003', to: 'station_004' }]} routing={false} onRetry={noop} />
        </PanelState>
        <PanelState label="two segments, retrying" padded>
            <RouteShapeWarning segments={[{ from: 'station_003', to: 'station_004' }, { from: 'station_007', to: 'station_008', route: 'R2' }]} routing onRetry={noop} />
        </PanelState>
    </>,
};
export default samples;
