/**
 * Station Planner — public API.
 *
 * Implementation is split across:
 *   - stationPlannerCore.ts     shared engine (SIC, SA, pipelines)
 *   - walkingDistanceMatrix.ts  chunked OSRM distance matrix + fallback
 *   - gridSaPlanner.ts        uniform candidates (Grid-SA)
 *   - gravitySaPlanner.ts         potential-peak candidates (Gravity-SA)
 *
 * PlannedStation and CandidateMethod live in types/; haversine and other
 * geometry helpers live in factory/.
 */

export {
    COUNT_METHOD,
    COVERAGE_TARGET,
    MIN_STOP_SPACING_M,
    SIC_ALPHA,
    SIC_BETA,
    SIC_D0,
    allocateRidership,
    computeSIC,
    evaluateStopSet,
    coverageCountFor,
    demandWithinReach,
    maxFeasibleStops,
    simulatedAnnealingSIC,
} from './stationPlannerCore';
export type {
    AttractivenessCache,
    CountDiagnostics,
    CountMethod,
    MethodUsed,
    Candidate,
    StopSetEvaluation,
    CountResult,
    PlanDiagnostics,
    PlanOptions,
    PlanResult,
    PrecomputedData,
    SADiagnostics,
    SAOptions,
    SAResult,
    SICObjective,
    SICParams,
    StationCountOptions,
    StationPlanOptions,
} from './stationPlannerCore';
export { clearWalkingDistanceCache, fetchWalkingDistanceMatrix, setOsrmRequestPolicyForTests } from './walkingDistanceMatrix';
export type { DistanceMatrix, DistanceMatrixOptions } from './walkingDistanceMatrix';
export { MIN_CANDIDATES, candidateCountForRoute, findOptimalStationCountGridSa, planStationsGridSa } from './gridSaPlanner';
export { FILL_MIN_PEAK_DIST_M, fillPositions, findOptimalStationCountGravitySa, planStationsGravitySa } from './gravitySaPlanner';
export type { GravitySaOptions } from './gravitySaPlanner';
