// @vitest-environment jsdom
/**
 * Opening or closing a panel never moves the map (unless it covers the selected
 * stop: then a pan just big enough, same zoom): no camera call, no padding
 * change, the same centre and zoom (map.getCenter() / getZoom() before and
 * after). Zoom-to still keeps its target clear of the panels, by an offset
 * (flyTo) or a fitBounds padding that only shapes that one camera move.
 * MapDisplay runs on a stand-in for Mapbox (no WebGL in jsdom) that records
 * every camera call.
 */

import '../../test/dom';
import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { Provider } from 'react-redux';
import store from '../../store';
import {
    closeRouteDetail, closeStopDetail, closeTripDetail, openRouteDetail, openStopDetail, openTripDetail,
} from '../../store/slices/appSlice';
import { MapActions, StopActions } from '../../store/actions';
import MapDisplay from '../organisms/MapDisplay';
import { PANEL_WIDTH } from '../../services/mapFocus';

/** The stand-in map: a centre, a zoom and a padding that only camera calls change */
const fake = vi.hoisted(() => {
    const state = { center: { lng: 100.5, lat: 13.75 }, zoom: 13, padding: { top: 0, right: 0, bottom: 0, left: 0 } };
    const camera = () => vi.fn((options?: { center?: [number, number], zoom?: number, padding?: typeof state.padding }) => {
        if (options?.center) state.center = { lng: options.center[0], lat: options.center[1] };
        if (options?.zoom !== undefined) state.zoom = options.zoom;
        // Mapbox keeps an easeTo / flyTo / jumpTo padding as the map's padding
        if (options?.padding) state.padding = options.padding;
    });
    const map = {
        state,
        easeTo: camera(),
        flyTo: camera(),
        jumpTo: camera(),
        // fitBounds uses its padding for that one camera move only
        fitBounds: vi.fn<(bounds: unknown, options?: { padding?: typeof state.padding }) => void>(),
        setPadding: vi.fn((padding: typeof state.padding) => { state.padding = padding; }),
        getCenter: () => ({ ...state.center }),
        getZoom: () => state.zoom,
        getPadding: () => ({ ...state.padding }),
        resize: vi.fn(),
        // 1000 px per degree around the point (0, 0) of the screen
        project: ([lng, lat]: [number, number]) => ({ x: (lng - 100) * 1000, y: (14 - lat) * 1000 }),
        panBy: vi.fn<(offset: [number, number], options?: object) => void>(),
        isStyleLoaded: () => true,
        getSource: () => undefined,
    };
    return { ...map, getMap: () => map };
});

vi.mock('react-map-gl/mapbox', async () => {
    const React = await import('react');
    const Map = React.forwardRef(function FakeMap(props: { onLoad?: () => void, children?: React.ReactNode }, ref) {
        React.useImperativeHandle(ref, () => fake);
        const { onLoad } = props;
        React.useEffect(() => { onLoad?.(); }, [onLoad]);
        return <div data-testid="map">{props.children}</div>;
    });
    return { Map, NavigationControl: () => null };
});

const cameraCalls = () => [fake.easeTo, fake.flyTo, fake.jumpTo, fake.fitBounds, fake.setPadding, fake.panBy].reduce((n, f) => n + f.mock.calls.length, 0);
const view = () => ({ center: fake.getCenter(), zoom: fake.getZoom(), padding: fake.getPadding() });

beforeEach(() => {
    store.dispatch(closeStopDetail());
    store.dispatch(closeRouteDetail());
    store.dispatch(closeTripDetail());
    render(<Provider store={store}><MapDisplay /></Provider>);
    vi.clearAllMocks();
});
afterEach(cleanup);

describe('opening and closing a panel', () => {
    it.each([
        ['stop', () => openStopDetail({ mode: 'edit', id: { value: 's1' }, name: { value: 'Siam' }, lat: 13.7455, lng: 100.5341, stopIndex: 0 }), closeStopDetail],
        ['route', () => openRouteDetail({ mode: 'edit', id: { value: 'R1' }, name: { value: 'R1' }, routeType: 3, stopIds: [], path: [], color: '#000', edit: false, routeIndex: 0 }), closeRouteDetail],
        ['trip', () => openTripDetail({ mode: 'edit', id: { value: 'T1' }, routeId: 'R1', serviceId: 'wk', stopTimes: [], tripIndex: 0 }), closeTripDetail],
    ])('%s panel: the map keeps its centre, zoom and padding', (_kind, openIt, closeIt) => {
        const before = view();
        act(() => { store.dispatch(openIt()); });
        expect(view()).toEqual(before);
        act(() => { store.dispatch(closeIt()); });
        expect(view()).toEqual(before);
        expect(cameraCalls()).toBe(0);
    });
});

describe('zoom-to', () => {
    const width = 1440;
    /** Where the target lands across the map, from the flyTo offset */
    const targetX = () => {
        const [{ offset }] = fake.flyTo.mock.calls.at(-1) as unknown as [{ offset: [number, number] }];
        return width / 2 + offset[0];
    };
    const leftPanelEdge = 12 + PANEL_WIDTH.left;
    const rightPanelEdge = width - 12 - PANEL_WIDTH.right;

    it('"zoom to stop" with its panel open puts the stop between both panels, without touching the map padding', () => {
        act(() => { store.dispatch(openStopDetail({ mode: 'edit', id: { value: 's1' }, name: { value: 'Siam' }, lat: 13.7455, lng: 100.5341, stopIndex: 0 })); });
        act(() => { store.dispatch(MapActions.flyToLocation({ lat: 13.7455, lng: 100.5341, zoom: 16 })); });
        expect(fake.flyTo).toHaveBeenCalledTimes(1);
        expect(fake.flyTo.mock.calls[0][0]).toMatchObject({ center: [100.5341, 13.7455], zoom: 16 });
        expect(fake.flyTo.mock.calls[0][0]).not.toHaveProperty('padding');
        expect(targetX()).toBeGreaterThan(leftPanelEdge);
        expect(targetX()).toBeLessThan(rightPanelEdge);
        // In the middle of the visible part
        expect(targetX()).toBe((344 + (width - 362)) / 2);
        expect(fake.getPadding()).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
    });

    it('with no right panel, the target is centred right of the left panel', () => {
        act(() => { store.dispatch(MapActions.flyToLocation({ lat: 13.7, lng: 100.5 })); });
        expect(targetX()).toBe((344 + width) / 2);
    });

    it('fitting a route keeps clear of both panels (fitBounds padding only)', () => {
        act(() => { store.dispatch(openRouteDetail({ mode: 'edit', id: { value: 'R1' }, name: { value: 'R1' }, routeType: 3, stopIds: [], path: [], color: '#000', edit: false, routeIndex: 0 })); });
        act(() => { store.dispatch(MapActions.setBound([100.5, 13.7, 100.6, 13.8])); });
        expect(fake.fitBounds.mock.calls[0][1]).toMatchObject({ padding: { left: 344 + 24, right: 362 + 24, top: 64, bottom: 40 } });
        expect(fake.getPadding()).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
    });
});

describe('a selected stop under a panel', () => {
    /** A side panel's place on the screen (jsdom has no layout) */
    const panel = (left: number, top: number, width: number, height: number) => {
        const el = document.createElement('div');
        el.dataset.coversMap = 'panel';
        el.getBoundingClientRect = () => new DOMRect(left, top, width, height);
        document.body.append(el);
        return el;
    };
    const select = (index: number) => act(() => { store.dispatch(StopActions.selectStop(index)); });
    const stop = (id: string, x: number, y: number) => ({ id: { value: id }, name: { value: id }, lng: 100 + x / 1000, lat: 14 - y / 1000 });
    let panels: HTMLElement[] = [];

    beforeEach(() => {
        vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1440);
        vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(900);
        panels = [panel(12, 12, 320, 700), panel(1090, 12, 338, 500)];
        act(() => { store.dispatch(StopActions.setStops([stop('left', 300, 300), stop('right', 1110, 300), stop('visible', 700, 300), stop('off', -500, 300)])); });
    });
    afterEach(() => {
        panels.forEach(p => p.remove());
        act(() => { store.dispatch(StopActions.selectStop(null)); store.dispatch(StopActions.setStops([])); });
        vi.restoreAllMocks();
    });

    it('is panned out beside it, without a zoom', () => {
        select(0);
        expect(fake.panBy).toHaveBeenCalledTimes(1);
        // From x 300 to 354: 22 px right of the left panel's edge
        expect(fake.panBy.mock.calls[0][0][0]).toBeCloseTo(-54);
        expect(fake.panBy.mock.calls[0][0][1]).toBeCloseTo(0);
        select(1);
        expect(fake.panBy.mock.calls[1][0][0]).toBeCloseTo(42);
        expect(cameraCalls()).toBe(2);
    });

    it('is left alone when it is visible or off screen', () => {
        select(2);
        select(3);
        expect(cameraCalls()).toBe(0);
    });

    it('is panned out when its panel opens over it', () => {
        panels[1].remove();
        select(1);
        expect(cameraCalls()).toBe(0);
        panels[1] = panel(1090, 12, 338, 500);
        act(() => { store.dispatch(openStopDetail({ mode: 'edit', ...stop('right', 1110, 300), stopIndex: 1 })); });
        expect(fake.panBy).toHaveBeenCalledTimes(1);
        // Closing it moves nothing
        act(() => { store.dispatch(closeStopDetail()); });
        expect(cameraCalls()).toBe(1);
    });
});
