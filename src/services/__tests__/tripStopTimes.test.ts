/**
 * A trip's stop times: reading and formatting, what is wrong with them, the
 * summary line and the stop_times that are saved (and exported as they are).
 */
import { describe, expect, it } from 'vitest';
import { formatDuration, normalizeTime, secondsToTime, timeToSeconds } from '../gtfsTime';
import { stopTimeProblems, tripStopTimesPayload, tripSummary } from '../tripStopTimes';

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
    it('is first departure → last arrival · duration · stop count', () => {
        expect(tripSummary([at('07:59:30', '08:00:00'), at('08:05:00'), at('08:14:12', '08:20:00')])).toBe('08:00:00 → 08:14:12 · 14 min 12 s · 3 stops');
        expect(tripSummary([at('08:00:00'), at('')])).toBe('08:00:00 → – · 2 stops');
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
