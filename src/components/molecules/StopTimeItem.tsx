import { useId, useState } from 'react';
import { useFormContext } from 'react-hook-form';
import FieldError from '../atoms/FieldError';
import StopNode from '../atoms/StopNode';
import FormInput from './FormInput';
import FormSelectInput from './FormSelectInput';
import { normalizeTime } from '../../services/gtfsTime';
import type { StopTimeProblem, TripStopSequenceItem } from '../../services/tripStopTimes';
import { TIME_FIELD_WIDTH, fieldFrame } from '../../theme/styles';
import { stopHighlight } from '../../services/stopHighlight';

interface StopTimeItemProps {
    stop: TripStopSequenceItem;
    /** Position in the trip, from 0: its values are stopSequence.<index> in the form */
    index: number;
    count: number;
    color: string;
    /** The problems to show, in red under the row */
    problems: StopTimeProblem[];
    /** One of its times was changed and left */
    onTouched: () => void;
    /** Its stop is in the trip more than once (a loop): its fields' names add the stop's number */
    repeated?: boolean;
}

const PICKUP_TYPES = ['regular', 'not available', 'phone agency', 'ask driver'].map((label, value) => ({ value: String(value), label }));
const NOT_SET = { value: '', label: 'not set' };

/**
 * One stop of the trip's strip map: its node on the line, number, name (its ID below,
 * smaller; the ID alone without a name), and its arrival – departure times to type in
 * (HH:MM:SS, hours past 24 allowed). Its optional stop_times fields are behind the small
 * button at the end of the row. Hovered or focused, its stop is highlighted on the map.
 */
export default function StopTimeItem({ stop, index, count, color, problems, onTouched, repeated = false }: StopTimeItemProps) {
    const { setValue } = useFormContext();
    const [expanded, setExpanded] = useState(false);
    /** The value being edited had a change since the field got focus */
    const [changed, setChanged] = useState(false);
    const baseId = useId();
    const errorId = `${baseId}-error`;
    const optionsId = `${baseId}-options`;
    const isLast = index === count - 1;
    const fieldName = (key: string) => `stopSequence.${index}.stopTime.${key}`;
    /** How screen readers name the stop in its fields: "arrive at Siam" (with its number when it comes twice) */
    const stopLabel = `${stop.stopName || stop.stopId}${repeated ? ` (stop ${index + 1})` : ''}`;

    const timeInput = (field: 'arrivalTime' | 'departureTime', verb: 'arrive' | 'depart') => {
        const value = stop.stopTime?.[field] ?? '';
        const invalid = problems.some(p => p.field === field);
        return (
            <input
                type="text"
                value={value}
                aria-label={`${verb} at ${stopLabel}`}
                aria-invalid={invalid || undefined}
                aria-describedby={problems.length > 0 ? errorId : undefined}
                placeholder="hh:mm:ss"
                maxLength={9}
                autoComplete="off"
                onChange={e => {
                    setChanged(true);
                    setValue(fieldName(field), e.target.value, { shouldDirty: true });
                }}
                onBlur={() => {
                    if (!changed) return;
                    setChanged(false);
                    // "8:05" reads and saves as 08:05:00
                    const time = normalizeTime(value);
                    if (time && time !== value) setValue(fieldName(field), time, { shouldDirty: true });
                    onTouched();
                }}
                // A field's frame and height; 12 px text and little padding, so hh:mm:ss fits 60 px
                className={`h-8 ${TIME_FIELD_WIDTH} shrink-0 px-1 text-center text-xs tabular-nums ${fieldFrame({ invalid })}`}
            />
        );
    };

    return (
        <li
            aria-label={`${index + 1} of ${count}: ${stop.stopName ? `${stop.stopName}, ${stop.stopId}` : stop.stopId}`}
            // Its stop on the map, like the selection (until the pointer or the focus leaves the row)
            onMouseEnter={() => stopHighlight.set(stop.stopId)}
            onMouseLeave={() => stopHighlight.set(null)}
            onFocus={() => stopHighlight.set(stop.stopId)}
            onBlur={() => stopHighlight.set(null)}
        >
            <div className="flex h-9 items-stretch">
                <StopNode color={color} position={count === 1 ? 'only' : index === 0 ? 'first' : isLast ? 'last' : 'middle'} />
                <div className="ml-1 flex min-w-0 flex-1 items-center gap-1">
                    <span className="w-4 shrink-0 text-right text-xs tabular-nums text-ink-muted">{index + 1}</span>
                    <span className="mx-1 min-w-0 flex-1 leading-4" title={stop.stopName ? `${stop.stopName} (${stop.stopId})` : stop.stopId}>
                        {stop.stopName ? <>
                            <span className="block truncate text-xs font-medium text-ink">{stop.stopName}</span>
                            <span className="block truncate text-[11px] text-ink-muted">{stop.stopId}</span>
                        </> : (
                            <span className="block truncate text-xs font-medium text-ink">{stop.stopId}</span>
                        )}
                    </span>
                    {timeInput('arrivalTime', 'arrive')}
                    <span aria-hidden="true" className="w-3 shrink-0 text-center text-xs text-ink-muted">–</span>
                    {timeInput('departureTime', 'depart')}
                    <button
                        type="button"
                        onClick={() => setExpanded(!expanded)}
                        aria-expanded={expanded}
                        aria-controls={optionsId}
                        aria-label={`optional fields, ${stopLabel}`}
                        title="optional fields"
                        className="flex size-5 shrink-0 items-center justify-center rounded text-ink-muted transition-colors hover:bg-panel-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                    >
                        <svg aria-hidden="true" className={`size-3.5 transition-transform ${expanded ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                        </svg>
                    </button>
                </div>
            </div>
            {(problems.length > 0 || expanded) && (
                <div className="flex">
                    {/* The line runs on beside what is under the row */}
                    <div className="relative w-6 shrink-0">
                        {!isLast && <div className="absolute inset-0"><StopNode color={color} position="gap" /></div>}
                    </div>
                    <div className="ml-2 min-w-0 flex-1 pb-2">
                        <FieldError id={errorId} message={problems.map(p => p.message).join('; ') || undefined} />
                        {expanded && (
                            <div id={optionsId} className="mt-1 grid grid-cols-2 gap-2 rounded-md border border-line p-2">
                                <FormSelectInput name={fieldName('pickupType')} label="pickup type" placeholder="not set" options={[NOT_SET, ...PICKUP_TYPES]} />
                                <FormSelectInput name={fieldName('dropOffType')} label="drop off type" placeholder="not set" options={[NOT_SET, ...PICKUP_TYPES]} />
                                <FormSelectInput name={fieldName('timepoint')} label="timepoint" placeholder="not set"
                                    options={[NOT_SET, { value: '0', label: 'approximate' }, { value: '1', label: 'exact' }]} />
                                <FormInput name={fieldName('shapeDistTraveled')} label="shape dist (km)" placeholder="0.000" />
                                <div className="col-span-2">
                                    <FormInput name={fieldName('stopHeadsign')} label="stop headsign" placeholder="stop headsign" />
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            )}
        </li>
    );
}
