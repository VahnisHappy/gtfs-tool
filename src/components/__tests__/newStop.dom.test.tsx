// @vitest-environment jsdom
/**
 * Creating a stop: "new stop" opens the panel with an empty id (the
 * project's suggested id as placeholder) and an empty position, save
 * disabled; every map click (useMoveOpenStop, what the map calls in placing
 * mode) moves it; typed coordinates move it too and are checked; a stop a few
 * metres from another gets a soft warning; the id must be typed (the
 * suggestion is only its placeholder); cancelling removes the unsaved marker. The new stop is only the
 * panel's draft (its marker is drawn from it): the stop list gets it on save.
 */

import '../../test/dom';
import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { useEffect } from 'react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import store from '../../store';
import { closeStopDetail } from '../../store/slices/appSlice';
import { RouteActions, StopActions } from '../../store/actions';
import StopContentDetail from '../organisms/StopContentDetail';
import UnsavedChangesProvider from '../organisms/UnsavedChangesProvider';
import { useStartNewStop } from '../../hooks/useStopPanel';
import { useMoveOpenStop } from '../../hooks/useMoveOpenStop';
import { ApiError, stopsApi } from '../../services/api';
import { mapLabelFeatures } from '../../services/mapLabels';
import type { Point, Stop } from '../../types';

const stop = (id: string, lat: number, lng: number): Stop => ({ id: { value: id }, name: { value: id }, lat, lng });
const existing = [stop('station_034', 13.74, 100.53), stop('station_035', 13.75, 100.54), stop('depot', 13.70, 100.50)];

let clickMap: (point: Point) => void = () => {};
/** The editor bits under test: the "new stop" button, the map's click handler (handed to the test), and the stop panel */
function Editor({ onMapClick }: { onMapClick: (click: (point: Point) => void) => void }) {
    const startNewStop = useStartNewStop();
    const moveOpenStop = useMoveOpenStop();
    useEffect(() => onMapClick(moveOpenStop), [onMapClick, moveOpenStop]);
    return (
        <>
            <button type="button" onClick={startNewStop}>new stop</button>
            <StopContentDetail />
        </>
    );
}

const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const save = () => screen.getByRole('button', { name: 'save' }) as HTMLButtonElement;
const stops = () => store.getState().stopState.data;
/** The new stop's draft: the open panel's stop */
const draft = () => store.getState().appState.selectedStop;
const hint = () => screen.queryByText(/^incomplete:/)?.textContent ?? null;

async function openNewStop(user = userEvent.setup()) {
    render(<Provider store={store}><UnsavedChangesProvider><Editor onMapClick={click => { clickMap = click; }} /></UnsavedChangesProvider></Provider>);
    await user.click(screen.getByRole('button', { name: 'new stop' }));
    return user;
}

beforeEach(() => {
    store.dispatch(closeStopDetail());
    store.dispatch(StopActions.setStops(existing));
    store.dispatch(RouteActions.setRoutes([]));
});
afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
});

describe('a new stop', () => {
    it('starts with an empty id (the suggested one as placeholder), no position and save disabled', async () => {
        await openNewStop();
        expect(store.getState().appState.mode).toBe('mark');
        expect(field('stop id').value).toBe('');
        // The project's pattern: station_ + the number after 035
        expect(field('stop id').placeholder).toBe('station_036');
        expect(field('stop lat').value).toBe('');
        expect(field('stop lon').value).toBe('');
        // The first thing in the form, above the stop id, in the hint style
        const placeHint = screen.getByText('click on the map to place the stop');
        expect(placeHint.className).toContain('text-ink-muted');
        expect(placeHint.compareDocumentPosition(field('stop id')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(save().getAttribute('aria-disabled')).toBe('true');
        expect(hint()).toBe('incomplete: stop id, stop name, location');
        // Null coordinates: no zoom-to, no marker or label yet
        expect(screen.queryByRole('button', { name: 'zoom to stop' })).toBeNull();
        expect(stops()).toHaveLength(3);
        expect(() => mapLabelFeatures({ stops: stops(), selectedIndex: null, drag: null, stations: [], stationNames: null })).not.toThrow();
    });

    it('the first and the second map click both move it', async () => {
        await openNewStop();
        act(() => clickMap({ lat: 13.72, lng: 100.52 }));
        // Placed: the draft moves, the stop list is untouched
        expect(stops()).toHaveLength(3);
        expect(draft()).toMatchObject({ id: { value: 'station_036' }, lat: 13.72, lng: 100.52 });
        expect(field('stop lat').value).toBe('13.720000');
        expect(field('stop lon').value).toBe('100.520000');
        // Only the id and name are missing now
        expect(hint()).toBe('incomplete: stop id, stop name');
        expect(save().getAttribute('aria-disabled')).toBe('true');
        expect(screen.getByText('click on the map or drag the marker to move the stop')).toBeTruthy();
        // Placed: the "place the stop" hint is gone
        expect(screen.queryByText('click on the map to place the stop')).toBeNull();
        expect(screen.getByRole('button', { name: 'zoom to stop' })).toBeTruthy();

        act(() => clickMap({ lat: 13.73, lng: 100.525 }));
        // Moved; still placing, still not in the list
        expect(stops()).toHaveLength(3);
        expect(draft()).toMatchObject({ lat: 13.73, lng: 100.525 });
        expect(field('stop lat').value).toBe('13.730000');
        expect(store.getState().appState.mode).toBe('mark');
    });

    it('typed coordinates out of range block saving with an inline error; valid ones place it', async () => {
        const user = await openNewStop();
        await user.type(field('stop id'), 'rtw');
        await user.type(field('stop name'), 'Ratchathewi');
        await user.type(field('stop lat'), '95');
        await user.type(field('stop lon'), '100.5');
        expect(screen.getByText('latitude must be between -90 and 90')).toBeTruthy();
        expect(save().getAttribute('aria-disabled')).toBe('true');
        expect(hint()).toBe('incomplete: location');

        await user.clear(field('stop lat'));
        await user.type(field('stop lat'), '13.71');
        expect(screen.queryByText('latitude must be between -90 and 90')).toBeNull();
        expect(save().hasAttribute('aria-disabled')).toBe(false);
        expect(hint()).toBeNull();
        // The marker is where the fields say
        expect(draft()).toMatchObject({ lat: 13.71, lng: 100.5 });
        expect(stops()).toHaveLength(3);

        await user.clear(field('stop lon'));
        await user.type(field('stop lon'), '-181');
        // Already changed and left once: its error shows as soon as the value is wrong
        expect(screen.getByText('longitude must be between -180 and 180')).toBeTruthy();
        expect(save().getAttribute('aria-disabled')).toBe('true');
    });

    it('warns (but allows saving) when it is within 10 m of another stop', async () => {
        const user = await openNewStop();
        await user.type(field('stop id'), 'siam2');
        await user.type(field('stop name'), 'Siam 2');
        act(() => clickMap({ lat: 13.75003, lng: 100.54 }));
        expect(screen.getByRole('status').textContent).toMatch(/^close to station_035 \(\d m\)$/);
        expect(save().hasAttribute('aria-disabled')).toBe(false);
        act(() => clickMap({ lat: 13.76, lng: 100.54 }));
        expect(screen.queryByText(/close to/)).toBeNull();
    });

    it('an empty id keeps save off (the suggestion is only an example); a typed id saves as typed', async () => {
        const create = vi.spyOn(stopsApi, 'create').mockResolvedValue({} as never);
        vi.spyOn(stopsApi, 'getById').mockRejectedValue(new ApiError(404, 'not found'));
        const user = await openNewStop();
        act(() => clickMap({ lat: 13.72, lng: 100.52 }));
        await user.type(field('stop name'), 'Ratchathewi');
        expect(hint()).toBe('incomplete: stop id');
        await user.click(save());
        expect(create).not.toHaveBeenCalled();
        expect(screen.getByText('stop id is required')).toBeTruthy();

        await user.type(field('stop id'), 'station_036');
        await user.click(save());

        expect(create).toHaveBeenCalledWith(expect.objectContaining({ stop_id: 'station_036', stop_name: 'Ratchathewi', stop_lat: 13.72, stop_lon: 100.52 }));
        // Saved: exactly one stop joins the list
        expect(stops()).toHaveLength(4);
        expect(stops()[3]).toMatchObject({ id: { value: 'station_036' }, name: { value: 'Ratchathewi' } });
        expect(store.getState().appState.isStopDetailOpen).toBe(false);
        expect(store.getState().appState.mode).toBe('view');
    });

    it('a typed id is used instead, after the duplicate check', async () => {
        const create = vi.spyOn(stopsApi, 'create').mockResolvedValue({} as never);
        vi.spyOn(stopsApi, 'getById').mockRejectedValue(new ApiError(404, 'not found'));
        const user = await openNewStop();
        act(() => clickMap({ lat: 13.72, lng: 100.52 }));
        await user.type(field('stop id'), 'depot');
        await user.type(field('stop name'), 'Depot 2');
        // "depot" is taken: said under the field at once, and save is off
        expect(screen.getByText('stop id "depot" is already used')).toBeTruthy();
        expect(save().getAttribute('aria-disabled')).toBe('true');
        expect(create).not.toHaveBeenCalled();

        await user.clear(field('stop id'));
        await user.type(field('stop id'), 'rtw');
        await user.click(save());
        expect(create).toHaveBeenCalledWith(expect.objectContaining({ stop_id: 'rtw' }));
    });

    it('cancelling removes the unsaved marker', async () => {
        const user = await openNewStop();
        act(() => clickMap({ lat: 13.72, lng: 100.52 }));
        expect(stops()).toHaveLength(3);
        await user.click(screen.getByRole('button', { name: 'Close stop panel' }));
        // Placed is a change: confirm discarding it
        await user.click(await screen.findByRole('button', { name: 'discard' }));
        expect(stops().map(s => s.id.value)).toEqual(['station_034', 'station_035', 'depot']);
        expect(store.getState().appState.isStopDetailOpen).toBe(false);
        expect(store.getState().appState.mode).toBe('view');
    });
});

describe('the lat/lon arrows (fine adjustment)', () => {
    const arrow = (axis: 'stop lat' | 'stop lon', direction: 'up' | 'down') =>
        field(axis).parentElement!.querySelector<HTMLButtonElement>(`[data-step="${direction}"]`)!;
    const click = (user: ReturnType<typeof userEvent.setup>, button: HTMLElement) =>
        user.pointer([{ keys: '[MouseLeft>]', target: button }, { keys: '[/MouseLeft]', target: button }]);

    it('both fields have them; they are spin buttons the wheel does not change', async () => {
        await openNewStop();
        for (const axis of ['stop lat', 'stop lon'] as const) {
            expect(field(axis).getAttribute('role')).toBe('spinbutton');
            // A text field: no native number stepping, no wheel, no step mismatch
            expect(field(axis).type).toBe('text');
            expect(arrow(axis, 'up')).toBeTruthy();
            expect(arrow(axis, 'down')).toBeTruthy();
        }
        expect(field('stop lat').getAttribute('aria-valuemin')).toBe('-90');
        expect(field('stop lon').getAttribute('aria-valuemax')).toBe('180');
    });

    it('one click or the up/down key moves it by 0.0001, with Shift 0.001, and the marker follows', async () => {
        const user = await openNewStop();
        act(() => clickMap({ lat: 13.72, lng: 100.52 }));
        await click(user, arrow('stop lat', 'up'));
        expect(field('stop lat').value).toBe('13.720100');
        expect(document.activeElement).toBe(field('stop lat'));
        expect(draft()).toMatchObject({ lat: 13.7201, lng: 100.52 });

        await user.keyboard('{ArrowUp}');
        expect(field('stop lat').value).toBe('13.720200');
        await user.keyboard('{Shift>}{ArrowDown}{/Shift}');
        expect(field('stop lat').value).toBe('13.719200');
        expect(draft()).toMatchObject({ lat: 13.7192 });

        await user.keyboard('{Shift>}');
        await click(user, arrow('stop lon', 'down'));
        await user.keyboard('{/Shift}');
        expect(field('stop lon').value).toBe('100.519000');
        expect(draft()).toMatchObject({ lat: 13.7192, lng: 100.519 });
    });

    it('rounds to 6 decimals, with no floating-point leftovers', async () => {
        const user = await openNewStop();
        await user.type(field('stop lat'), '18.8662');
        await user.type(field('stop lon'), '98.9');
        await user.click(field('stop lat'));
        for (let i = 0; i < 3; i++) await user.keyboard('{ArrowUp}');
        expect(field('stop lat').value).toBe('18.866500');
        expect(draft()!.lat).toBe(18.8665);
        await user.keyboard('{ArrowDown}');
        expect(draft()!.lat).toBe(18.8664);
        // A typed value with more decimals steps onto 6 decimals
        await user.clear(field('stop lat'));
        await user.type(field('stop lat'), '18.12345678');
        await user.keyboard('{ArrowUp}');
        expect(draft()!.lat).toBe(18.123557);
    });

    it('stays within -90..90 and -180..180', async () => {
        const user = await openNewStop();
        act(() => clickMap({ lat: 89.9995, lng: -179.9995 }));
        await user.click(field('stop lat'));
        await user.keyboard('{Shift>}{ArrowUp}{/Shift}');
        expect(field('stop lat').value).toBe('90.000000');
        await user.keyboard('{ArrowUp}');
        expect(draft()!.lat).toBe(90);
        await user.click(field('stop lon'));
        await user.keyboard('{Shift>}{ArrowDown}{ArrowDown}{/Shift}');
        expect(draft()!.lng).toBe(-180);
        expect(screen.queryByText(/must be between/)).toBeNull();
    });

    it('an empty field stays empty', async () => {
        const user = await openNewStop();
        await click(user, arrow('stop lat', 'up'));
        await user.keyboard('{ArrowDown}{Shift>}{ArrowUp}{/Shift}');
        await click(user, arrow('stop lon', 'down'));
        expect(field('stop lat').value).toBe('');
        expect(field('stop lon').value).toBe('');
        expect(draft()!.lat ?? null).toBeNull();
    });

    it('holding an arrow repeats until it is let go', async () => {
        const wait = (ms: number) => act(() => new Promise(resolve => setTimeout(resolve, ms)));
        const user = await openNewStop();
        act(() => clickMap({ lat: 13.72, lng: 100.52 }));
        const up = arrow('stop lat', 'up');
        await user.pointer({ keys: '[MouseLeft>]', target: up });
        expect(draft()!.lat).toBe(13.7201);
        // Nothing more before 400 ms; then a step every 60 ms
        await wait(300);
        expect(draft()!.lat).toBe(13.7201);
        await wait(400);
        expect(draft()!.lat!).toBeGreaterThan(13.7202);
        await user.pointer({ keys: '[/MouseLeft]', target: up });
        const held = draft()!.lat;
        await wait(200);
        expect(draft()!.lat).toBe(held);
        // Still 6 decimals at most
        expect(String(held).split('.')[1].length).toBeLessThanOrEqual(6);
    });

    it('a typed value with 7 decimals is accepted and saved exactly as typed', async () => {
        const create = vi.spyOn(stopsApi, 'create').mockResolvedValue({} as never);
        vi.spyOn(stopsApi, 'getById').mockRejectedValue(new ApiError(404, 'not found'));
        const user = await openNewStop();
        await user.type(field('stop id'), 'rtw');
        await user.type(field('stop name'), 'Ratchathewi');
        await user.type(field('stop lat'), '13.7512345');
        await user.type(field('stop lon'), '100.5312345');
        await user.click(field('stop id'));
        // No step-size error, and shown with all its decimals after leaving the field
        expect(field('stop lat').getAttribute('aria-invalid')).toBeNull();
        expect(field('stop lat').value).toBe('13.7512345');
        expect(field('stop lon').value).toBe('100.5312345');
        // The marker is drawn at 6 decimals (about 11 cm); the field keeps what was typed
        expect(draft()).toMatchObject({ lat: 13.751235, lng: 100.531235 });
        await user.click(save());
        expect(create).toHaveBeenCalledWith(expect.objectContaining({ stop_lat: 13.7512345, stop_lon: 100.5312345 }));
        expect(stops()[3]).toMatchObject({ id: { value: 'rtw' }, lat: 13.7512345, lng: 100.5312345 });
    });

    it('stepping is one unsaved change: closing asks once to discard it', async () => {
        const user = await openNewStop();
        act(() => clickMap({ lat: 13.72, lng: 100.52 }));
        await click(user, arrow('stop lat', 'up'));
        await user.click(screen.getByRole('button', { name: 'Close stop panel' }));
        await user.click(await screen.findByRole('button', { name: 'discard' }));
        expect(store.getState().appState.isStopDetailOpen).toBe(false);
        expect(screen.queryByRole('button', { name: 'discard' })).toBeNull();
    });
});
