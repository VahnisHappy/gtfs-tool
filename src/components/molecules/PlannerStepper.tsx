import { PLANNER_STEPS } from '../../services/plannerSteps';
import type { PlannerStepId, PlannerStepStatus } from '../../services/plannerSteps';

const STATUS_TEXT: Record<PlannerStepStatus, string> = { done: 'done', current: 'current step', next: 'not started' };

/** Phosphor "Check" (regular) */
function CheckIcon() {
    return (
        <svg aria-hidden="true" viewBox="0 0 256 256" fill="currentColor" className="size-3.5">
            <path d="M229.66,77.66l-128,128a8,8,0,0,1-11.32,0l-56-56a8,8,0,0,1,11.32-11.32L96,188.69,218.34,66.34a8,8,0,0,1,11.32,11.32Z" />
        </svg>
    );
}

/**
 * Each step draws the line halves either side of its circle (none before the
 * first, none after the last); neighbouring halves meet at the step boundary,
 * so the line runs circle to circle however wide each label is. A segment is
 * filled once the step before it is done.
 */
const LEFT_HALF = "before:absolute before:top-3 before:h-px before:left-0 before:right-[calc(50%+16px)] before:content-['']";
const RIGHT_HALF = "after:absolute after:top-3 after:h-px after:left-[calc(50%+16px)] after:right-0 after:content-['']";

/** The planner's progress: each step done, current or next, joined by lines */
export default function PlannerStepper({ statuses }: { statuses: Record<PlannerStepId, PlannerStepStatus> }) {
    return (
        <nav aria-label="Planner steps" className="border-b border-glass-rule px-3 py-3">
            {/* Steps are as wide as their labels (plus an equal share of the rest), so no label wraps */}
            <ol className="flex">
                {PLANNER_STEPS.map((step, i) => {
                    const status = statuses[step.id];
                    const first = i === 0;
                    const last = i === PLANNER_STEPS.length - 1;
                    const previousDone = !first && statuses[PLANNER_STEPS[i - 1].id] === 'done';
                    return (
                        <li
                            key={step.id}
                            aria-current={status === 'current' ? 'step' : undefined}
                            className={`relative flex flex-auto flex-col items-center gap-1 text-center ${
                                first ? '' : `${LEFT_HALF} ${previousDone ? 'before:bg-primary' : 'before:bg-glass-rule'}`
                            } ${last ? '' : `${RIGHT_HALF} ${status === 'done' ? 'after:bg-primary' : 'after:bg-glass-rule'}`}`}
                        >
                            <span
                                aria-hidden="true"
                                className={`flex size-6 items-center justify-center rounded-full border text-[11px] font-bold ${
                                    status === 'done'
                                        ? 'border-primary bg-primary text-white'
                                        : status === 'current'
                                            ? 'border-primary bg-field text-primary-ink ring-2 ring-primary/30'
                                            : 'border-dashed border-glass-rule text-ink-muted'
                                }`}
                            >
                                {status === 'done' ? <CheckIcon /> : i + 1}
                            </span>
                            <span className={`whitespace-nowrap px-0.5 text-[10px] leading-tight ${status === 'next' ? 'text-ink-muted' : 'font-semibold text-ink'}`}>
                                {step.label}
                                <span className="sr-only">, {STATUS_TEXT[status]}</span>
                            </span>
                        </li>
                    );
                })}
            </ol>
        </nav>
    );
}
