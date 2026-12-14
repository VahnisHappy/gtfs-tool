import type { CandidateMethod } from './methods';

/** The method the station planner starts with (the UI's default; the batch runs name theirs) */
export const DEFAULT_CANDIDATE_METHOD: CandidateMethod = 'gravity-sa';

/** One line under the planner's method selector, for the selected method */
export const METHOD_HELP: Record<CandidateMethod, string> = {
    'grid-sa': 'Candidates evenly spaced along the route.',
    'gravity-sa': 'Candidates where the selected POIs pull strongest (default).',
};
