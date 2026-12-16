/**
 * What each detail panel needs before save turns on.
 */
import { describe, expect, it } from 'vitest';
import { calendarMissing, routeMissing, stopMissing, tripMissing } from '../saveRequirements';

const noDays = [0, 0, 0, 0, 0, 0, 0];

describe('ids', () => {
    it('must be typed: an empty id is missing (the suggested id is only a placeholder)', () => {
        expect(stopMissing({ id: ' ', name: 'Siam', lat: 13.7, lon: 100.5 })).toEqual(['stop id']);
        expect(routeMissing({ id: '', name: 'Silom', routeType: 3, stopCount: 2 })).toEqual(['route id']);
        expect(calendarMissing({ id: '', startDate: '2026-01-01', endDate: '2026-01-02', days: [1, 0, 0, 0, 0, 0, 0], exceptions: [] }))
            .toEqual(['service id']);
        expect(tripMissing({ id: '', routeId: 'R1', serviceId: 'wk', stopSequence: [{ stopTime: { arrivalTime: '08:00', departureTime: '08:00' } }] }))
            .toEqual(['trip id']);
    });
});

describe('stop', () => {
    it('needs a name and a position in range', () => {
        expect(stopMissing({ id: 'x', name: ' ', lat: null, lon: null })).toEqual(['stop name', 'location']);
        expect(stopMissing({ id: 'x', name: 'Siam', lat: 95, lon: 100 })).toEqual(['location']);
        expect(stopMissing({ id: 'x', name: 'Siam', lat: 13.7, lon: 100.5 })).toEqual([]);
    });
});

describe('route', () => {
    it('needs a name, a type and at least 2 stops', () => {
        expect(routeMissing({ id: 'x', name: '', routeType: '', stopCount: 1 })).toEqual(['route name', 'route type', '2 stops']);
        expect(routeMissing({ id: 'x', name: 'Silom', routeType: 3, stopCount: 2 })).toEqual([]);
        expect(routeMissing({ id: 'x', name: 'Silom', routeType: '0', stopCount: 2 })).toEqual([]);
    });
});

describe('calendar', () => {
    it('needs both dates, end not before start', () => {
        expect(calendarMissing({ id: 'x', startDate: '', endDate: '', days: [0, 1, 0, 0, 0, 0, 0], exceptions: [] })).toEqual(['start date', 'end date']);
        expect(calendarMissing({ id: 'x', startDate: '2026-02-01', endDate: '2026-01-31', days: [0, 1, 0, 0, 0, 0, 0], exceptions: [] }))
            .toEqual(['end date on or after start date']);
        expect(calendarMissing({ id: 'x', startDate: '2026-01-01', endDate: '2026-01-01', days: [0, 1, 0, 0, 0, 0, 0], exceptions: [] })).toEqual([]);
    });

    it('needs an operating day or an added (type 1) exception date', () => {
        const dates = { startDate: '2026-01-01', endDate: '2026-12-31' };
        expect(calendarMissing({ id: 'x', ...dates, days: noDays, exceptions: [] })).toEqual(['an operating day or added date']);
        // A removed date (type 2), or an added one without a date, doesn't count
        expect(calendarMissing({ id: 'x', ...dates, days: noDays, exceptions: [{ date: '2026-05-01', type: '2' }, { date: null, type: '1' }] }))
            .toEqual(['an operating day or added date', 'a date for every exception']);
        expect(calendarMissing({ id: 'x', ...dates, days: noDays, exceptions: [{ date: '2026-05-01', type: '1' }] })).toEqual([]);
    });

    it('needs a date and a type for every exception, each date once', () => {
        const weekday = { id: 'x', startDate: '2026-01-01', endDate: '2026-12-31', days: [0, 1, 0, 0, 0, 0, 0] };
        expect(calendarMissing({ ...weekday, exceptions: [{ date: '', type: '2' }, { date: '2026-05-01', type: '' }] }))
            .toEqual(['a date for every exception', 'service added or removed for every exception']);
        expect(calendarMissing({ ...weekday, exceptions: [{ date: '2026-05-01', type: '1' }, { date: '2026-05-01', type: '2' }] }))
            .toEqual(['exception dates listed only once']);
        expect(calendarMissing({ ...weekday, exceptions: [{ date: '2026-05-01', type: '1' }, { date: '2026-05-02', type: '2' }] })).toEqual([]);
    });
});

describe('trip', () => {
    const times = (arrivalTime: string, departureTime: string) => ({ stopTime: { arrivalTime, departureTime } });

    it('needs a route, a calendar and the first and last stop times', () => {
        expect(tripMissing({ id: 'x', routeId: '', serviceId: '', stopSequence: [] })).toEqual(['route', 'calendar', 'first and last stop times']);
        const sequence = [times('08:00:00', '08:01'), {}, times('', '08:30:00')];
        expect(tripMissing({ id: 'x', routeId: 'R1', serviceId: 'weekday', stopSequence: sequence })).toEqual(['last stop times']);
        sequence[2] = times('25:10:00', '25:10:00');
        // Middle stops may stay empty; hours past 24 are fine (GTFS)
        expect(tripMissing({ id: 'x', routeId: 'R1', serviceId: 'weekday', stopSequence: sequence })).toEqual([]);
        expect(tripMissing({ id: 'x', routeId: 'R1', serviceId: 'weekday', stopSequence: [times('8:0', '08:00'), times('09:00', '09:00')] }))
            .toEqual(['first stop times', 'stop times as HH:MM:SS']);
        // No time before the one it follows
        expect(tripMissing({ id: 'x', routeId: 'R1', serviceId: 'weekday', stopSequence: [times('09:00:00', '09:00:00'), times('08:59:59', '09:10:00')] }))
            .toEqual(['stop times in order']);
    });
});
