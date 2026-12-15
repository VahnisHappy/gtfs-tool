// @vitest-environment jsdom
/**
 * Opening or closing a panel never moves the map: no camera call, no padding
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
import { MapActions } from '../../store/actions';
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

const cameraCalls = () => [fake.easeTo, fake.flyTo, fake.jumpTo, fake.fitBounds, fake.setPadding].reduce((n, f) => n + f.mock.calls.length, 0);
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
