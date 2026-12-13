import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api';
import { freeNumbers, numberedId, routeIdInUse } from '../uniqueIds';
import { planRouteDefaults, planStopLabels } from '../planSave';

describe('free ids', () => {
    it('numbers ids with three digits', () => {
        expect(numberedId('route', 7)).toBe('route_007');
        expect(numberedId('route', 1234)).toBe('route_1234');
    });

    it('skips taken ids', () => {
        expect(freeNumbers('route', 3, ['route_001', 'route_003'])).toEqual([2, 4, 5]);
        expect(freeNumbers('station', 2, ['station_005'], 4)).toEqual([4, 6]);
    });

    it('the default planned route is the first free route_NNN', () => {
        expect(planRouteDefaults([])).toEqual({ id: 'route_001', name: 'Route 1' });
        expect(planRouteDefaults(['route_001', 'route_002', 'R12'])).toEqual({ id: 'route_003', name: 'Route 3' });
    });

    it('planned stops are numbered after the existing ones, skipping taken ids', () => {
        // Unchanged numbering when nothing collides
        expect(planStopLabels('station', 'Station', 2, ['a', 'b'])).toEqual([
            { id: 'station_003', name: 'Station 3' },
            { id: 'station_004', name: 'Station 4' },
        ]);
        // After a deletion the count no longer gives a free number
        expect(planStopLabels('station', 'Station', 2, ['station_001', 'station_003'])).toEqual([
            { id: 'station_004', name: 'Station 4' },
            { id: 'station_005', name: 'Station 5' },
        ]);
    });
});

describe('routeIdInUse', () => {
    it('a loaded route id is in use without asking the server', async () => {
        const lookup = vi.fn();
        expect(await routeIdInUse('route_001', ['route_001'], lookup)).toBe(true);
        expect(lookup).not.toHaveBeenCalled();
    });

    it('asks the server for ids not loaded: found → in use, 404 → free', async () => {
        expect(await routeIdInUse('route_002', [], async () => ({ route_id: 'route_002' }))).toBe(true);
        expect(await routeIdInUse('route_002', [], async () => { throw new ApiError(404, 'not found'); })).toBe(false);
    });

    it('passes on other errors, since the id cannot be confirmed free', async () => {
        await expect(routeIdInUse('route_002', [], async () => { throw new ApiError(500, 'down'); })).rejects.toThrow('down');
    });
});
