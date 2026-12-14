import { PLANNER_STEPS } from '../../services/plannerSteps';
import type { PlannerStepId, PlannerStepStatus } from '../../services/plannerSteps';

const STATUS_TEXT: Record<PlannerStepStatus, string> = { done: 'done', current: 'current step', next: 'not started' };

/** The planner's progress: each step done, current or next */
export default function PlannerStepper({ statuses }: { statuses: Record<PlannerStepId, PlannerStepStatus> }) {
    return (
        <nav aria-label="Planner steps" className="border-b border-glass-rule px-3 py-3">
            <ol className="grid grid-cols-6 gap-1">
                {PLANNER_STEPS.map((step, i) => {
                    const status = statuses[step.id];
                    return (
                        <li key={step.id} aria-current={status === 'current' ? 'step' : undefined} className="flex flex-col items-center gap-1 text-center">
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
                                {status === 'done' ? '✓' : i + 1}
                            </span>
                            <span className={`text-[10px] leading-tight ${status === 'next' ? 'text-ink-muted' : 'font-semibold text-ink'}`}>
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
