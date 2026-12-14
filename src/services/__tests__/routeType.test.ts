import { describe, expect, it } from 'vitest';
import { routeTypeOptions } from '../../data';
import { createField } from '../../factory';
import { routeToCreatePayload, routeToUpdatePayload } from '../routeMapper';

describe('route types', () => {
    it('show lowercase labels', () => {
        for (const { label } of routeTypeOptions) expect(label).toBe(label.toLowerCase());
        expect(routeTypeOptions.find(o => o.value === 3)?.label).toBe('bus');
    });

    it('keep the numeric GTFS route_type codes', () => {
        expect(routeTypeOptions.map(o => o.value)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    });

    it('save (and so export) the numeric code, never the label', () => {
        for (const option of routeTypeOptions) {
            // The select hands back its value as a string; the route form stores Number(value)
            const routeType = Number(String(option.value));
            const form = { id: createField('R1'), routeName: createField('1'), routeType };
            for (const payload of [routeToCreatePayload(form), routeToUpdatePayload(form)]) {
                expect(payload.route_type).toBe(option.value);
                expect(typeof payload.route_type).toBe('number');
            }
        }
    });
});
