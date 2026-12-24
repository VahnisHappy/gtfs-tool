import { useSelector } from 'react-redux';
import type { RootState } from '../../../store';
import { useEditorNavigation } from '../../../hooks/editorNavigation';
import { PLANNER_AVAILABLE } from '../../../config/studyCondition';
import Tooltip from '../../atoms/Tooltip';
import { MAP_CONTROL, MAP_CONTROL_SHAPE } from '../../../theme/styles';

const LABEL = 'plan stations';
const DISABLED_HINT = 'Available on the Stops tab';
// Ink on the plan button (the brief), the focus colour on its disabled form
const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1';

export type PlanStationsButtonProps = {
    /** Icon only (narrow windows); the label stays its accessible name and shows as a tooltip */
    compact?: boolean;
};

export default function PlanStationsButton({ compact = false }: PlanStationsButtonProps) {
    const onStopsTab = useSelector((state: RootState) => state.appState.content === 'stops');
    const plannerOpen = useSelector((state: RootState) => state.appState.isPolygonPanelOpen);
    const { openPlanner } = useEditorNavigation();

    if (!PLANNER_AVAILABLE) return null;

    const disabled = !onStopsTab;
    return (
        <Tooltip id="plan-stations-hint" text={disabled ? DISABLED_HINT : LABEL} show={disabled || compact} placement="below-end">
            <button
                type="button"
                aria-disabled={disabled}
                aria-describedby={disabled ? 'plan-stations-hint' : undefined}
                aria-expanded={onStopsTab ? plannerOpen : undefined}
                onClick={() => { if (!disabled) openPlanner(); }}
                // The top controls' shape (MAP_CONTROL_SHAPE). Enabled: the primary map action, in lime
                // with primary text, icon and a 1.5 px border (6.3:1, 5.7:1 on hover). Disabled: plain glass, dashed and
                // muted, so it can't be mistaken for the action
                className={`flex shrink-0 items-center justify-center gap-1.5 text-sm font-medium transition-colors ${compact ? 'w-9.5' : 'px-3'} ${focusRing} ${
                    disabled
                        ? `${MAP_CONTROL} cursor-not-allowed border-dashed text-ink-muted focus-visible:ring-focus`
                        : `${MAP_CONTROL_SHAPE} border-[1.5px] border-plan-ink bg-plan text-plan-ink hover:bg-plan-hover focus-visible:ring-ink`
                }`}
            >
                <svg aria-hidden="true" className="size-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <polygon points="12,2 22,8.5 18,21 6,21 2,8.5" strokeLinejoin="round" />
                </svg>
                <span className={compact ? 'sr-only' : undefined}>{LABEL}</span>
            </button>
        </Tooltip>
    );
}
