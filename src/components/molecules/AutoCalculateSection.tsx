import { useState } from 'react';
import NumberInput from '../atoms/NumberInput';
import TextInput from '../atoms/TextInput';
import ConfirmDialog from './ConfirmDialog';
import Notice from './Notice';
import { normalizeTime } from '../../services/gtfsTime';
import type { AutoTimesInput } from '../../services/autoStopTimes';
import { FOCUS_RING } from '../../theme/styles';

interface AutoCalculateSectionProps {
    /** Some stop has a time already: says they are replaced, and asks before overwriting */
    hasTimes: boolean;
    /** How many stops get times */
    stopCount: number;
    /** Calculates and fills in the times; throws an Error with the reason when it can't */
    onCalculate: (input: AutoTimesInput) => void;
    /** Open the dialog from the start, with this start time and error (the dev preview of UI states) */
    initial?: { startTime?: string, error?: string };
}

/**
 * The "fill in times" button and its dialog over the trip panel: the arrival at
 * the first stop, an average speed and the time at each stop. The times only
 * fill the form; the trip's save button saves them.
 */
export default function AutoCalculateSection({ hasTimes, stopCount, onCalculate, initial }: AutoCalculateSectionProps) {
    const [startTime, setStartTime] = useState(initial?.startTime ?? '08:00:00');
    const [averageSpeed, setAverageSpeed] = useState(40);
    const [dwellTime, setDwellTime] = useState(30);
    const [error, setError] = useState<string | null>(initial?.error ?? null);
    const [isOpen, setIsOpen] = useState(initial !== undefined);
    const [askOverwrite, setAskOverwrite] = useState(false);

    const calculate = () => {
        setAskOverwrite(false);
        try {
            onCalculate({ startTime, speedKph: averageSpeed, dwellSeconds: dwellTime });
            setError(null);
            setIsOpen(false);
        } catch (err) {
            // The dialog stays open with the reason
            setError(err instanceof Error ? err.message : "couldn't fill in times");
        }
    };

    return (
        <>
            <button
                type="button"
                onClick={() => { setError(null); setIsOpen(true); }}
                className={`inline-flex h-8 shrink-0 items-center rounded-md border border-line px-3 text-sm text-ink transition-colors hover:bg-glass-hover hover:text-ink ${FOCUS_RING}`}
            >
                fill in times
            </button>

            <ConfirmDialog
                isOpen={isOpen}
                contained
                title="fill in times"
                confirmLabel="fill in times"
                onConfirm={() => { if (hasTimes) setAskOverwrite(true); else calculate(); }}
                onCancel={() => setIsOpen(false)}
            >
                <p>Estimates times for all {stopCount} stops from the distance between them.</p>
                <TextInput
                    label="arrival at first stop"
                    value={startTime}
                    onChange={setStartTime}
                    onBlur={() => setStartTime(normalizeTime(startTime) ?? startTime)}
                    placeholder="hh:mm:ss"
                    maxLength={9}
                    autoComplete="off"
                    autoFocus
                    hint="24-hour time. After midnight, keep counting: 1 a.m. is 25:00:00."
                />
                {/* Side by side; one column when the dialog is too narrow for both */}
                <div className="grid grid-cols-[repeat(auto-fit,minmax(7.5rem,1fr))] items-end gap-3">
                    <NumberInput
                        label="average speed (km/h)"
                        value={averageSpeed}
                        onChange={v => setAverageSpeed(v ?? 0)}
                        min={1}
                        max={200}
                        precision={0}
                    />
                    <NumberInput
                        label="time at each stop (sec)"
                        value={dwellTime}
                        onChange={v => setDwellTime(v ?? 0)}
                        min={0}
                        max={600}
                        placeholder="30"
                        precision={0}
                    />
                </div>
                {hasTimes && (
                    <p className="rounded-md bg-panel-inset p-3">This replaces the times shown now. Nothing is saved until you press save.</p>
                )}
                <Notice>{error}</Notice>
            </ConfirmDialog>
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
