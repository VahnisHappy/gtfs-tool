import type { ReactNode } from 'react';

/** One section of the station planner, under its sentence-case heading */
export default function PlannerStep({ id, title, children }: { id: string, title: string, children: ReactNode }) {
    return (
        <section aria-labelledby={`planner-step-${id}`} className="border-b border-glass-rule p-4 last:border-b-0">
            <h4 id={`planner-step-${id}`}>{title}</h4>
            {children}
        </section>
    );
}
