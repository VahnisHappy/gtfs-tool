import { PLANNER_STEPS } from '../../services/plannerSteps';
import type { PlannerStepId, PlannerStepStatus } from '../../services/plannerSteps';

const STATUS_TEXT: Record<PlannerStepStatus, string> = { done: 'done', current: 'current step', next: 'not started' };

/** Phosphor "Check" (regular) */
function CheckIcon() {
    return (
        <svg aria-hidden="true" viewBox="0 0 256 256" fill="currentColor" className="size-4">
            <path d="M229.66,77.66l-128,128a8,8,0,0,1-11.32,0l-56-56a8,8,0,0,1,11.32-11.32L96,188.69,218.34,66.34a8,8,0,0,1,11.32,11.32Z" />
        </svg>
    );
}

/** A step's label; "POI categories" breaks after "POI" so it wraps the same way everywhere */
function StepLabel({ id, label }: { id: PlannerStepId, label: string }) {
    if (id !== 'categories') return <>{label}</>;
    const [first, ...rest] = label.split(' ');
    return <>{first}<br />{rest.join(' ')}</>;
}

/**
 * The planner's progress: six equal columns, each a circle (done, current or
 * next) and its label. A line runs from each circle's centre to the next one's,
 * under the circles: solid once the step is done, dashed until then.
 */
export default function PlannerStepper({ statuses }: { statuses: Record<PlannerStepId, PlannerStepStatus> }) {
    return (
        <nav aria-label="Planner steps" className="border-b border-glass-rule py-3">
            {/* Six equal columns across the full panel width (~56 px each): at 12 px with tight
                tracking the longest word, "categories", is ~54 px, so every label fits its column */}
            <ol className="grid grid-cols-6">
                {PLANNER_STEPS.map((step, i) => {
                    const status = statuses[step.id];
                    const last = i === PLANNER_STEPS.length - 1;
                    return (
                        <li key={step.id} aria-current={status === 'current' ? 'step' : undefined} className="relative flex flex-col items-center">
                            {!last && (
                                <span
                                    aria-hidden="true"
                                    className={`absolute top-4 left-1/2 z-0 w-full ${status === 'done'
                                        ? 'border-t-2 border-solid border-primary'
                                        : 'border-t border-dashed border-glass-rule'}`}
                                />
                            )}
                            <span
                                aria-hidden="true"
                                className={`relative z-10 flex size-8 items-center justify-center rounded-full border text-xs font-bold ${
                                    status === 'done'
                                        ? 'border-primary bg-primary text-white'
                                        : status === 'current'
                                            ? 'border-primary bg-panel-solid text-primary-ink ring-2 ring-primary/30'
                                            : 'border-dashed border-glass-rule bg-panel-solid text-ink-muted'
                                }`}
                            >
                                {status === 'done' ? <CheckIcon /> : i + 1}
                            </span>
                            <span className={`mt-1.5 text-center text-xs leading-tight tracking-tight ${status === 'next' ? 'text-ink-muted' : 'text-ink'}`}>
                                <StepLabel id={step.id} label={step.label} />
                                <span className="sr-only">, {STATUS_TEXT[status]}</span>
                            </span>
                        </li>
                    );
                })}
            </ol>
        </nav>
    );
}
