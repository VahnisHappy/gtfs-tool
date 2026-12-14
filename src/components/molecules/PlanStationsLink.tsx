import { useEditorNavigation } from '../../hooks/editorNavigation';
import { PLANNER_AVAILABLE } from '../../config/studyCondition';

export type PlanStationsLinkProps = {
    /** "or " before the label (the empty stop list offers it as the alternative to "new stop") */
    alternative?: boolean;
    /** An arrow after the label */
    arrow?: boolean;
};

/**
 * A secondary "Plan stations from POIs" link on the stops tab: opens the
 * station planner, like the map's "Plan stations" button. Not rendered in the
 * Manual study condition.
 */
export default function PlanStationsLink({ alternative = false, arrow = false }: PlanStationsLinkProps) {
    const { openPlanner } = useEditorNavigation();
    if (!PLANNER_AVAILABLE) return null;

    return (
        <button
            type="button"
            onClick={openPlanner}
            className="rounded text-xs font-medium text-primary-ink underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-edge"
        >
            {alternative ? 'or ' : ''}Plan stations from POIs{arrow && <span aria-hidden="true"> →</span>}
        </button>
    );
}
