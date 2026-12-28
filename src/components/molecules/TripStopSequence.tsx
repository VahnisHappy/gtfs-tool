import { Fragment, useEffect, useId, useState } from 'react';
import { useFormContext } from 'react-hook-form';
import { useDispatch, useSelector } from 'react-redux';
import type { RootState } from '../../store';
import { AppActions, RouteActions } from '../../store/actions';
import { openRouteDetail } from '../../store/slices/appSlice';
import { useEditorNavigation } from '../../hooks/editorNavigation';
import { calculateStopTimes } from '../../services/autoStopTimes';
import type { AutoTimesInput } from '../../services/autoStopTimes';
import { stopTimeProblems, tripSummary } from '../../services/tripStopTimes';
import Range from '../atoms/Range';
import type { TripStopSequenceItem } from '../../services/tripStopTimes';
import StopTimeItem from './StopTimeItem';
import { FOCUS_RING, TIME_FIELD_WIDTH } from '../../theme/styles';
import Tooltip from '../atoms/Tooltip';
import { stopHighlight } from '../../services/stopHighlight';
import AutoCalculateSection from './AutoCalculateSection';
import FieldError from '../atoms/FieldError';

/** The time columns' headings and the GTFS field each one fills */
const TIME_HEADINGS = [
    { label: 'arrive', gtfs: 'GTFS: stop_times.arrival_time', placement: 'below' },
    // Its right edge: the last column, near the panel's edge
    { label: 'depart', gtfs: 'GTFS: stop_times.departure_time', placement: 'below-end' },
] as const;

interface TripStopSequenceProps {
    /** route_id of the trip's route ('' = none chosen) */
    routeId: string;
    /** E.g. missing first/last times, in red under the list */
    error?: string;
}

/**
 * The trip's stops as a strip map in the route's colour, with their times to type in
 * the rows and a live summary above. The order is the route's (a link opens it). A
 * row's errors show once its times were changed and left, or after a save attempt.
 */
export default function TripStopSequence({ routeId, error }: TripStopSequenceProps) {
    const { watch, setValue, formState } = useFormContext();
    const dispatch = useDispatch();
    const { switchTab } = useEditorNavigation();
    const baseId = useId();
    const stops = useSelector((state: RootState) => state.stopState.data);
    const routes = useSelector((state: RootState) => state.routeState.data);
    const [touchedRows, setTouchedRows] = useState<ReadonlySet<number>>(new Set());

    const sequence: TripStopSequenceItem[] = watch('stopSequence') || [];
    const routeIndex = routes.findIndex(r => r.id.value === routeId);
    const route = routeIndex >= 0 ? routes[routeIndex] : undefined;
    const summary = tripSummary(sequence);
    const saveTried = formState.submitCount > 0;
    // A stop the trip visits twice: its fields' names say which visit
    const visits = new Map<string, number>();
    sequence.forEach(s => visits.set(s.stopId, (visits.get(s.stopId) ?? 0) + 1));
    // No stop stays highlighted on the map once the list is gone
    useEffect(() => () => stopHighlight.set(null), []);
    const problems = stopTimeProblems(sequence)
        .map(row => row.filter(p => saveTried || p.rows.some(r => touchedRows.has(r))));

    const openRoute = () => switchTab('routes', () => {
        if (!route) return;
        dispatch(RouteActions.startEditingRoute(routeIndex));
        dispatch(AppActions.setMode('draw'));
        dispatch(openRouteDetail({ mode: 'edit', ...route, routeIndex }));
    });

    /** Fill every stop's times, by position (a loop visits a stop twice); throws what the dialog shows */
    const calculate = (input: AutoTimesInput) => {
        if (!route) throw new Error('choose a route first');
        const byId = new Map(stops.map(s => [s.id.value, { lat: s.lat, lng: s.lng }]));
        const times = calculateStopTimes(sequence.map(s => ({ stopId: s.stopId, point: byId.get(s.stopId) ?? null })), route, input);
        setValue('stopSequence', sequence.map((s, i) => ({ ...s, stopTime: { ...s.stopTime, ...times[i] } })), { shouldDirty: true });
    };

    return (
        <section aria-labelledby={`${baseId}-title`} className="border-t border-line pt-4">
            <div className="mb-2 flex items-center justify-between gap-2">
                <h4 id={`${baseId}-title`} className="mb-0! text-sm font-semibold text-ink">stop sequence</h4>
                {sequence.length >= 2 && (
                    <AutoCalculateSection
                        hasTimes={sequence.some(s => s.stopTime?.arrivalTime || s.stopTime?.departureTime)}
                        stopCount={sequence.length}
                        onCalculate={calculate}
                    />
                )}
            </div>

            {sequence.length === 0 ? (
                <p className="text-sm italic text-ink-muted">
                    {routeId ? 'this route has no stops.' : 'no stops yet. select a route.'}
                </p>
            ) : (
                <>
                    <p className="text-xs tabular-nums text-ink"><Range from={summary.start ?? 'no time yet'} to={summary.end ?? 'no time yet'} /></p>
                    <p className="text-xs tabular-nums text-ink">{summary.details}</p>
                    {routeId && (
                        <p className="mt-0.5 mb-2 text-xs text-ink-muted">
                            stops from{' '}
                            {route ? (
                                <button
                                    type="button"
                                    onClick={openRoute}
                                    className="rounded-sm text-primary-ink underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                                >
                                    {routeId}
                                </button>
                            ) : routeId}
                        </p>
                    )}
                    {/* The time columns' headings, once (each field has its own full name: "arrive at Siam"),
                        with the GTFS field on hover and keyboard focus */}
                    <div className="-mx-1 flex items-end gap-1 pb-1 text-[11px] font-medium text-ink-muted">
                        <span className="flex-1" />
                        {TIME_HEADINGS.map(({ label, gtfs, placement }, i) => (
                            <Fragment key={label}>
                                {i > 0 && <span className="w-3 shrink-0" />}
                                <Tooltip id={`time-heading-${label}-gtfs`} text={gtfs} placement={placement} className={`${TIME_FIELD_WIDTH} shrink-0 justify-center`}>
                                    <span tabIndex={0} aria-describedby={`time-heading-${label}-gtfs`} className={`rounded px-1 ${FOCUS_RING}`}>{label}</span>
                                </Tooltip>
                            </Fragment>
                        ))}
                        <span className="size-5 shrink-0" />
                    </div>
                    <ol aria-label="stops in order" className="-mx-1">
                        {sequence.map((stop, index) => (
                            <StopTimeItem
                                key={`${stop.stopId}-${index}`}
                                stop={stop}
                                index={index}
                                count={sequence.length}
                                color={route?.color || '#00a8e8'}
                                problems={problems[index]}
                                repeated={(visits.get(stop.stopId) ?? 0) > 1}
                                onTouched={() => setTouchedRows(rows => new Set([...rows, index]))}
                            />
                        ))}
                    </ol>
                </>
            )}
            <FieldError id={`${baseId}-error`} section message={error} />
        </section>
    );
}
