import { describe, expect, it, vi } from 'vitest';
import routeSlice from '../../store/slices/routeSlice';
import { planRouteShape, reshapeRoutesForMovedStop, rerouteMovedStop, routeStopSegments, stopVertexIndices } from '../routeShape';
import type { SegmentRouter, ShapeStop } from '../routeShape';
import type { Point, Route } from '../../types';

const stopsById = new Map([
    ['s1', { lat: 13.70, lng: 100.50 }],
    ['s2', { lat: 13.71, lng: 100.51 }],
    ['s3', { lat: 13.72, lng: 100.52 }],
    ['s4', { lat: 13.73, lng: 100.53 }],
]);
/** An imported GTFS shape: many points, not what OSRM would give */
const gtfsShape: Point[] = Array.from({ length: 40 }, (_, i) => ({ lat: 13.70 + i * 0.00075, lng: 100.50 + i * 0.00075 }));
const opened = { stopIds: ['s1', 's2', 's3'], path: gtfsShape };

describe('the edited route keeps its shape unless its stop sequence changes', () => {
    it('opening an imported GTFS route keeps its stored shape (no routing)', () => {
        expect(planRouteShape({ stopIds: ['s1', 's2', 's3'], opened, stopsById })).toEqual({ kind: 'keep', path: gtfsShape });
    });

    it('a rename or colour change saves the original shape', () => {
        const imported: Route = {
            id: { value: 'r1', error: false }, name: { value: '12', error: false }, routeType: 3, color: '#ff0000',
            stopIds: opened.stopIds, path: gtfsShape, edit: false, isNew: false,
        };
        let state = routeSlice.reducer({ data: [imported], currentRoute: null }, routeSlice.actions.startEditingRoute(0));
        state = routeSlice.reducer(state, routeSlice.actions.updateRouteName('12 express'));
        state = routeSlice.reducer(state, routeSlice.actions.setRouteColor('#00ff00'));
        const edited = state.data[0];
        const plan = planRouteShape({ stopIds: edited.stopIds, opened, stopsById });
        expect(plan).toEqual({ kind: 'keep', path: gtfsShape });
        // What the panel saves as route_path (and shapes.txt exports)
        expect(edited.path).toBe(gtfsShape);
    });

    it('a reorder, an added stop or a removed stop is routed again', () => {
        for (const stopIds of [['s2', 's1', 's3'], ['s1', 's2', 's3', 's4'], ['s1', 's3']]) {
            const plan = planRouteShape({ stopIds, opened, stopsById });
            expect(plan.kind).toBe('route');
            if (plan.kind === 'route') expect(plan.stops.map(s => s.id)).toEqual(stopIds);
        }
    });

    it('going back to the opened sequence restores the opened shape', () => {
        expect(planRouteShape({ stopIds: ['s1', 's2', 's3'], opened, stopsById }).kind).toBe('keep');
    });

    it('a new route, or one with no stored shape, is routed; fewer than two stops have none', () => {
        expect(planRouteShape({ stopIds: ['s1', 's2'], opened: null, stopsById }).kind).toBe('route');
        expect(planRouteShape({ stopIds: ['s1', 's2'], opened: { stopIds: ['s1', 's2'], path: [] }, stopsById }).kind).toBe('route');
        expect(planRouteShape({ stopIds: ['s1'], opened: null, stopsById })).toEqual({ kind: 'clear' });
        expect(planRouteShape({ stopIds: ['s1', 'missing'], opened: null, stopsById })).toEqual({ kind: 'clear' });
    });
});

describe('routing stop to stop', () => {
    const stops = ['s1', 's2', 's3', 's4'].map(id => ({ id, point: stopsById.get(id)! }));
    const mid = (a: Point, b: Point): Point => ({ lat: (a.lat + b.lat) / 2, lng: (a.lng + b.lng) / 2 + 0.001 });

    it('joins the segments without repeating the stops between them', async () => {
        const route = vi.fn(async (a: Point, b: Point) => [a, mid(a, b), b]);
        const { path, failed } = await routeStopSegments(stops, route);
        expect(failed).toEqual([]);
        expect(path).toHaveLength(7);
        expect(path[0]).toEqual(stops[0].point);
        expect(path[6]).toEqual(stops[3].point);
    });

    it('a failed segment is not skipped: it becomes a straight line and is reported by name', async () => {
        const route = vi.fn(async (a: Point, b: Point) => {
            if (a === stops[1].point) return null; // no route s2 → s3
            if (a === stops[2].point) throw new Error('HTTP 503'); // request fails s3 → s4
            return [a, mid(a, b), b];
        });
        const { path, failed } = await routeStopSegments(stops, route);
        expect(failed).toEqual([
            { index: 1, fromId: 's2', toId: 's3' },
            { index: 2, fromId: 's3', toId: 's4' },
        ]);
        // s1 → (mid) → s2 → s3 straight → s4 straight: continuous, every stop on it
        expect(path).toEqual([stops[0].point, mid(stops[0].point, stops[1].point), stops[1].point, stops[2].point, stops[3].point]);
    });
});

describe('a moved stop re-routes only the segments touching it', () => {
    /** An imported GTFS shape: 101 points with a wobble, running on before s1 and past s4 */
    const shape: Point[] = Array.from({ length: 101 }, (_, i) => ({
        lat: +(13.69 + i * 0.0005).toFixed(6),
        lng: +(100.49 + i * 0.0005 + (i % 3) * 0.00001).toFixed(6),
    }));
    const original = JSON.stringify(shape);
    const stops: ShapeStop[] = [
        { id: 's1', point: shape[20] },
        { id: 's2', point: shape[40] },
        { id: 's3', point: shape[60] },
        { id: 's4', point: shape[80] },
    ];
    /** A router that marks its points, so routed parts can be told apart */
    const router = () => vi.fn<SegmentRouter>(async (from, to) => [
        { ...from }, { lat: (from.lat + to.lat) / 2, lng: (from.lng + to.lng) / 2 + 0.001 }, { ...to },
    ]);
    const bytes = (points: Point[]) => JSON.stringify(points);

    it('places each stop on the shape point it sits on', () => {
        expect(stopVertexIndices(shape, stops.map(s => s.point))).toEqual([20, 40, 60, 80]);
    });

    it('a middle stop: only previous → it and it → next are routed', async () => {
        const route = router();
        const to = { lat: 13.7105, lng: 100.512 };
        const { path, failed } = await rerouteMovedStop({ path: shape, stops, movedId: 's2', to, route });
        expect(failed).toEqual([]);
        expect(route.mock.calls).toEqual([[stops[0].point, to], [to, stops[2].point]]);
        // Before s1 and from s3 on, the imported shape is kept point for point
        expect(bytes(path.slice(0, 20))).toBe(bytes(shape.slice(0, 20)));
        path.slice(0, 20).forEach((p, i) => expect(p).toBe(shape[i]));
        expect(bytes(path.slice(-41))).toBe(bytes(shape.slice(60)));
        path.slice(-40).forEach((p, i) => expect(p).toBe(shape[61 + i]));
        expect(path).toContainEqual(to);
        expect(JSON.stringify(shape)).toBe(original);
    });

    it('the first stop: only first → second is routed, and the shape before it goes', async () => {
        const route = router();
        const to = { lat: 13.6995, lng: 100.503 };
        const { path } = await rerouteMovedStop({ path: shape, stops, movedId: 's1', to, route });
        expect(route.mock.calls).toEqual([[to, stops[1].point]]);
        expect(path[0]).toEqual(to);
        expect(bytes(path.slice(-61))).toBe(bytes(shape.slice(40)));
        path.slice(-60).forEach((p, i) => expect(p).toBe(shape[41 + i]));
        expect(JSON.stringify(shape)).toBe(original);
    });

    it('the last stop: only second-to-last → last is routed, and the shape after it goes', async () => {
        const route = router();
        const to = { lat: 13.7305, lng: 100.533 };
        const { path } = await rerouteMovedStop({ path: shape, stops, movedId: 's4', to, route });
        expect(route.mock.calls).toEqual([[stops[2].point, to]]);
        expect(path[path.length - 1]).toEqual(to);
        expect(bytes(path.slice(0, 61))).toBe(bytes(shape.slice(0, 61)));
        path.slice(0, 61).forEach((p, i) => expect(p).toBe(shape[i]));
        expect(JSON.stringify(shape)).toBe(original);
    });

    it('a segment that fails is a straight line, and reported', async () => {
        const to = { lat: 13.7105, lng: 100.512 };
        const route = vi.fn<SegmentRouter>(async (from, end) => (end === to ? null : [from, end]));
        const { path, failed } = await rerouteMovedStop({ path: shape, stops, movedId: 's2', to, route });
        expect(failed).toEqual([{ index: 0, fromId: 's1', toId: 's2' }]);
        // s1, then straight to the moved stop
        expect(path.slice(19, 22)).toEqual([shape[19], shape[20], to]);
        expect(bytes(path.slice(-41))).toBe(bytes(shape.slice(60)));
    });

    it('a loop that passes a stop twice matches each visit', () => {
        const out = Array.from({ length: 11 }, (_, i) => ({ lat: 13.7 + i * 0.001, lng: 100.5 }));
        const loop = [...out, ...out.slice(0, -1).reverse().map(p => ({ ...p, lng: p.lng + 0.00001 }))];
        expect(stopVertexIndices(loop, [out[0], out[10], out[0]])).toEqual([0, 10, 20]);
    });

    it('only the routes using the stop are reshaped, from where their shape passes it', async () => {
        const route = router();
        const to = { lat: 13.7105, lng: 100.512 };
        const byId = new Map(stops.map(s => [s.id, s.point]));
        // The stops already hold the new position; the shape still passes the old one
        byId.set('s2', to);
        const routes = [
            { id: { value: 'r1' }, stopIds: ['s1', 's2', 's3', 's4'], path: shape },
            { id: { value: 'r2' }, stopIds: ['s1', 's3'], path: shape },
        ];
        const reshaped = await reshapeRoutesForMovedStop({ routes, stopsById: byId, stopId: 's2', from: stops[1].point, to, route });
        expect(reshaped.map(r => r.routeId)).toEqual(['r1']);
        expect(route).toHaveBeenCalledTimes(2);
        expect(bytes(reshaped[0].path.slice(-41))).toBe(bytes(shape.slice(60)));
    });
});
