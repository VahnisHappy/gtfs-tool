/**
 * Development only: UI states of the station planner (without running a plan)
 * and of the editor's dialogs. Opened at #/dev/ui-states (main.tsx mounts it before the router and
 * auth, only when import.meta.env.DEV, so it is not in the production build).
 *
 * Every state renders the REAL component with fixed props: edit the
 * component, and the app and this page both change. No store, no API calls.
 */
import { useState, type ReactNode } from 'react';
import { ModalHost } from '../components/atoms/modalHost';
import AutoCalculateSection from '../components/molecules/AutoCalculateSection';
import { calculateStopTimes } from '../services/autoStopTimes';
import type { Route } from '../types';
import useDarkClass from '../hooks/useDarkClass';
import { DETAIL_PANEL_FILL, PANEL_FRAME } from '../theme/styles';
import PlannerSavedNotice from '../components/organisms/planner/PlannerSavedNotice';
import ScanProgress from '../components/organisms/planner/ScanProgress';
import PlanProgressRow from '../components/organisms/planner/PlanProgressRow';
import PlannerAreaPoisStep from '../components/organisms/planner/PlannerAreaPoisStep';
import Notice from '../components/molecules/Notice';
import PlannerStepper from '../components/organisms/planner/PlannerStepper';
import PlannerStep from '../components/organisms/planner/PlannerStep';
import { plannerStepStatuses } from '../services/planner/plannerSteps';
import { scanFailure } from '../services/planner/scanArea';

const noop = () => {};

/** The real message for a start time that is not a time (the check runs before the route is needed) */
function startTimeError(startTime: string): string {
    try {
        calculateStopTimes([], { id: { value: 'R1' }, stopIds: [], path: [] } as Pick<Route, 'id' | 'stopIds' | 'path'>, { startTime, speedKph: 40, dwellSeconds: 30 });
        return '';
    } catch (err) {
        return (err as Error).message;
    }
}

/** A state that opens a dialog over its panel: the panel is as tall as the trip panel's dialog needs, and hosts it (Modal `contained`) */
function PanelState({ label, children }: { label: string, children: ReactNode }) {
    const [host, setHost] = useState<HTMLElement | null>(null);
    return (
        <figure className="m-0">
            <figcaption className="mb-1.5 font-mono text-xs text-ink-muted">{label}</figcaption>
            <div ref={setHost} className={`relative h-[600px] w-[338px] p-4 ${PANEL_FRAME} ${DETAIL_PANEL_FILL}`}>
                <ModalHost.Provider value={host}>{children}</ModalHost.Provider>
            </div>
        </figure>
    );
}

/** One state: its label above a panel as wide as the planner (RightPanel: 338 px), on the same glass */
function State({ label, children }: { label: string, children: ReactNode }) {
    return (
        <figure className="m-0">
            <figcaption className="mb-1.5 font-mono text-xs text-ink-muted">{label}</figcaption>
            <div className={`w-[338px] overflow-hidden ${PANEL_FRAME} ${DETAIL_PANEL_FILL}`}>{children}</div>
        </figure>
    );
}

function Group({ title, children }: { title: string, children: ReactNode }) {
    return (
        <section className="mb-10">
            <h2 className="mb-3 text-sm font-semibold text-ink">{title}</h2>
            <div className="flex flex-wrap items-start gap-6">{children}</div>
        </section>
    );
}

export default function UiStatesPreview() {
    const [dark, setDark] = useState(false);
    useDarkClass(dark);
    // Fixed start times: the elapsed time counts up from 1:23 and 0:42
    const [scanStart] = useState(() => Date.now() - 83_000);
    const [planStart] = useState(() => Date.now() - 42_000);

    return (
        // A map-like backdrop behind the glass (the light and dark map styles' land colour)
        <div className="min-h-screen bg-[#eceae6] p-8 text-ink dark:bg-[#2b2b2b]">
            <header className="mb-8 flex items-center gap-4">
                <h1 className="text-lg font-bold text-ink">ui states (dev)</h1>
                <div role="group" aria-label="theme" className="flex overflow-hidden rounded-md border border-line">
                    {(['light', 'dark'] as const).map(theme => (
                        <button
                            key={theme}
                            type="button"
                            aria-pressed={dark === (theme === 'dark')}
                            onClick={() => setDark(theme === 'dark')}
                            className={`px-3 py-1 text-sm ${dark === (theme === 'dark') ? 'bg-primary text-white' : 'bg-panel-solid text-ink'}`}
                        >
                            {theme}
                        </button>
                    ))}
                </div>
            </header>

            <Group title="saved notice (does not hide here; the app hides it after 6 s)">
                <State label="17 stations and route">
                    <PlannerSavedNotice notice={{ kind: 'stops-and-route', stations: 17 }} onDismiss={noop} autoHide={false} />
                    <div className="h-3" />
                </State>
                <State label="17 stations only">
                    <PlannerSavedNotice notice={{ kind: 'stops', stations: 17 }} onDismiss={noop} autoHide={false} />
                    <div className="h-3" />
                </State>
                <State label="1 station">
                    <PlannerSavedNotice notice={{ kind: 'stops', stations: 1 }} onDismiss={noop} autoHide={false} />
                    <div className="h-3" />
                </State>
            </Group>

            <Group title="scanning places">
                <State label="scanning, elapsed time and cancel">
                    <PlannerStep id="preview-scan" title="area & POIs">
                        <ScanProgress label="scanning places" startedAt={scanStart} onCancel={noop} />
                    </PlannerStep>
                </State>
            </Group>

            <Group title="planning">
                <State label="walking distances 8/21">
                    <PlannerStep id="preview-plan-count" title="settings">
                        <PlanProgressRow progress={{ step: 'distances', done: 8, total: 21 }} startedAt={planStart} onCancel={noop} />
                    </PlannerStep>
                </State>
                <State label="a stage with no count (nothing reported yet)">
                    <PlannerStep id="preview-plan-none" title="settings">
                        <PlanProgressRow progress={null} startedAt={planStart} onCancel={noop} />
                    </PlannerStep>
                </State>
            </Group>

            <Group title="errors">
                <State label="scan error (timed out)">
                    <PlannerStep id="preview-scan-error" title="area & POIs">
                        <PlannerAreaPoisStep
                            step="drawn" pointCount={4} loaded={false} status="error" failure={scanFailure(null, 'timeout')} startedAt={null}
                            counts={[]} selected={[]} priority={[]} dark={false}
                            onDraw={noop} onScan={noop} onClearCorners={noop} onRedraw={noop} onCancel={noop} onRetry={noop}
                            onSelectedChange={noop} onTogglePriority={noop}
                        />
                    </PlannerStep>
                </State>
                <State label="planning error">
                    <PlannerStep id="preview-plan-error" title="settings">
                        <Notice className="mt-2">OSRM returned HTTP 429: Too Many Requests</Notice>
                    </PlannerStep>
                </State>
            </Group>

            <Group title="step bar">
                <State label="at step 1">
                    <PlannerStepper statuses={plannerStepStatuses({ areaReady: false, routeReady: false, planned: false })} />
                </State>
                <State label="at step 2">
                    <PlannerStepper statuses={plannerStepStatuses({ areaReady: true, routeReady: false, planned: false })} />
                </State>
                <State label="all complete">
                    <PlannerStepper statuses={plannerStepStatuses({ areaReady: true, routeReady: true, planned: true })} />
                </State>
            </Group>

            <Group title="trip: fill in times">
                <PanelState label="normal (the trip has times)">
                    <AutoCalculateSection hasTimes stopCount={12} onCalculate={noop} initial={{}} />
                </PanelState>
                <PanelState label="no existing times">
                    <AutoCalculateSection hasTimes={false} stopCount={12} onCalculate={noop} initial={{}} />
                </PanelState>
                <PanelState label="with a validation error">
                    <AutoCalculateSection hasTimes stopCount={12} onCalculate={noop} initial={{ startTime: '8 am', error: startTimeError('8 am') }} />
                </PanelState>
            </Group>
        </div>
    );
}
