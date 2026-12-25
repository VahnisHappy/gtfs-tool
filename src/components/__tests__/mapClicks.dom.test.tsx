// @vitest-environment jsdom
/**
 * Clicks on the stops on the map. While drawing the planner's area or setting
 * A, B or a via point, a click on a stop places the vertex or point where it
 * is (as a click on the map), never selects the stop, and stops can't be
 * dragged. Otherwise a stop click is the stops list's: it opens the stop, a
 * click on the open stop closes it again, and unsaved changes are asked about
 * first. The click that ends a drag is no click.
 * The real Map component on a stand-in for Mapbox (no WebGL in jsdom): markers
 * are plain elements, and a screen point (x, y) is at lng 100 + x/1000, lat 14 - y/1000.
 */

import '../../test/dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import type { ReactNode } from 'react';
import store from '../../store';
import { StopActions } from '../../store/actions';
import { closePlanner, closeStopDetail, openPlanner, setMode, setStationPlanPointA, startArea } from '../../store/slices/appSlice';
import Map from '../Map';
import StopContentDetail from '../organisms/StopContentDetail';
import UnsavedChangesProvider from '../organisms/UnsavedChangesProvider';
import type { Stop } from '../../types';

type MarkerProps = {
    longitude: number,
    latitude: number,
    draggable?: boolean,
    className?: string,
    children?: ReactNode,
    onClick?: (e: { originalEvent: MouseEvent }) => void,
    onDragStart?: () => void,
    onDrag?: (e: { lngLat: { lat: number, lng: number } }) => void,
    onDragEnd?: (e: { lngLat: { lat: number, lng: number } }) => void,
};

const fake = vi.hoisted(() => {
    const canvas = document.createElement('canvas');
    // Any other map method: a no-op
    const map: Record<string, unknown> = new Proxy({
        getCanvas: () => canvas,
        unproject: ([x, y]: [number, number]) => ({ lng: 100 + x / 1000, lat: 14 - y / 1000 }),
        project: ([lng, lat]: [number, number]) => ({ x: (lng - 100) * 1000, y: (14 - lat) * 1000 }),
        getCenter: () => ({ lng: 100.5, lat: 13.75 }),
        getZoom: () => 13,
        getPadding: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
        isStyleLoaded: () => false,
    } as Record<string, unknown>, {
        get: (target, key: string) => key in target ? target[key] : (key === 'then' ? undefined : () => undefined),
    });
    map.getMap = () => map;
    /** The latest props of each stop marker, by "lat,lng" */
    const markers = new globalThis.Map<string, MarkerProps>();
    return { map, markers };
});

vi.mock('react-map-gl/mapbox', async () => {
    const React = await import('react');
    const Map = React.forwardRef(function FakeMap(props: { onLoad?: () => void, children?: ReactNode }, ref) {
        React.useImperativeHandle(ref, () => fake.map);
        const { onLoad } = props;
        React.useEffect(() => { onLoad?.(); }, [onLoad]);
        return <div className="mapboxgl-map" data-testid="map">{props.children}</div>;
    });
    function Marker(props: MarkerProps) {
        fake.markers.set(`${props.latitude},${props.longitude}`, props);
        return (
            <div
                data-testid={`marker ${props.latitude},${props.longitude}`}
                data-draggable={String(!!props.draggable)}
                onClick={e => props.onClick?.({ originalEvent: e.nativeEvent })}
            >
                {props.children}
            </div>
        );
    }
    return { Map, Marker, NavigationControl: () => null, Source: () => null, Layer: () => null, useMap: () => ({ current: fake.map }) };
});

const stop = (id: string, lat: number, lng: number): Stop => ({ id: { value: id }, name: { value: id }, lat, lng });
const STOPS = [stop('siam', 13.75, 100.5), stop('chidlom', 13.744, 100.543)];

/** The stop's marker (the first at its position: a dragged stop's coordinate label comes after it) */
const marker = (s: Stop) => screen.getAllByTestId(`marker ${s.lat},${s.lng}`)[0];
/** A click at screen point (x, y) on the stop's marker */
const clickMarker = (s: Stop, x = 500, y = 250) => fireEvent.click(marker(s), { clientX: x, clientY: y });
const app = () => store.getState().appState;
const selected = () => store.getState().stopState.selectedIndex ?? null;

function renderEditor() {
    render(
        <Provider store={store}>
            <UnsavedChangesProvider>
                <Map />
                <StopContentDetail />
            </UnsavedChangesProvider>
        </Provider>,
    );
}

beforeEach(() => {
    store.dispatch(closePlanner());
    store.dispatch(closeStopDetail());
    store.dispatch(StopActions.setStops(STOPS));
    store.dispatch(StopActions.selectStop(null));
    fake.markers.clear();
});
afterEach(cleanup);

describe('drawing the planner area or points', () => {
    it('a click on a stop adds an area vertex where it is, without selecting the stop', () => {
        renderEditor();
        act(() => { store.dispatch(openPlanner()); store.dispatch(startArea()); });
        expect(app().mode).toBe('area');
        // No dragging while drawing
        expect(marker(STOPS[0]).dataset.draggable).toBe('false');

        clickMarker(STOPS[0], 501, 249);
        expect(app().areaVertices).toEqual([{ lng: 100.501, lat: 13.751 }]);
        expect(selected()).toBeNull();
        expect(app().isStopDetailOpen).toBe(false);
    });

    it('a click on a stop sets point A where it is, without selecting the stop', () => {
        renderEditor();
        act(() => { store.dispatch(openPlanner()); store.dispatch(setMode('pickA')); });

        clickMarker(STOPS[1], 543, 256);
        expect(app().stationPlanPointA).toEqual({ lng: 100.543, lat: 13.744 });
        // As after a map click: picking ends
        expect(app().mode).toBe('view');
        expect(selected()).toBeNull();
        expect(app().isStopDetailOpen).toBe(false);
    });

    it('stops can be dragged again once drawing ends', () => {
        renderEditor();
        act(() => {
            store.dispatch(openPlanner());
            store.dispatch(setStationPlanPointA({ lat: 13.7, lng: 100.4 }));
            store.dispatch(setMode('pickB'));
        });
        // The planner closes (its mode ends); the stop's panel opens: its marker can move
        act(() => { store.dispatch(closePlanner()); });
        clickMarker(STOPS[0]);
        expect(app().isStopDetailOpen).toBe(true);
        expect(marker(STOPS[0]).dataset.draggable).toBe('true');
    });
});

describe('clicking a stop', () => {
    it('opens it; a click on it again closes it and deselects it', () => {
        renderEditor();
        clickMarker(STOPS[0]);
        expect(selected()).toBe(0);
        expect(app().isStopDetailOpen).toBe(true);
        expect(app().selectedStop).toMatchObject({ mode: 'edit', stopIndex: 0 });

        clickMarker(STOPS[0]);
        expect(app().isStopDetailOpen).toBe(false);
        expect(selected()).toBeNull();
    });

    it('the click that ends a drag neither closes nor deselects it', async () => {
        renderEditor();
        clickMarker(STOPS[0]);
        const props = fake.markers.get(`${STOPS[0].lat},${STOPS[0].lng}`)!;
        expect(props.draggable).toBe(true);

        act(() => {
            props.onDragStart?.();
            props.onDragEnd?.({ lngLat: { lat: 13.752, lng: 100.502 } });
        });
        // The browser's click on release
        fireEvent.click(marker(store.getState().stopState.data[0]));
        // Not taken as a click on the open stop: no question about discarding the move
        expect(screen.queryByRole('button', { name: 'discard' })).toBeNull();
        expect(app().isStopDetailOpen).toBe(true);
        expect(selected()).toBe(0);
        expect(store.getState().stopState.data[0]).toMatchObject({ lat: 13.752, lng: 100.502 });

        // The next click is a click again: the move is unsaved, so closing asks first
        clickMarker(store.getState().stopState.data[0]);
        expect(await screen.findByRole('button', { name: 'discard' })).toBeTruthy();
    });

    it('with unsaved changes, asks before closing it or opening another stop', async () => {
        const user = userEvent.setup();
        renderEditor();
        clickMarker(STOPS[0]);
        const name = screen.getByLabelText('stop name') as HTMLInputElement;
        await user.clear(name);
        await user.type(name, 'Siam Square');

        clickMarker(STOPS[0]);
        expect(await screen.findByRole('button', { name: 'discard' })).toBeTruthy();
        // Keep editing: nothing changed
        await user.click(screen.getByRole('button', { name: /keep editing/ }));
        expect(app().isStopDetailOpen).toBe(true);
        expect(selected()).toBe(0);

        clickMarker(STOPS[1]);
        await user.click(await screen.findByRole('button', { name: 'discard' }));
        expect(app().selectedStop).toMatchObject({ mode: 'edit', stopIndex: 1 });
        expect(selected()).toBe(1);
    });
});
