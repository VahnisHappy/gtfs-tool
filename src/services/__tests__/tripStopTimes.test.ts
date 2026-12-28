/**
 * A trip's stop times: reading and formatting, what is wrong with them, the
 * summary line and the stop_times that are saved (and exported as they are).
 */
import { describe, expect, it } from 'vitest';
import { formatDuration, normalizeTime, secondsToTime, timeToSeconds } from '../gtfsTime';
import { formatClockTime, groupTripsByRoute, stopTimeProblems, tripStopTimesPayload, tripSummary, tripTimeSpan } from '../tripStopTimes';
import type { Route, Trip } from '../../types';

const at = (arrivalTime: string, departureTime = arrivalTime) => ({ stopId: 's', stopName: '', stopTime: { arrivalTime, departureTime } });
const messages = (...times: ReturnType<typeof at>[]) => stopTimeProblems(times).map(row => row.map(p => p.message));
const BACKWARDS = "arrival can't be before the previous stop's departure";

describe('times', () => {
    it('are HH:MM:SS, hours past 24 included', () => {
        expect(normalizeTime('25:10:00')).toBe('25:10:00');
        expect(normalizeTime('8:05')).toBe('08:05:00');
        for (const bad of ['', '8', '08:60:00', '08:00:60', '08:00 AM', null]) expect(normalizeTime(bad)).toBeNull();
        expect(timeToSeconds('25:10:07')).toBe(90607);
        expect(secondsToTime(90607)).toBe('25:10:07');
    });

    it('durations leave out zero parts', () => {
        expect([852, 3900, 60, 0].map(formatDuration)).toEqual(['14 min 12 s', '1 h 5 min', '1 min', '0 s']);
    });
});

describe('stopTimeProblems', () => {
    it('finds none in times in order, across midnight too', () => {
        expect(messages(at('23:50:00', '23:51:00'), at('24:05:00'), at('25:10:00'))).toEqual([[], [], []]);
    });

    it('finds a departure before the arrival, and an arrival before the previous departure', () => {
        expect(messages(at('08:00:00', '07:59:59'), at('08:05:00'))).toEqual([["departure can't be before arrival"], []]);
        expect(messages(at('08:00:00', '08:06:00'), at('08:05:59', '08:07:00'))).toEqual([[], [BACKWARDS]]);
    });

    it('compares with the last stop that has times', () => {
        expect(messages(at('08:10:00'), at(''), at('08:05:00'))).toEqual([[], [], [BACKWARDS]]);
    });

    it('finds text that is not a time', () => {
        expect(messages(at('08:0', '08:00:00'))).toEqual([['arrival must be a time like 08:00:00']]);
    });
});

describe('tripSummary', () => {
    it('is first departure and last arrival (null while unknown), then duration and stop count', () => {
        expect(tripSummary([at('07:59:30', '08:00:00'), at('08:05:00'), at('08:14:12', '08:20:00')])).toEqual({ start: '08:00:00', end: '08:14:12', details: '14 min 12 s, 3 stops' });
        expect(tripSummary([at('08:00:00'), at('')])).toEqual({ start: '08:00:00', end: null, details: '2 stops' });
    });
});

describe('tripStopTimesPayload', () => {
    it('keeps the times as entered, seconds and hours past 24 included, with the optional fields', () => {
        const last = at('25:10:07', '25:11:08');
        expect(tripStopTimesPayload([at('23:59:59'), { ...last, stopTime: { ...last.stopTime, pickupType: '1', dropOffType: '0', timepoint: '', shapeDistTraveled: '1.250' } }])).toEqual([
            { stop_sequence: 1, stop_id: 's', arrival_time: '23:59:59', departure_time: '23:59:59' },
            { stop_sequence: 2, stop_id: 's', arrival_time: '25:10:07', departure_time: '25:11:08', pickup_type: 1, drop_off_type: 0, shape_dist_traveled: 1.25 },
        ]);
    });

    it('keeps the stops in between without times, as empty times that are not a timepoint', () => {
        const exact = at(' ');
        const rows = tripStopTimesPayload([
            at('08:00:00'),
            { stopId: 'untouched', stopName: '' },
            { ...exact, stopTime: { ...exact.stopTime, timepoint: '1', pickupType: '1' } },
            at('08:10:00', ''),
            at('08:15:00'),
        ]);
        expect(rows.map(r => [r.stop_sequence, r.arrival_time, r.departure_time, r.timepoint])).toEqual([
            [1, '08:00:00', '08:00:00', undefined],
            [2, '', '', 0],
            [3, '', '', 0],
            [4, '08:10:00', '08:10:00', undefined],
            [5, '08:15:00', '08:15:00', undefined],
        ]);
        expect(rows[2].pickup_type).toBe(1);
    });
});

describe('the trips list', () => {
    const t = (text: string | null) => {
        if (!text) return { value: null };
        const [hour, minute, second = 0] = text.split(':').map(Number);
        return { value: { hour, minute, second } };
    };
    const trip = (id: string, routeId: string | null, times: [string | null, string | null][] = []): Trip => ({
        id: { value: id }, routeId, serviceId: 'wk',
        stopTimes: times.map(([arrival, departure], i) => ({ stopId: `s${i}`, arrivalTime: t(arrival), departureTime: t(departure) })),
    });
    const route = (id: string, name = ''): Route => ({ id: { value: id }, name: { value: name }, routeType: 3, stopIds: [], path: [], color: '#bf0603', edit: false });

    it('a trip runs from its first departure to its last arrival', () => {
        expect(tripTimeSpan(trip('a', 'R', [['08:00', '08:01'], ['08:10', '08:11'], ['08:20', '08:25']]))).toEqual({ start: 8 * 3600 + 60, end: 8 * 3600 + 20 * 60 });
        // Only one of a stop's times: that one
        expect(tripTimeSpan(trip('a', 'R', [['08:00', null], [null, '08:30']]))).toEqual({ start: 8 * 3600, end: 8 * 3600 + 30 * 60 });
        // No time at the first or the last stop, or no stops: no span
        expect(tripTimeSpan(trip('a', 'R', [[null, null], ['08:30', '08:30']]))).toBeNull();
        expect(tripTimeSpan(trip('a', 'R'))).toBeNull();
    });

    it('times past midnight show the clock time and the day (the saved time stays 25:10)', () => {
        expect(formatClockTime(8 * 3600 + 5 * 60)).toBe('08:05');
        expect(formatClockTime(25 * 3600 + 10 * 60)).toBe('01:10 (+1 day)');
        expect(formatClockTime(24 * 3600)).toBe('00:00 (+1 day)');
        expect(formatClockTime(49 * 3600)).toBe('01:00 (+2 days)');
        // Seconds are left out, not rounded
        expect(formatClockTime(8 * 3600 + 5 * 60 + 59)).toBe('08:05');
        const late = trip('late', 'R', [['24:50:00', '24:50:00'], ['25:10:00', '25:10:00']]);
        expect(late.stopTimes[1].arrivalTime.value).toEqual({ hour: 25, minute: 10, second: 0 });
        expect(formatClockTime(tripTimeSpan(late)!.end)).toBe('01:10 (+1 day)');
    });

    it('groups trips by route, in the routes tab order, then missing routes, then no route', () => {
        const routes = [route('R10'), route('R2'), route('R1')];
        const trips = [trip('t1', 'R10'), trip('t2', 'gone'), trip('t3', 'R2'), trip('t4', null), trip('t5', 'R2'), trip('t6', 'also-gone')];
        const groups = groupTripsByRoute(trips, routes);
        expect(groups.map(g => g.key)).toEqual(['route:R2', 'route:R10', 'missing:also-gone', 'missing:gone', 'none']);
        expect(groups.map(g => g.tripIndexes)).toEqual([[2, 4], [0], [5], [1], [3]]);
        expect(groups[0].route).toBe(routes[1]);
        expect(groups[2].route).toBeNull();
        expect(groups[4].routeId).toBeNull();
        // A route without trips has no group
        expect(groups.some(g => g.routeId === 'R1')).toBe(false);
    });

    it('sorts a group by first departure; trips without times last, ties by id', () => {
        const trips = [
            trip('t10', 'R', [['09:00', '09:00'], ['09:30', '09:30']]),
            trip('none-b', 'R'),
            trip('t2', 'R', [['07:00', '07:00'], ['07:30', '07:30']]),
            trip('night', 'R', [['24:30', '24:30'], ['25:10', '25:10']]),
            trip('none-a', 'R', [[null, null], ['08:00', '08:00']]),
            trip('t1', 'R', [['09:00', '09:00'], ['09:20', '09:20']]),
        ];
        const [group] = groupTripsByRoute(trips, [route('R')]);
        expect(group.tripIndexes.map(i => trips[i].id.value)).toEqual(['t2', 't1', 't10', 'night', 'none-a', 'none-b']);
    });

    it('handles 1,000 trips quickly', () => {
        const routes = Array.from({ length: 20 }, (_, i) => route(`R${i}`));
        const trips = Array.from({ length: 1000 }, (_, i) =>
            trip(`T${i}`, `R${i % 20}`, [[`${String(5 + (i % 18)).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}`, null], ['23:00', null]]));
        const start = performance.now();
        const groups = groupTripsByRoute(trips, routes);
        expect(performance.now() - start).toBeLessThan(100);
        expect(groups.reduce((n, g) => n + g.tripIndexes.length, 0)).toBe(1000);
    });
});
