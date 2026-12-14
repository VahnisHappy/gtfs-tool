/**
 * The study condition this build runs in. In the Manual condition the station
 * planner is not offered: its map button, the start screen's "Suggest stations
 * from POIs" choice and the stops tab's "Plan stations from POIs" links are all
 * hidden by this one flag.
 *
 * Set VITE_STUDY_CONDITION=manual (in .env or on the command line) for the
 * Manual condition; anything else, or nothing, offers the planner.
 */
export type StudyCondition = 'manual' | 'assisted';

export function studyConditionFrom(value: string | undefined): StudyCondition {
    return value?.trim().toLowerCase() === 'manual' ? 'manual' : 'assisted';
}

export const STUDY_CONDITION: StudyCondition = studyConditionFrom(import.meta.env.VITE_STUDY_CONDITION);

/** Whether the station planner (and every way into it) is offered */
export const PLANNER_AVAILABLE = STUDY_CONDITION !== 'manual';
