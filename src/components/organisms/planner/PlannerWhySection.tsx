import { useId, useState } from 'react';
import type { CandidateMethod, PlannedStation } from '../../../types';
import type { CoverageEntry } from '../../../store/states';
import type { PlanRunResult } from '../../../services/stationPlanRunner';
import { poiCategoryLabel } from '../../../services/planner/poiCategories';
import { routeStatusLabel } from '../../../services/stationPlanRunner';
import { FOCUS_RING } from '../../../theme/styles';
import { methodLabel } from '../../../constants/methods';
import type { MethodUsed } from '../../../services/stationPlannerCore';

/** The method a run used, by the names the rest of the UI uses ("Gravity-SA"); its peaks topped up: said so */
function methodUsedLabel(used: MethodUsed): string {
    return used === 'gravity-sa+fill' ? `${methodLabel('gravity-sa')} (topped up with evenly spaced candidates)` : methodLabel(used);
}

interface Props {
    stations: PlannedStation[];
    /** The last run, for its diagnostics and the elbow search (null after a reload of the plan) */
    run: { result: PlanRunResult, method: CandidateMethod } | null;
    coverage: CoverageEntry[];
    /** Walking radius of the coverage, in meters */
    radius: number;
    onExport: () => void;
}

const box = 'mt-3 rounded border border-line p-3';
const boxTitle = 'mb-2 text-xs font-semibold text-ink-muted';

/** Phosphor "CaretRight" */
function Caret({ open }: { open: boolean }) {
    return (
        <svg aria-hidden="true" viewBox="0 0 256 256" fill="currentColor" className={`size-3.5 shrink-0 transition-transform duration-150 motion-reduce:transition-none ${open ? 'rotate-90' : ''}`}>
            <path d="M181.66,133.66l-80,80a8,8,0,0,1-11.32-11.32L164.69,128,90.34,53.66a8,8,0,0,1,11.32-11.32l80,80A8,8,0,0,1,181.66,133.66Z" />
        </svg>
    );
}

/**
 * The results' details, collapsed by default ("why these stations?"): the
 * run's diagnostics, the elbow search of the automatic count, the coverage per
 * POI category, each station's nearby places and the comparison export.
 */
export default function PlannerWhySection({ stations, run, coverage, radius, onExport }: Props) {
    const [open, setOpen] = useState(false);
    const contentId = useId();
    const elbow = run?.result.count ?? null;
    const diagnostics = run?.result.plan.diagnostics;

    return (
        <div className="mt-3 border-t border-line pt-2">
            <button
                type="button"
                aria-expanded={open}
                aria-controls={contentId}
                onClick={() => setOpen(o => !o)}
                className={`flex w-full items-center gap-1.5 rounded py-1 text-left text-sm font-medium text-ink hover:text-ink ${FOCUS_RING}`}
            >
                <Caret open={open} />
                why these stations?
            </button>

            <div id={contentId} hidden={!open}>
                {run && diagnostics && (
                    // A line each, from what was stored with the result (a line whose value is missing
                    // is left out): the method (and the one asked for when it fell back), the seed that
                    // replays it, the SA objective, the route
                    <div className="mt-2 space-y-0.5 text-xs text-ink-muted">
                        {diagnostics.methodUsed && (
                            <p>
                                method: {methodUsedLabel(diagnostics.methodUsed)}
                                {diagnostics.methodRequested && !diagnostics.methodUsed.startsWith(diagnostics.methodRequested)
                                    && ` (requested ${methodLabel(diagnostics.methodRequested)})`}
                            </p>
                        )}
                        {diagnostics.seed !== undefined && <p>random seed: {diagnostics.seed}</p>}
                        {diagnostics.objective && <p>objective: {diagnostics.objective}</p>}
                        <p>{routeStatusLabel(run.result.route)}</p>
                    </div>
                )}

                {/* Elbow curve of the automatic station count */}
                {elbow && (
                    <div className={box}>
                        <p className={boxTitle}>auto count: elbow search</p>
                        <table className="w-full text-xs">
                            <thead>
                                <tr className="text-left text-ink-muted">
                                    <th className="pb-1 font-medium">stations (p)</th>
                                    <th className="pb-1 text-right font-medium">score</th>
                                    <th className="pb-1 text-right font-medium">coverage</th>
                                </tr>
                            </thead>
                            <tbody>
                                {elbow.scores.map((score, i) => {
                                    const p = i + 1;
                                    // Share of coverable demand within walking reach, the count search's stopping rule
                                    const share = elbow.coverages[i];
                                    const chosen = p === elbow.optimalP;
                                    return (
                                        <tr key={p} className={chosen ? 'bg-primary/10 font-semibold text-ink' : 'text-ink-muted'}>
                                            <td className="py-0.5">{p}{chosen && ' ← chosen'}</td>
                                            <td className="py-0.5 text-right">{score.toFixed(2)}</td>
                                            <td className={`py-0.5 text-right ${share < elbow.diagnostics.coverageTarget ? 'text-danger-ink' : ''}`}>
                                                {`${(share * 100).toFixed(1)}%`}
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                        <p className="mt-2 text-xs text-ink-muted">
                            {elbow.diagnostics.noCoverage
                                ? 'no POI is reachable from any candidate — defaulted to 1 station'
                                : elbow.diagnostics.coverageTargetReached
                                    ? `optimalP = ${elbow.optimalP}: the first p covering ≥ ${Math.round(elbow.diagnostics.coverageTarget * 100)}% of reachable demand`
                                    : `no p reached ${Math.round(elbow.diagnostics.coverageTarget * 100)}% coverage — optimalP = ${elbow.optimalP} has the highest`}
                        </p>
                    </div>
                )}

                {/* Coverage per POI category */}
                {coverage.length > 0 && (
                    <div className={box}>
                        <p className={boxTitle}>POI coverage ({radius} m radius)</p>
                        <ul className="space-y-1.5">
                            {coverage.map(entry => (
                                <li key={entry.category}>
                                    <div className="mb-0.5 flex justify-between text-xs text-ink-muted">
                                        <span>{poiCategoryLabel(entry.category)}{entry.isPriority && ' ★'}</span>
                                        <span className="font-medium">{entry.covered}/{entry.total} ({entry.coverageRate}%)</span>
                                    </div>
                                    {/* The bar's width is an SVG attribute, so no inline style is needed */}
                                    <svg aria-hidden="true" className="block h-1.5 w-full overflow-hidden rounded-full" preserveAspectRatio="none">
                                        <rect width="100%" height="100%" className="fill-panel-hover" />
                                        <rect width={`${entry.coverageRate}%`} height="100%" className="fill-primary" />
                                    </svg>
                                </li>
                            ))}
                        </ul>
                    </div>
                )}

                {/* Each station's nearby places */}
                {stations.some(s => s.nearbyPOIs.length > 0) && (
                    <div className={box}>
                        <p className={boxTitle}>nearby places</p>
                        <ul className="space-y-2">
                            {stations.map(station => (
                                <li key={station.index}>
                                    <p className="text-xs font-medium text-ink">station {station.index}</p>
                                    {station.nearbyPOIs.length > 0 ? (
                                        <ul className="pl-3">
                                            {station.nearbyPOIs.slice(0, 3).map((poi, j) => (
                                                <li key={j} className="flex gap-1 text-xs text-ink-muted">
                                                    <span className="truncate">{poiCategoryLabel(poi.category)} {poi.name}</span>
                                                    <span className="shrink-0">({poi.distance}m)</span>
                                                </li>
                                            ))}
                                        </ul>
                                    ) : (
                                        <p className="pl-3 text-xs text-ink-muted">none within reach</p>
                                    )}
                                </li>
                            ))}
                        </ul>
                    </div>
                )}

                <button
                    type="button"
                    onClick={onExport}
                    disabled={!run}
                    className={`mt-3 h-9 w-full rounded-md border border-line text-sm font-medium text-ink transition-colors hover:bg-glass-hover hover:text-ink disabled:cursor-not-allowed disabled:text-ink-muted disabled:hover:bg-transparent ${FOCUS_RING}`}
                >
                    export comparison JSON
                </button>
            </div>
        </div>
    );
}
