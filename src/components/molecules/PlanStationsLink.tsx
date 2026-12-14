import { useEditorNavigation } from '../../hooks/editorNavigation';
import { PLANNER_AVAILABLE } from '../../config/studyCondition';

export type PlanStationsLinkProps = {
    /** "or " before the label (the empty stop list offers it as the alternative to "new stop") */
    alternative?: boolean;
    /** An arrow after the label */
    arrow?: boolean;
};

export default function PlanStationsLink({ alternative = false, arrow = false }: PlanStationsLinkProps) {
    const { openPlanner } = useEditorNavigation();
    if (!PLANNER_AVAILABLE) return null;

    return (
        <button
            type="button"
            onClick={openPlanner}
            className="rounded text-xs font-medium text-primary-ink underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-edge"
        >
            {alternative ? 'or ' : ''}plan stations from POIs{arrow && <span aria-hidden="true"> →</span>}
        </button>
    );
}
