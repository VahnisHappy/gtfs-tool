import { useId, useState } from 'react';
import NumberInput from '../atoms/NumberInput';
import ConfirmDialog from './ConfirmDialog';
import { normalizeTime } from '../../services/gtfsTime';
import type { AutoTimesInput } from '../../services/autoStopTimes';
import StatusIcon from '../atoms/StatusIcon';

interface AutoCalculateSectionProps {
    /** Some stop has a time already: asks before overwriting */
    hasTimes: boolean;
    /** Calculates and fills in the times; throws an Error with the reason when it can't */
    onCalculate: (input: AutoTimesInput) => void;
}

/** The "auto calculate times" button and its dialog: start time, average speed, dwell time */
export default function AutoCalculateSection({ hasTimes, onCalculate }: AutoCalculateSectionProps) {
    const [startTime, setStartTime] = useState('08:00:00');
    const [averageSpeed, setAverageSpeed] = useState(40);
    const [dwellTime, setDwellTime] = useState(30);
    const [error, setError] = useState<string | null>(null);
    const [isOpen, setIsOpen] = useState(false);
    const [askOverwrite, setAskOverwrite] = useState(false);
    const startTimeId = useId();

    const calculate = () => {
        setAskOverwrite(false);
        try {
            onCalculate({ startTime, speedKph: averageSpeed, dwellSeconds: dwellTime });
            setError(null);
            setIsOpen(false);
        } catch (err) {
            // The dialog stays open with the reason
            setError(err instanceof Error ? err.message : 'failed to calculate times');
        }
    };

    return (
        <>
            {/* Trigger Button */}
            <button
                type="button"
                onClick={() => { setError(null); setIsOpen(true); }}
                className="inline-flex h-8 shrink-0 items-center rounded-md border border-line px-3 text-sm text-ink transition-colors hover:bg-glass-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-focus"
            >
                auto calculate times
            </button>

            {/* Modal Overlay */}
            {isOpen && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center">
                    {/* Backdrop */}
                    <div
                        className="absolute inset-0 bg-black/50"
                        onClick={() => setIsOpen(false)}
                    />

                    {/* Modal Content */}
                    <div className="relative bg-white ink-popup rounded-lg shadow-xl w-[320px] max-h-[90vh] overflow-auto z-10">
                        {/* Header */}
                        <div className="flex items-center justify-between px-4 py-3 border-b">
                            <h3 className="text-lg font-semibold text-ink">auto calculate times</h3>
                            <button
                                type="button"
                                onClick={() => setIsOpen(false)}
                                className="text-ink-muted hover:text-ink text-xl"
                            >
                                ✕
                            </button>
                        </div>

                        {/* Body */}
                        <div className="p-4 space-y-4">
                            {/* Start Time */}
                            <div>
                                <label htmlFor={startTimeId}>start time</label>
                                <input
                                    id={startTimeId}
                                    type="text"
                                    value={startTime}
                                    onChange={e => setStartTime(e.target.value)}
                                    onBlur={() => setStartTime(normalizeTime(startTime) ?? startTime)}
                                    placeholder="hh:mm:ss"
                                    maxLength={9}
                                    autoComplete="off"
                                    className="border border-input-border bg-field tabular-nums ink-field placeholder:text-placeholder focus:border-primary"
                                />
                                <p className="text-xs text-ink-muted mt-1">24 h; past midnight goes on from 24:00:00</p>
                            </div>

                            {/* Average Speed */}
                            <NumberInput
                                label="average speed (km/h)"
                                value={averageSpeed}
                                onChange={v => setAverageSpeed(v ?? 0)}
                                min={1}
                                max={200}
                                precision={0}
                                labelClassName="text-sm font-medium"
                            />

                            {/* Dwell Time */}
                            <div>
                                <NumberInput
                                    label="dwell time (seconds)"
                                    value={dwellTime}
                                    onChange={v => setDwellTime(v ?? 0)}
                                    min={0}
                                    max={600}
                                    placeholder="30"
                                    precision={0}
                                    labelClassName="text-sm font-medium"
                                />
                                <p className="text-xs text-ink-muted mt-1">time stopped at each station</p>
                            </div>

                            {/* Error Message */}
                            {error && (
                                <div className="p-3 bg-danger/10 border border-danger-ink/40 rounded-md">
                                    <p className="text-sm text-danger-ink"><StatusIcon kind="error" />{error}</p>
                                </div>
                            )}
                        </div>

                        {/* Footer */}
                        <div className="flex gap-3 px-4 py-3 border-t">
                            <button
                                type="button"
                                onClick={() => setIsOpen(false)}
                                className="flex-1 py-2 px-4 border border-line text-ink rounded-md hover:bg-glass-hover transition-colors"
                            >
                                cancel
                            </button>
                            <button
                                type="button"
                                onClick={() => { if (hasTimes) setAskOverwrite(true); else calculate(); }}
                                className="flex-1 py-2 px-4 bg-primary text-white rounded-md hover:bg-primary-hover transition-colors"
                            >
                                calculate
                            </button>
                        </div>
                    </div>
                </div>
            )}
            <ConfirmDialog
                isOpen={askOverwrite}
                title="overwrite existing times?"
                confirmLabel="overwrite"
                onConfirm={calculate}
                onCancel={() => setAskOverwrite(false)}
            >
                <p>All arrival and departure times of this trip are replaced.</p>
            </ConfirmDialog>
        </>
    );
}
