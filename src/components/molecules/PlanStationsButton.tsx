import { useSelector } from 'react-redux';
import type { RootState } from '../../store';
import { useEditorNavigation } from '../../hooks/editorNavigation';
import { PLANNER_AVAILABLE } from '../../config/studyCondition';
import Tooltip from '../atoms/Tooltip';
import { GLASS_FILL, GLASS_FRAME } from '../atoms/glass';

const DISABLED_HINT = 'Available on the Stops tab';
const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-edge';

/**
 * "Plan stations", the primary action among the map's top-right controls
 * (orange, unlike the glass search button): opens the station planner. Only
 * on the stops tab; elsewhere it stays visible but disabled (focusable, with a
 * tooltip saying where it works). Not rendered at all in the Manual study
 * condition.
 */
export default function PlanStationsButton() {
    const onStopsTab = useSelector((state: RootState) => state.appState.content === 'stops');
    const plannerOpen = useSelector((state: RootState) => state.appState.isPolygonPanelOpen);
    const { openPlanner } = useEditorNavigation();

    if (!PLANNER_AVAILABLE) return null;

    const disabled = !onStopsTab;
    return (
        <Tooltip id="plan-stations-hint" text={DISABLED_HINT} show={disabled} placement="below-end">
            <button
                type="button"
                aria-disabled={disabled}
                aria-describedby={disabled ? 'plan-stations-hint' : undefined}
                aria-expanded={onStopsTab ? plannerOpen : undefined}
                onClick={() => { if (!disabled) openPlanner(); }}
                // Enabled: the primary map action, in the planner's orange (dark text: 6.7:1, 5.6:1 on hover).
                // Disabled: plain glass, dashed and muted, so it can't be mistaken for the action
                className={`flex h-[31px] items-center gap-1.5 px-3 text-sm font-semibold transition-colors ${focusRing} ${
                    disabled
                        ? `${GLASS_FRAME} ${GLASS_FILL} cursor-not-allowed border-dashed text-ink-muted`
                        : 'rounded-xl border border-plan-accent-hover bg-plan-accent text-plan-accent-ink shadow-lg hover:bg-plan-accent-hover'
                }`}
            >
                <svg aria-hidden="true" className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <polygon points="12,2 22,8.5 18,21 6,21 2,8.5" strokeLinejoin="round" />
                </svg>
                Plan stations
            </button>
        </Tooltip>
    );
}
