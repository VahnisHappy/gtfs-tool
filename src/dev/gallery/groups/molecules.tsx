import AutoCalculateSection from '../../../components/molecules/AutoCalculateSection';
import { calculateStopTimes } from '../../../services/autoStopTimes';
import type { Route } from '../../../types';
import { noop, type GalleryGroupSamples } from '../galleryContext';
import { DialogPanelState } from '../Frame';

/** The real message for a start time that is not a time (the check runs before the route is needed) */
function startTimeError(startTime: string): string {
    try {
        calculateStopTimes([], { id: { value: 'R1' }, stopIds: [], path: [] } as Pick<Route, 'id' | 'stopIds' | 'path'>, { startTime, speedKph: 40, dwellSeconds: 30 });
        return '';
    } catch (err) {
        return (err as Error).message;
    }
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
};
export default samples;
