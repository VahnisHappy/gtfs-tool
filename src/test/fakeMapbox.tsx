/* eslint-disable react-refresh/only-export-components -- a test stand-in for react-map-gl, not app UI */
/**
 * A stand-in for react-map-gl/mapbox (no WebGL in jsdom), for tests that render the real
 * map components: `vi.mock('react-map-gl/mapbox', () => import('../../test/fakeMapbox'))`.
 * It records the markers, layers (paint, layout, filter) and map event handlers, counts
 * camera calls, and answers queryRenderedFeatures with `fake.hits`.
 */
import { forwardRef, useEffect, useImperativeHandle, type ReactNode } from 'react';
import { vi } from 'vitest';

export type MarkerProps = { longitude: number, latitude: number, className?: string, children?: ReactNode, onClick?: (e: { originalEvent: MouseEvent }) => void };
export type LayerProps = { id: string, paint?: Record<string, unknown>, layout?: Record<string, unknown>, filter?: unknown };
type Handler = (e: unknown) => void;

const canvas = document.createElement('canvas');
const handlers = new globalThis.Map<string, Set<Handler>>();
const fitBounds = vi.fn();
const target: Record<string, unknown> = {
    getCanvas: () => canvas,
    unproject: ([x, y]: [number, number]) => ({ lng: 100 + x / 1000, lat: 14 - y / 1000 }),
    project: ([lng, lat]: [number, number]) => ({ x: (lng - 100) * 1000, y: (14 - lat) * 1000 }),
    getCenter: () => ({ lng: 100.5, lat: 13.75 }),
    getZoom: () => 13,
    getPadding: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
    isStyleLoaded: () => false,
    fitBounds,
    on: (type: string, handler: Handler) => { if (!handlers.has(type)) handlers.set(type, new Set()); handlers.get(type)!.add(handler); },
    off: (type: string, handler: Handler) => { handlers.get(type)?.delete(handler); },
    getLayer: (id: string) => fake.layers.get(id),
    queryRenderedFeatures: (_box: unknown, options: { layers: string[] }) =>
        fake.hits.filter(hit => options.layers.includes(hit.layer)).map(hit => ({ properties: { key: hit.key } })),
};
const map: Record<string, unknown> = new Proxy(target, {
    get: (t, key: string) => key in t ? t[key] : (key === 'then' ? undefined : () => undefined),
});
map.getMap = () => map;

export const fake = {
    map,
    canvas,
    fitBounds,
    markers: new globalThis.Map<string, MarkerProps>(),
    layers: new globalThis.Map<string, LayerProps>(),
    /** What queryRenderedFeatures finds, topmost first: a line's layer and its route key */
    hits: [] as { layer: string, key: string }[],
    /** Sends a map event (click, mousemove) to the handlers registered with map.on */
    emit(type: string, event: { point?: { x: number, y: number }, originalEvent?: Partial<MouseEvent> & { target?: EventTarget | null } }) {
        const full = { point: { x: 0, y: 0 }, ...event, originalEvent: { buttons: 0, target: canvas, ...event.originalEvent } };
        handlers.get(type)?.forEach(handler => handler(full));
    },
    handlerCount: (type: string) => handlers.get(type)?.size ?? 0,
};

export const Map = forwardRef(function FakeMap(props: { onLoad?: () => void, children?: ReactNode }, ref) {
    useImperativeHandle(ref, () => map);
    const { onLoad } = props;
    useEffect(() => { onLoad?.(); }, [onLoad]);
    return <div className="mapboxgl-map">{props.children}</div>;
});

export function Marker(props: MarkerProps) {
    fake.markers.set(`${props.latitude},${props.longitude}`, props);
    return <div data-testid={`marker ${props.latitude},${props.longitude}`} onClick={e => props.onClick?.({ originalEvent: e.nativeEvent })}>{props.children}</div>;
}

export function Layer(props: LayerProps) {
    fake.layers.set(props.id, props);
    useEffect(() => () => { fake.layers.delete(props.id); }, [props.id]);
    return null;
}

export const Source = ({ children }: { children?: ReactNode }) => <>{children}</>;
export const NavigationControl = () => null;
export const useMap = () => ({ current: map });
