import type { CandidateMethod } from './methods';

/** The method the station planner starts with (the UI's default; the batch runs name theirs) */
export const DEFAULT_CANDIDATE_METHOD: CandidateMethod = 'gravity-sa';

/** One line under the planner's method selector, for the selected method */
export const METHOD_HELP: Record<CandidateMethod, string> = {
    'grid-sa': 'Candidates evenly spaced along the route.',
    'gravity-sa': 'Candidates where the selected POIs pull strongest (default).',
};

/**
 * What the app plans with: the thesis baseline (experiments/config_positional_v2.json,
 * s_min 150 m). The planner's own defaults (MIN_STOP_SPACING_M = 300,
 * GRAVITY_POTENTIAL_RADIUS_M = 1000) stay as they are, because batch runs rely on them.
 */
export const APP_PLAN_SETTINGS = {
    /** s_min: minimum distance along the route between two stops (m) */
    minStopSpacing: 150,
    /** Gravity-SA: POIs farther than this (straight line, m) don't add to the candidate potential */
    gravityRadius: 700,
} as const;
