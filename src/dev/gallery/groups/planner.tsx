/* eslint-disable react-refresh/only-export-components -- the default export is the group's
   lazy-loaded map of samples, not a component; the gallery needs no fast refresh */
import PlannerSavedNotice from '../../../components/organisms/planner/PlannerSavedNotice';
import ScanProgress from '../../../components/organisms/planner/ScanProgress';
import PlanProgressRow from '../../../components/organisms/planner/PlanProgressRow';
import PlannerAreaPoisStep from '../../../components/organisms/planner/PlannerAreaPoisStep';
import PlannerStepper from '../../../components/organisms/planner/PlannerStepper';
import PlannerStep from '../../../components/organisms/planner/PlannerStep';
import Notice from '../../../components/molecules/Notice';
import { plannerStepStatuses } from '../../../services/planner/plannerSteps';
import { scanFailure } from '../../../services/planner/scanArea';
import { PoiTruncatedError } from '../../../services/poiSearch';
import PlannerAreaStep from '../../../components/organisms/planner/PlannerAreaStep';
import PointPicker from '../../../components/organisms/planner/PointPicker';
import PlannerRouteStep from '../../../components/organisms/planner/PlannerRouteStep';
import RouteReviewPanel from '../../../components/organisms/planner/RouteReviewPanel';
import PlannerSettingsStep from '../../../components/organisms/planner/PlannerSettingsStep';
import PlannerWhySection from '../../../components/organisms/planner/PlannerWhySection';
import PlanStationsButton from '../../../components/organisms/planner/PlanStationsButton';
import PlanStationsLink from '../../../components/organisms/planner/PlanStationsLink';
import RouteLegend from '../../../components/organisms/planner/RouteLegend';
import { setContent, setImportedRoute, setPlannedStations, openPlanner } from '../../../store/slices/appSlice';
import type { CandidateMethod, ImportedRoute, PlannedStation, Point, RouteOption, RouteReview } from '../../../types';
import type { CoverageEntry } from '../../../store/states';
import type { PlanRunResult } from '../../../services/stationPlanRunner';
import { useState, type ComponentProps } from 'react';
import { noop, type GalleryGroupSamples } from '../galleryContext';
import { ClickedOnce, Elapsed, PanelState, ScreenState, State, StoreState } from '../Frame';

// ---- mock data -------------------------------------------------------------------------------

const A: Point = { lat: 52.520008, lng: 13.404954 };
const B: Point = { lat: 52.502114, lng: 13.441062 };
const OPTIONS: RouteOption[] = [
    { path: [A, B], distanceM: 3840, durationS: 610 },
    { path: [A, B], distanceM: 4210, durationS: 655 },
    { path: [A, B], distanceM: 4975, durationS: 702 },
];
const STATIONS: PlannedStation[] = [
    { index: 1, position: A, nearbyPOIs: [{ name: 'Alexanderplatz', category: 'transportation', distance: 85 }, { name: 'Café Einstein', category: 'sustenance', distance: 120 }] },
    { index: 2, position: A, nearbyPOIs: [{ name: 'Humboldt-Gymnasium mit einem sehr langen Namen für die Probe', category: 'education', distance: 210 }] },
    { index: 3, position: B, nearbyPOIs: [] },
];
const COVERAGE: CoverageEntry[] = [
    { category: 'sustenance', total: 142, covered: 131, coverageRate: 92, isPriority: true },
    { category: 'education', total: 38, covered: 29, coverageRate: 76, isPriority: false },
    { category: 'entertainment', total: 9, covered: 0, coverageRate: 0, isPriority: false },
];
/** The parts of a run the section reads (the rest of PlanRunResult is not shown) */
const RUN = {
    method: 'gravity-sa' as CandidateMethod,
    result: {
        route: { source: 'suggested' },
        count: {
            scores: [4.1, 6.9, 8.2, 8.8, 9.0],
            coverages: [0.41, 0.66, 0.79, 0.86, 0.88],
            optimalP: 4,
            diagnostics: { coverageTarget: 0.8, coverageTargetReached: true, noCoverage: false },
        },
        plan: { diagnostics: { seed: 42, objective: 'gravity', methodUsed: 'gravity-sa' } },
    } as unknown as PlanRunResult,
};
const IMPORTED: ImportedRoute = {
    shape: [A, B], realStops: [A, B, A, B, A, B, A, B, A, B, A, B], realStopIds: Array.from({ length: 12 }, (_, i) => `s${i}`),
    pointA: A, pointB: B, city: null, routeId: 'M10', shortName: 'M10', directionId: '0', shapeId: null, shapeSource: 'shapes', sourceName: 'M10 (dir 0)',
};

type ReviewProps = ComponentProps<typeof RouteReviewPanel>;
const REVIEW: ReviewProps = {
    review: 'review', ready: true, options: OPTIONS, selected: 0, viaCount: 0, adjusted: null, loading: false, error: null,
    onSelect: noop, onAccept: noop, onAdjust: noop, onResetAdjust: noop, onEdit: noop, onRetry: noop,
};

/** The review panel with its choice kept here, so the radio buttons respond */
function Review({ label, ...props }: Partial<ReviewProps> & { label: string; review: RouteReview }) {
    const [selected, setSelected] = useState(props.selected ?? 0);
    return (
        <PanelState label={label} padded>
            <RouteReviewPanel {...REVIEW} {...props} selected={selected} onSelect={setSelected} />
        </PanelState>
    );
}

/** The settings step with its values kept here, so typing and the method buttons work */
function Settings({ label, count, method }: { label: string; count: number | null; method: CandidateMethod }) {
    const [value, setValue] = useState(count);
    const [chosen, setChosen] = useState(method);
    return (
        <PanelState label={label} padded>
            <PlannerSettingsStep customStationCount={value} candidateMethod={chosen} onStationCountChange={setValue} onMethodChange={setChosen} />
        </PanelState>
    );
}

const POIS_STEP = {
    pointCount: 4, startedAt: null, counts: [] as { category: string; count: number }[], selected: [] as string[], priority: [] as string[], dark: false,
    onDraw: noop, onScan: noop, onClearCorners: noop, onRedraw: noop, onCancel: noop, onRetry: noop, onSelectedChange: noop, onTogglePriority: noop,
};

const samples: GalleryGroupSamples = {
    PlannerSavedNotice: () => <>
        <PanelState label="17 stations and route (does not hide here; the app hides it after 6 s)">
            <PlannerSavedNotice notice={{ kind: 'stops-and-route', stations: 17 }} onDismiss={noop} autoHide={false} />
            <div className="h-3" />
        </PanelState>
        <PanelState label="17 stations only">
            <PlannerSavedNotice notice={{ kind: 'stops', stations: 17 }} onDismiss={noop} autoHide={false} />
            <div className="h-3" />
        </PanelState>
        <PanelState label="1 station">
            <PlannerSavedNotice notice={{ kind: 'stops', stations: 1 }} onDismiss={noop} autoHide={false} />
            <div className="h-3" />
        </PanelState>
    </>,

    ScanProgress: () => (
        <PanelState label="scanning, elapsed time and cancel">
            <Elapsed seconds={83}>{startedAt => (
                <PlannerStep id="g-scan" title="area & POIs">
                    <ScanProgress label="scanning places" startedAt={startedAt} onCancel={noop} />
                </PlannerStep>
            )}</Elapsed>
        </PanelState>
    ),

    PlanProgressRow: () => (
        <Elapsed seconds={42}>{startedAt => <>
            <PanelState label="walking distances 8/21">
                <PlannerStep id="g-plan-count" title="settings">
                    <PlanProgressRow progress={{ step: 'distances', done: 8, total: 21 }} startedAt={startedAt} onCancel={noop} />
                </PlannerStep>
            </PanelState>
            <PanelState label="a stage with no count (nothing reported yet)">
                <PlannerStep id="g-plan-none" title="settings">
                    <PlanProgressRow progress={null} startedAt={startedAt} onCancel={noop} />
                </PlannerStep>
            </PanelState>
        </>}</Elapsed>
    ),

    PlannerAreaPoisStep: () => <>
        <PanelState label="not drawn yet" padded>
            <PlannerAreaPoisStep {...POIS_STEP} step="pending" loaded={false} status="idle" failure={null} />
        </PanelState>
        <PanelState label="drawing, 2 corners (scan disabled)" padded>
            <PlannerAreaPoisStep {...POIS_STEP} pointCount={2} step="drawing" loaded={false} status="idle" failure={null} />
        </PanelState>
        <Elapsed seconds={12}>{startedAt => (
            <PanelState label="scanning" padded>
                <PlannerAreaPoisStep {...POIS_STEP} startedAt={startedAt} step="drawn" loaded={false} status="loading" failure={null} />
            </PanelState>
        )}</Elapsed>
        <PanelState label="scan error (timed out)">
            <PlannerStep id="g-scan-error" title="area & POIs">
                <PlannerAreaPoisStep {...POIS_STEP} step="drawn" loaded={false} status="error" failure={scanFailure(null, 'timeout')} />
            </PlannerStep>
        </PanelState>
        <PanelState label="too many places (no try again)" padded>
            <PlannerAreaPoisStep {...POIS_STEP} step="drawn" loaded={false} status="error" failure={scanFailure(new PoiTruncatedError(18450, 10000))} />
        </PanelState>
        <PanelState label="cancelled (muted, not an error)" padded>
            <PlannerAreaPoisStep {...POIS_STEP} step="drawn" loaded={false} status="cancelled" failure={scanFailure(null, 'cancelled')} />
        </PanelState>
        <p className="w-full text-xs text-ink-muted">loaded states (all on, some off, priority, zero places, long name): map › POI category selector</p>
    </>,

    PlannerStep: () => (
        <PanelState label="planning error">
            <PlannerStep id="g-plan-error" title="settings">
                <Notice className="mt-2">OSRM returned HTTP 429: Too Many Requests</Notice>
            </PlannerStep>
        </PanelState>
    ),

    PlannerStepper: () => <>
        <PanelState label="at step 1">
            <PlannerStepper statuses={plannerStepStatuses({ areaReady: false, routeReady: false, planned: false })} />
        </PanelState>
        <PanelState label="at step 2">
            <PlannerStepper statuses={plannerStepStatuses({ areaReady: true, routeReady: false, planned: false })} />
        </PanelState>
        <PanelState label="all complete">
            <PlannerStepper statuses={plannerStepStatuses({ areaReady: true, routeReady: true, planned: true })} />
        </PanelState>
    </>,
    PlannerAreaStep: () => <>
        <PanelState label="no corners (both disabled)" padded><PlannerAreaStep pointCount={0} closed={false} onDone={noop} onClear={noop} /></PanelState>
        <PanelState label="2 corners (done disabled)" padded><PlannerAreaStep pointCount={2} closed={false} onDone={noop} onClear={noop} /></PanelState>
        <PanelState label="5 corners" padded><PlannerAreaStep pointCount={5} closed={false} doneLabel="scan" onDone={noop} onClear={noop} /></PanelState>
        <PanelState label="closed" padded><PlannerAreaStep pointCount={5} closed onDone={noop} onClear={noop} /></PanelState>
    </>,

    PointPicker: () => <>
        <PanelState label="not set" padded><PointPicker label="A" point={null} isPicking={false} onPick={noop} /></PanelState>
        <PanelState label="picking on the map" padded><PointPicker label="A" point={null} isPicking onPick={noop} /></PanelState>
        <PanelState label="set" padded><PointPicker label="B" point={B} isPicking={false} onPick={noop} /></PanelState>
    </>,

    PlannerRouteStep: () => <>
        <PanelState label="A set, B not" padded>
            <PlannerRouteStep pointA={A} pointB={null} mode="view" onPickA={noop} onPickB={noop}>
                <RouteReviewPanel {...REVIEW} ready={false} />
            </PlannerRouteStep>
        </PanelState>
        <PanelState label="picking B" padded>
            <PlannerRouteStep pointA={A} pointB={null} mode="pickB" onPickA={noop} onPickB={noop} />
        </PanelState>
        <PanelState label="from a GTFS route (A and B fixed)" padded>
            <PlannerRouteStep pointA={A} pointB={B} mode="view" onPickA={noop} onPickB={noop} routeLocked />
        </PanelState>
    </>,

    RouteReviewPanel: () => <>
        <Review label="finding routes (loading)" review="none" loading options={[]} />
        <Review label="routing error with retry" review="none" error="OSRM returned HTTP 429: Too Many Requests" options={[]} />
        <Review label="choosing among 3 (click a route)" review="review" />
        <Review label="adjusting, 2 via points" review="adjusting" viaCount={2} adjusted={OPTIONS[1]} />
        <Review label="adjusting, re-routing (accept disabled)" review="adjusting" viaCount={1} loading />
        <Review label="accepted" review="accepted" />
        <Review label="accepted, adjusted" review="accepted" viaCount={3} />
        <PanelState label="A or B not set" padded><RouteReviewPanel {...REVIEW} ready={false} /></PanelState>
    </>,

    PlannerSettingsStep: () => <>
        <Settings label="automatic count, Gravity-SA" count={null} method="gravity-sa" />
        <Settings label="12 stations, Grid-SA (reset to auto)" count={12} method="grid-sa" />
    </>,

    PlannerWhySection: () => <>
        <PanelState label="collapsed (default)" padded>
            <PlannerWhySection stations={STATIONS} run={RUN} coverage={COVERAGE} radius={400} onExport={noop} />
        </PanelState>
        <PanelState label="open: run, elbow search, coverage, nearby places (long name)" padded>
            <ClickedOnce selector="button[aria-expanded]">
                <PlannerWhySection stations={STATIONS} run={RUN} coverage={COVERAGE} radius={400} onExport={noop} />
            </ClickedOnce>
        </PanelState>
        <PanelState label="open, after a reload (no run: export disabled)" padded>
            <ClickedOnce selector="button[aria-expanded]">
                <PlannerWhySection stations={STATIONS} run={null} coverage={COVERAGE} radius={400} onExport={noop} />
            </ClickedOnce>
        </PanelState>
    </>,

    PlanStationsButton: () => <>
        <State label="on the Stops tab (lime)">
            <StoreState setup={d => d(setContent('stops'))}><div className="flex justify-end p-4"><PlanStationsButton /></div></StoreState>
        </State>
        <State label="planner open (aria-expanded)">
            <StoreState setup={d => { d(setContent('stops')); d(openPlanner()); }}><div className="flex justify-end p-4"><PlanStationsButton /></div></StoreState>
        </State>
        <State label="other tab: disabled, hint below (hover it)">
            <StoreState setup={d => d(setContent('routes'))}><div className="flex justify-end p-4 pb-12"><PlanStationsButton /></div></StoreState>
        </State>
    </>,

    PlanStationsLink: () => <>
        <PanelState label="plain" padded><PlanStationsLink /></PanelState>
        <PanelState label="alternative, with arrow (empty stop list)" padded><PlanStationsLink alternative arrow /></PanelState>
    </>,

    RouteLegend: () => <>
        <ScreenState label="GTFS route, before planning" width={300} height={170}>
            <StoreState setup={d => d(setImportedRoute(IMPORTED))}><RouteLegend /></StoreState>
        </ScreenState>
        <ScreenState label="GTFS route, 3 model stops" width={300} height={170}>
            <StoreState setup={d => { d(setImportedRoute(IMPORTED)); d(setPlannedStations(STATIONS)); }}><RouteLegend /></StoreState>
        </ScreenState>
    </>,
};
export default samples;
