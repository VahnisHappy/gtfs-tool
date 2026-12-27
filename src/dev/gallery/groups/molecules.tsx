/* eslint-disable react-refresh/only-export-components -- the default export is the group's
   lazy-loaded map of samples, not a component; the gallery needs no fast refresh */
import AutoCalculateSection from '../../../components/molecules/AutoCalculateSection';
import { calculateStopTimes } from '../../../services/autoStopTimes';
import type { Route } from '../../../types';
import SearchLocation from '../../../components/molecules/SearchLocation';
import { geoApi, type GeocodingResult } from '../../../services/api';
import { PANEL_WIDTH } from '../../../services/mapFocus';
import { DETAIL_PANEL_FILL, PANEL_FRAME, TOP_CONTROLS_RIGHT } from '../../../theme/styles';
import { useEffect, useRef, useState } from 'react';
import { noop, type GalleryGroupSamples } from '../galleryContext';
import { DialogPanelState, ScreenState, State, StoreState } from '../Frame';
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
    SearchLocation: () => <SearchStates />,
};
export default samples;
