/**
 * What each detail panel needs before save turns on (the "to save: …" hint).
 */
import { describe, expect, it } from 'vitest';
import { calendarMissing, routeMissing, saveHint, stopMissing, tripMissing } from '../saveRequirements';

const noDays = [0, 0, 0, 0, 0, 0, 0];

describe('saveHint', () => {
    it('lists what is missing, or nothing', () => {
        expect(saveHint(['stop name', 'location'])).toBe('to save: stop name, location');
        expect(saveHint([])).toBeNull();
    });
});

describe('stop', () => {
    it('needs a name and a position in range', () => {
        expect(stopMissing({ name: ' ', lat: null, lon: null })).toEqual(['stop name', 'location']);
        expect(stopMissing({ name: 'Siam', lat: 95, lon: 100 })).toEqual(['location']);
        expect(stopMissing({ name: 'Siam', lat: 13.7, lon: 100.5 })).toEqual([]);
    });
});

describe('route', () => {
    it('needs a name, a type and at least 2 stops', () => {
        expect(routeMissing({ name: '', routeType: '', stopCount: 1 })).toEqual(['route name', 'route type', '2 stops']);
        expect(routeMissing({ name: 'Silom', routeType: 3, stopCount: 2 })).toEqual([]);
        expect(routeMissing({ name: 'Silom', routeType: '0', stopCount: 2 })).toEqual([]);
    });
});

describe('calendar', () => {
    it('needs both dates, end not before start', () => {
        expect(calendarMissing({ startDate: '', endDate: '', days: [0, 1, 0, 0, 0, 0, 0], exceptions: [] })).toEqual(['start date', 'end date']);
        expect(calendarMissing({ startDate: '2026-02-01', endDate: '2026-01-31', days: [0, 1, 0, 0, 0, 0, 0], exceptions: [] }))
            .toEqual(['end date on or after start date']);
        expect(calendarMissing({ startDate: '2026-01-01', endDate: '2026-01-01', days: [0, 1, 0, 0, 0, 0, 0], exceptions: [] })).toEqual([]);
    });

    it('needs an operating day or an added (type 1) exception date', () => {
        const dates = { startDate: '2026-01-01', endDate: '2026-12-31' };
        expect(calendarMissing({ ...dates, days: noDays, exceptions: [] })).toEqual(['an operating day or added date']);
        // A removed date (type 2), or an added one without a date, doesn't count
        expect(calendarMissing({ ...dates, days: noDays, exceptions: [{ date: '2026-05-01', type: '2' }, { date: null, type: '1' }] }))
            .toEqual(['an operating day or added date']);
        expect(calendarMissing({ ...dates, days: noDays, exceptions: [{ date: '2026-05-01', type: '1' }] })).toEqual([]);
    });
});

describe('trip', () => {
    const times = (arrivalTime: string, departureTime: string) => ({ stopTime: { arrivalTime, departureTime } });

    it('needs a route, a calendar and the first and last stop times', () => {
        expect(tripMissing({ routeId: '', serviceId: '', stopSequence: [] })).toEqual(['route', 'calendar', 'first and last stop times']);
        const sequence = [times('08:00:00', '08:01'), {}, times('', '08:30:00')];
        expect(tripMissing({ routeId: 'R1', serviceId: 'weekday', stopSequence: sequence })).toEqual(['last stop times']);
        sequence[2] = times('25:10:00', '25:10:00');
        // Middle stops may stay empty; hours past 24 are fine (GTFS)
        expect(tripMissing({ routeId: 'R1', serviceId: 'weekday', stopSequence: sequence })).toEqual([]);
        expect(tripMissing({ routeId: 'R1', serviceId: 'weekday', stopSequence: [times('8:0', '08:00'), times('09:00', '09:00')] }))
            .toEqual(['first stop times']);
    });
});
