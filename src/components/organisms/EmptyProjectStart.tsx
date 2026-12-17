import { useState } from 'react';
import { useSelector } from 'react-redux';
import type { RootState } from '../../store';
import { isAnyDetailOpen } from '../../store/slices/appSlice';
import { useEditorNavigation } from '../../hooks/editorNavigation';
import { useStartNewStop } from '../../hooks/useStartNewStop';
import { PLANNER_AVAILABLE } from '../../config/studyCondition';
import { showStartScreen } from '../../services/startScreen';
import { DETAIL_PANEL_FILL, PANEL_FRAME } from '../atoms/glass';

const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-accent-edge';
const choiceClass = `flex w-full flex-col items-start gap-0.5 rounded-lg border border-glass-rule px-4 py-3 text-left transition-colors hover:border-primary hover:bg-panel-hover ${focusRing}`;

/**
 * The start screen of a project without stops: a card over the map offering
 * to place stops by hand or to have stations suggested from POIs (not in the
 * Manual study condition). Choosing either, or dismissing it, hides it; so
 * does the project's first stop.
 */
export default function EmptyProjectStart() {
    const activeAgencyId = useSelector((state: RootState) => state.agencyState.activeAgencyId);
    // Only a successful load can tell that there are no stops
    const loadedAgencyId = useSelector(({ loadState: { stops } }: RootState) => (stops.status === 'loaded' ? stops.agencyId : null));
    const stopCount = useSelector((state: RootState) => state.stopState.data.length);
    const rightPanelOpen = useSelector((state: RootState) => isAnyDetailOpen(state.appState) || state.appState.isPolygonPanelOpen);
    const mapMode = useSelector((state: RootState) => state.appState.mode);
    const [dismissedFor, setDismissedFor] = useState<string | null>(null);
    const { switchTab, openPlanner } = useEditorNavigation();
    const startNewStop = useStartNewStop();

    if (!showStartScreen({ activeAgencyId, loadedAgencyId, stopCount, dismissedFor, rightPanelOpen, mapMode })) return null;

    const dismiss = () => setDismissedFor(activeAgencyId);
    const placeManually = () => {
        dismiss();
        switchTab('stops', startNewStop);
    };
    const suggestFromPOIs = () => {
        dismiss();
        switchTab('stops', openPlanner);
    };

    return (
        // Centred in the map area right of the editor panel (12 + 320 + 12 px)
        <div className="pointer-events-none absolute inset-y-0 left-[344px] right-0 z-30 flex items-center justify-center p-6">
            <section
                aria-labelledby="start-screen-title"
                className={`pointer-events-auto relative w-full max-w-sm p-5 ${PANEL_FRAME} ${DETAIL_PANEL_FILL}`}
            >
                <button
                    type="button"
                    onClick={dismiss}
                    aria-label="Dismiss the start screen"
                    className={`absolute right-3 top-3 rounded text-ink-muted hover:text-ink ${focusRing}`}
                >
                    <svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" width="18" height="18" fill="currentColor" viewBox="0 0 256 256"><path d="M205.66,194.34a8,8,0,0,1-11.32,11.32L128,139.31,61.66,205.66a8,8,0,0,1-11.32-11.32L116.69,128,50.34,61.66A8,8,0,0,1,61.66,50.34L128,116.69l66.34-66.35a8,8,0,0,1,11.32,11.32L139.31,128Z"></path></svg>
                </button>
                <h2 id="start-screen-title" className="pr-6 text-lg font-semibold text-ink">This project has no stops yet</h2>
                <p className="mt-1 mb-4 text-sm">How would you like to start?</p>
                <div className="space-y-2">
                    <button type="button" onClick={placeManually} className={choiceClass}>
                        <span className="text-sm font-semibold text-ink">Place stops manually</span>
                        <span className="text-xs text-ink-muted">Click the map to add each stop.</span>
                    </button>
                    {PLANNER_AVAILABLE && (
                        <button type="button" onClick={suggestFromPOIs} className={choiceClass}>
                            <span className="text-sm font-semibold text-ink">Suggest stations from POIs</span>
                            <span className="text-xs text-ink-muted">Draw an area; stations are planned around its points of interest.</span>
                        </button>
                    )}
                </div>
            </section>
        </div>
    );
}
