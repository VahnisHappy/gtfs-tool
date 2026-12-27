// @vitest-environment jsdom
/**
 * The map search (top-right map controls): opening puts the focus in its field;
 * the clear button appears with text and keeps the focus there; Esc clears the
 * text, then closes with the focus back on the button; the button closes it too.
 * Results work with the arrow keys and Enter; no results and a failed search say
 * so. Only one of it and the map style menu is open, and a click on the map
 * closes it without reaching the map. Its width leaves room for the right panel.
 */

import '../../test/dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import store from '../../store';
import { closePlanner, openPlanner } from '../../store/slices/appSlice';
import { geoApi } from '../../services/api';
import type { GeocodingResult } from '../../services/api';
import SearchLocation from '../molecules/SearchLocation';
import MapStyleMenu from '../organisms/MapStyleMenu';

const PLACES = [
    { place_id: 1, display_name: 'Alexanderplatz, Mitte, Berlin', lat: '52.52', lon: '13.41' },
    { place_id: 2, display_name: 'Alexanderstraße, Friedrichshain, Berlin', lat: '52.51', lon: '13.44' },
] as unknown as GeocodingResult[];

function renderSearch() {
    const map = { flyTo: vi.fn(), fitBounds: vi.fn() };
    const onMapClick = vi.fn();
    render(
        <Provider store={store}>
            <div className="mapboxgl-map" onClick={onMapClick}><div data-testid="canvas" /></div>
            <MapStyleMenu />
            <SearchLocation map={map as unknown as mapboxgl.Map} />
        </Provider>,
    );
    return { map, onMapClick, user: userEvent.setup(), button: screen.getByRole('button', { name: 'search for a place' }) };
}

const field = () => screen.getByRole('combobox', { name: 'search for a place' });
const box = () => screen.queryByRole('search', { name: 'search for a place' });

beforeEach(() => { store.dispatch(closePlanner()); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('map search', () => {
    it('opens with the focus in its field, the button shown as selected; the button closes it', async () => {
        const { user, button } = renderSearch();
        expect(box()).toBeNull();
        await user.click(button);
        await waitFor(() => expect(document.activeElement).toBe(field()));
        expect(field().getAttribute('placeholder')).toBe('search for a place');
        expect(button.getAttribute('aria-expanded')).toBe('true');
        expect(button.className).toContain('bg-nav-selected');
        // One ring, the field's: the text box inside draws none
        expect(field().parentElement!.className).toContain('has-[input:focus]:border-focus has-[input:focus]:ring-1');
        expect(field().className).toContain('outline-none');
        await user.click(button);
        expect(button.getAttribute('aria-expanded')).toBe('false');
        expect(button.className).not.toContain('bg-nav-selected');
    });

    it('the clear button appears only with text, clears it and keeps the focus in the field', async () => {
        const { user, button } = renderSearch();
        await user.click(button);
        await waitFor(() => expect(document.activeElement).toBe(field()));
        expect(screen.queryByRole('button', { name: 'clear search' })).toBeNull();
        await user.type(field(), 'Alex');
        await user.click(screen.getByRole('button', { name: 'clear search' }));
        expect((field() as HTMLInputElement).value).toBe('');
        expect(document.activeElement).toBe(field());
        expect(screen.queryByRole('button', { name: 'clear search' })).toBeNull();
    });

    it('Esc clears the text first, then closes with the focus back on the button', async () => {
        const { user, button } = renderSearch();
        await user.click(button);
        await waitFor(() => expect(document.activeElement).toBe(field()));
        await user.type(field(), 'Alex');
        await user.keyboard('{Escape}');
        expect((field() as HTMLInputElement).value).toBe('');
        expect(button.getAttribute('aria-expanded')).toBe('true');
        await user.keyboard('{Escape}');
        expect(button.getAttribute('aria-expanded')).toBe('false');
        expect(document.activeElement).toBe(button);
    });

    it('results: the arrow keys choose one, Enter goes there and closes', async () => {
        vi.spyOn(geoApi, 'geocode').mockResolvedValue(PLACES);
        const { user, button, map } = renderSearch();
        await user.click(button);
        await waitFor(() => expect(document.activeElement).toBe(field()));
        await user.type(field(), 'Alex{Enter}');
        const options = await screen.findAllByRole('option');
        expect(options).toHaveLength(2);
        await user.keyboard('{ArrowDown}{ArrowDown}');
        expect(field().getAttribute('aria-activedescendant')).toBe(options[1].id);
        expect(options[1].getAttribute('aria-selected')).toBe('true');
        await user.keyboard('{ArrowDown}'); // wraps to the first
        expect(field().getAttribute('aria-activedescendant')).toBe(options[0].id);
        await user.keyboard('{ArrowUp}{Enter}');
        expect(map.flyTo).toHaveBeenCalledOnce();
        expect(button.getAttribute('aria-expanded')).toBe('false');
        expect(document.activeElement).toBe(button);
    });

    it('says when nothing was found, and when the search failed', async () => {
        const geocode = vi.spyOn(geoApi, 'geocode').mockResolvedValueOnce([]).mockRejectedValueOnce(new TypeError('Failed to fetch'));
        const { user, button } = renderSearch();
        await user.click(button);
        await waitFor(() => expect(document.activeElement).toBe(field()));
        await user.type(field(), 'zzz{Enter}');
        await waitFor(() => expect(screen.getByRole('status').textContent).toBe('no places found'));
        await user.type(field(), 'x{Enter}');
        await waitFor(() => expect(screen.getByRole('status').textContent).toBe('search is not available. Try again.'));
        expect(geocode).toHaveBeenCalledTimes(2);
    });

    it('a click on the map closes it and goes no further', async () => {
        const { user, button, onMapClick } = renderSearch();
        await user.click(button);
        await user.click(screen.getByTestId('canvas'));
        expect(button.getAttribute('aria-expanded')).toBe('false');
        expect(onMapClick).not.toHaveBeenCalled();
    });

    it('only one of it and the map style menu is open', async () => {
        const { user, button } = renderSearch();
        const styles = screen.getByRole('button', { name: 'map style' });
        await user.click(button);
        await user.click(styles);
        expect(button.getAttribute('aria-expanded')).toBe('false');
        expect(styles.getAttribute('aria-expanded')).toBe('true');
        await user.click(button);
        expect(styles.getAttribute('aria-expanded')).toBe('false');
        expect(button.getAttribute('aria-expanded')).toBe('true');
    });

    it('is never wider than the room left of its button, with or without the right panel', async () => {
        const { user, button } = renderSearch();
        await user.click(button);
        expect(box()!.className).toContain('w-[min(20rem,calc(100vw-20px))]');
        await user.click(button);
        store.dispatch(openPlanner());
        await user.click(button);
        expect(box()!.className).toContain('w-[min(20rem,calc(100vw-370px))]');
    });
});
