import PlannerSavedNotice from '../../../components/organisms/planner/PlannerSavedNotice';
import ScanProgress from '../../../components/organisms/planner/ScanProgress';
import PlanProgressRow from '../../../components/organisms/planner/PlanProgressRow';
import PlannerAreaPoisStep from '../../../components/organisms/planner/PlannerAreaPoisStep';
import PlannerStepper from '../../../components/organisms/planner/PlannerStepper';
import PlannerStep from '../../../components/organisms/planner/PlannerStep';
import Notice from '../../../components/molecules/Notice';
import { plannerStepStatuses } from '../../../services/planner/plannerSteps';
import { scanFailure } from '../../../services/planner/scanArea';
import { noop, type GalleryGroupSamples } from '../galleryContext';
import { Elapsed, PanelState } from '../Frame';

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

    PlannerAreaPoisStep: () => (
        <PanelState label="scan error (timed out)">
            <PlannerStep id="g-scan-error" title="area & POIs">
                <PlannerAreaPoisStep
                    step="drawn" pointCount={4} loaded={false} status="error" failure={scanFailure(null, 'timeout')} startedAt={null}
                    counts={[]} selected={[]} priority={[]} dark={false}
                    onDraw={noop} onScan={noop} onClearCorners={noop} onRedraw={noop} onCancel={noop} onRetry={noop}
                    onSelectedChange={noop} onTogglePriority={noop}
                />
            </PlannerStep>
        </PanelState>
    ),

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
};
export default samples;
