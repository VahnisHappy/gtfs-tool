/** What a station plan is doing right now. Reporting it never changes the plan. */
export type PlanProgress =
    /** Walking distances from the OSRM service: requests finished (not reported when they're cached) */
    | { step: 'distances', done: number, total: number }
    /** Count search: SA run `run` of `runs` with this many stations */
    | { step: 'testing', stations: number, run: number, runs: number }
    /** Count search: one more SA run at the chosen count */
    | { step: 'refining', stations: number }
    /** A fixed count: its SA run */
    | { step: 'placing', stations: number };

/** Share of the walking distances measured, rounded down: 100 only when all are */
export function distancesPercent(done: number, total: number): number {
    return done >= total ? 100 : Math.floor((done / total) * 100);
}

/** The planner's line for a step, e.g. "measuring walking distances… 38%"; null: nothing reported yet */
export function planProgressLabel(progress: PlanProgress | null): string {
    switch (progress?.step) {
        case undefined: return 'getting ready…';
        case 'distances': return `measuring walking distances… ${distancesPercent(progress.done, progress.total)}%`;
        // The count search and the placement: one stage for the reader
        case 'testing':
        case 'refining':
        case 'placing': return 'choosing the best stations…';
    }
}

/** The stage alone, for screen readers: it changes a few times a run, not with every step */
export function planProgressStage(progress: PlanProgress | null): string {
    return planProgressLabel(progress).replace(/….*$/, '');
}
