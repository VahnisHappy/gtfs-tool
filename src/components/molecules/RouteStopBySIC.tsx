import type { ReactNode } from 'react';
import type { CandidateMethod, Point } from '../../types';
import { CANDIDATE_METHODS, methodLabel } from '../../constants/methods';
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
        <div className="flex items-center gap-2 py-1 text-xs text-gray-600">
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
                    <p className="text-[11px] text-gray-400">start and end of the GTFS route — no A→B routing</p>
                </>
            ) : (
                <>
                    <PointPicker label="A" point={pointA} activeColor="#c86bfa" isPicking={mode === 'pickA'} onPick={onPickA} />

                    <PointPicker label="B" point={pointB} activeColor="#ffd500" isPicking={mode === 'pickB'} onPick={onPickB} />
                </>
            )}

            {children}

            <div className="mt-3 mb-2">
                <label className="block text-xs font-medium text-gray-500 mb-1">
                    number of stations <span className="text-gray-400 font-normal">(optional)</span>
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
                        className="flex-1 px-2.5 py-1.5 text-sm border border-gray-200 rounded-md bg-white transition-colors"
                    />
                    {customStationCount !== null && (
                        <button
                            type="button"
                            onClick={() => onStationCountChange(null)}
                            className="text-xs text-gray-400 hover:text-gray-600 transition-colors whitespace-nowrap"
                        >
                            reset to auto
                        </button>
                    )}
                </div>
                <p className="text-[11px] text-gray-400 mt-1">
                    {customStationCount !== null
                        ? `will place exactly ${customStationCount} station${customStationCount !== 1 ? 's' : ''}`
                        : 'auto-detected via SIC analysis'}
                </p>
            </div>

            {/* Method Toggle */}
            <div className="mt-3 mb-2">
                <label className="block text-xs font-medium text-gray-500 mb-1.5">
                    candidate generation method
                </label>
                <div className="flex rounded-md border border-gray-200 overflow-hidden">
                    {CANDIDATE_METHODS.map((id, i) => (
                        <button
                            key={id}
                            type="button"
                            onClick={() => onMethodChange(id)}
                            className={`flex-1 py-1.5 text-xs font-medium transition-colors ${i > 0 ? 'border-l border-gray-200' : ''} ${
                                candidateMethod === id
                                    ? 'bg-[#00A8E8] text-white'
                                    : 'bg-white text-gray-500 hover:bg-gray-50'
                            }`}
                        >
                            {methodLabel(id)}
                        </button>
                    ))}
                </div>
                <p className="text-[11px] text-gray-400 mt-1">
                    {candidateMethod === 'gravity-sa'
                        ? 'Gravity-SA: candidates at POI gravity-potential peaks'
                        : 'Grid-SA: candidates evenly spaced along the route (default)'}
                </p>
            </div>

            {/* Calculate Button */}
            <button
                onClick={onCalculate}
                disabled={!canCalculate}
                className={`w-full py-2.5 rounded-md text-sm font-medium transition-colors mt-2 ${canCalculate
                    ? 'bg-[#00A8E8] text-white hover:bg-[#009AD6]'
                    : 'bg-gray-200 text-gray-400 cursor-not-allowed'
                    }`}
            >
                {calculating
                    ? (routeLocked ? 'optimizing along GTFS route...' : 'fetching route & optimizing...')
                    : `plan stations (${selectedPOICount} POI${selectedPOICount !== 1 ? 's' : ''})`}
            </button>
        </>
    );
}
