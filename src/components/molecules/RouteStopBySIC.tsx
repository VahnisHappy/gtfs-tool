import type { ReactNode } from 'react';
import type { CandidateMethod, Point } from '../../types';
import { CANDIDATE_METHODS, methodLabel } from '../../constants/methods';
import { METHOD_HELP } from '../../constants/plannerMethod';
import PointPicker from '../atoms/PointPicker';

interface Props {
    pointA: Point | null;
    pointB: Point | null;
    mode: string;
    calculating: boolean;
    canCalculate: boolean;
    selectedPOICount: number;
    customStationCount: number | null;
    candidateMethod: CandidateMethod;
    onPickA: () => void;
    onPickB: () => void;
    onCalculate: () => void;
    onStationCountChange: (count: number | null) => void;
    onMethodChange: (method: CandidateMethod) => void;
    /** A and B come from a GTFS route and can't be picked on the map */
    routeLocked?: boolean;
    /** Rendered under the A/B pickers (the suggested-route review) */
    children?: ReactNode;
}

function FixedPoint({ label, point, color }: { label: string; point: Point | null; color: string }) {
    return (
        <div className="flex items-center gap-2 py-1 text-xs text-ink-muted">
            <span
                className="w-5 h-5 rounded-full text-white text-[10px] font-bold flex items-center justify-center flex-shrink-0"
                style={{ backgroundColor: color }}
            >
                {label}
            </span>
            <span>{point ? `${point.lat.toFixed(6)}, ${point.lng.toFixed(6)}` : '—'}</span>
        </div>
    );
}

export default function RouteStopBySIC({
    pointA,
    pointB,
    mode,
    calculating,
    canCalculate,
    selectedPOICount,
    customStationCount,
    candidateMethod,
    onPickA,
    onPickB,
    onCalculate,
    onStationCountChange,
    onMethodChange,
    routeLocked = false,
    children,
}: Props) {
    return (
        <>
            <h4> Set Route & Plan Stations</h4>
 
            {routeLocked ? (
                <>
                    <FixedPoint label="A" point={pointA} color="#c86bfa" />
                    <FixedPoint label="B" point={pointB} color="#ffd500" />
                    <p className="text-[11px] text-ink-muted">start and end of the GTFS route — no A→B routing</p>
                </>
            ) : (
                <>
                    <PointPicker label="A" point={pointA} activeColor="#c86bfa" isPicking={mode === 'pickA'} onPick={onPickA} />

                    <PointPicker label="B" point={pointB} activeColor="#ffd500" isPicking={mode === 'pickB'} onPick={onPickB} />
                </>
            )}

            {children}

            <div className="mt-3 mb-2">
                <label className="block text-xs font-medium text-ink-muted mb-1">
                    number of stations <span className="text-ink-muted font-normal">(optional)</span>
                </label>
                <div className="flex items-center gap-2">
                    <input
                        type="number"
                        min={1}
                        max={30}
                        value={customStationCount ?? ''}
                        placeholder="number of stations"
                        onChange={(e) => {
                            const val = e.target.value;
                            if (val === '') {
                                onStationCountChange(null);
                            } else {
                                const num = parseInt(val, 10);
                                if (!isNaN(num) && num >= 1) {
                                    onStationCountChange(Math.min(num, 30));
                                }
                            }
                        }}
                        className="flex-1 px-2.5 py-1.5 text-sm border border-glass-rule rounded-md bg-field text-field-ink placeholder:text-ink-muted transition-colors"
                    />
                    {customStationCount !== null && (
                        <button
                            type="button"
                            onClick={() => onStationCountChange(null)}
                            className="text-xs text-ink-muted hover:text-ink transition-colors whitespace-nowrap"
                        >
                            reset to auto
                        </button>
                    )}
                </div>
                <p className="text-[11px] text-ink-muted mt-1">
                    {customStationCount !== null
                        ? `will place exactly ${customStationCount} station${customStationCount !== 1 ? 's' : ''}`
                        : 'auto-detected via SIC analysis'}
                </p>
            </div>

            {/* Method Toggle */}
            <div className="mt-3 mb-2">
                <p id="planner-method-label" className="block text-xs font-medium text-ink-muted mb-1.5">
                    method
                </p>
                <div role="group" aria-labelledby="planner-method-label" aria-describedby="planner-method-help" className="flex rounded-md border border-glass-rule overflow-hidden">
                    {CANDIDATE_METHODS.map((id, i) => (
                        <button
                            key={id}
                            type="button"
                            onClick={() => onMethodChange(id)}
                            aria-pressed={candidateMethod === id}
                            className={`flex-1 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-edge ${i > 0 ? 'border-l border-glass-rule' : ''} ${
                                candidateMethod === id
                                    ? 'bg-primary text-white'
                                    : 'bg-panel-tint text-ink-muted hover:bg-panel-hover'
                            }`}
                        >
                            {methodLabel(id)}
                        </button>
                    ))}
                </div>
                <p id="planner-method-help" className="text-[11px] text-ink-muted mt-1">
                    {METHOD_HELP[candidateMethod]}
                </p>
            </div>

            {/* Calculate Button */}
            <button
                onClick={onCalculate}
                disabled={!canCalculate}
                className={`w-full py-2.5 rounded-md text-sm font-medium transition-colors mt-2 ${canCalculate
                    ? 'bg-primary text-white hover:bg-primary-hover'
                    : 'bg-panel-hover text-ink-muted cursor-not-allowed'
                    }`}
            >
                {calculating
                    ? (routeLocked ? 'optimizing along GTFS route...' : 'fetching route & optimizing...')
                    : `plan stations (${selectedPOICount} POI${selectedPOICount !== 1 ? 's' : ''})`}
            </button>
        </>
    );
}
