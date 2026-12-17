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

const stationCount = (n: number) => `${n} station${n !== 1 ? 's' : ''}`;

/** The planner's line for a step, e.g. "testing 5 stations… run 2/3"; null: nothing reported yet */
export function planProgressLabel(progress: PlanProgress | null): string {
    switch (progress?.step) {
        case undefined: return 'preparing…';
        case 'distances': return `getting walking distances… ${progress.done}/${progress.total}`;
        case 'testing': return `testing ${stationCount(progress.stations)}… run ${progress.run}/${progress.runs}`;
        case 'refining': return `refining ${stationCount(progress.stations)}…`;
        case 'placing': return `placing ${stationCount(progress.stations)}…`;
    }
}
