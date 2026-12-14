import type { CandidateMethod } from '../../types';
import { CANDIDATE_METHODS, methodLabel } from '../../constants/methods';
import { METHOD_HELP } from '../../constants/plannerMethod';

interface Props {
    customStationCount: number | null;
    candidateMethod: CandidateMethod;
    onStationCountChange: (count: number | null) => void;
    onMethodChange: (method: CandidateMethod) => void;
}

/** Planner step 5: number of stations (optional) and method */
export default function PlannerSettingsStep({ customStationCount, candidateMethod, onStationCountChange, onMethodChange }: Props) {
    return (
        <>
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

        </>
    );
}
