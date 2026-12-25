// @vitest-environment jsdom
/**
 * The map style menu (top-right map controls): choosing a style applies it and
 * closes the menu; Esc closes it with the focus back on its button; a click
 * outside closes it, and over the map that click goes no further (no point
 * placed, no stop selected); the arrow keys, Home/End, Enter and Space work;
 * a side panel opening closes it.
 */

import '../../test/dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import store from '../../store';
import { MapActions } from '../../store/actions';
import { closePlanner, openPlanner } from '../../store/slices/appSlice';
import MapStyleMenu from '../organisms/MapStyleMenu';

const STYLE = {
    streets: 'mapbox://styles/mapbox/streets-v12',
    light: 'mapbox://styles/mapbox/light-v11',
    dark: 'mapbox://styles/mapbox/dark-v11',
};

/** The menu beside a stand-in map (with a marker) and a control outside the map */
function renderMenu() {
    const onMapClick = vi.fn();
    const onOtherClick = vi.fn();
    render(
        <Provider store={store}>
            <div className="mapboxgl-map" onClick={onMapClick}>
                <div data-testid="canvas" />
                <button type="button" data-testid="marker">stop</button>
            </div>
            <button type="button" onClick={onOtherClick}>other control</button>
            <MapStyleMenu />
        </Provider>,
    );
    return { onMapClick, onOtherClick, button: screen.getByRole('button', { name: 'map style' }) };
}

const menu = () => screen.queryByRole('menu', { name: 'map style' });
const item = (name: string) => screen.getByRole('menuitemradio', { name });

beforeEach(() => {
    store.dispatch(MapActions.setMapStyle(STYLE.light));
    store.dispatch(closePlanner());
});
afterEach(cleanup);

describe('map style menu', () => {
    it('opens below its button with the current style checked and focused', async () => {
        const user = userEvent.setup();
        const { button } = renderMenu();
        expect(button.getAttribute('aria-haspopup')).toBe('menu');
        expect(button.getAttribute('aria-expanded')).toBe('false');
        expect(menu()).toBeNull();

        await user.click(button);
        expect(button.getAttribute('aria-expanded')).toBe('true');
        expect(button.getAttribute('aria-controls')).toBe(menu()!.id);
        expect(screen.getAllByRole('menuitemradio').map(i => i.textContent)).toEqual(['streets', 'light', 'dark']);
        expect(item('light').getAttribute('aria-checked')).toBe('true');
        expect(item('streets').getAttribute('aria-checked')).toBe('false');
        expect(document.activeElement).toBe(item('light'));
    });

    it('applies a chosen style and closes, focus back on the button', async () => {
        const user = userEvent.setup();
        const { button } = renderMenu();
        await user.click(button);
        await user.click(item('dark'));
        expect(store.getState().mapState.mapStyle).toBe(STYLE.dark);
        expect(menu()).toBeNull();
        expect(document.activeElement).toBe(button);

        await user.click(button);
        expect(item('dark').getAttribute('aria-checked')).toBe('true');
    });

    it('closes on Escape with the focus back on the button', async () => {
        const user = userEvent.setup();
        const { button } = renderMenu();
        await user.click(button);
        await user.keyboard('{Escape}');
        expect(menu()).toBeNull();
        expect(button.getAttribute('aria-expanded')).toBe('false');
        expect(document.activeElement).toBe(button);
        expect(store.getState().mapState.mapStyle).toBe(STYLE.light);
    });

    it('closes on a click outside; over the map that click goes no further', async () => {
        const user = userEvent.setup();
        const { button, onMapClick, onOtherClick } = renderMenu();

        await user.click(button);
        await user.click(screen.getByTestId('canvas'));
        expect(menu()).toBeNull();
        expect(onMapClick).not.toHaveBeenCalled();

        await user.click(button);
        await user.click(screen.getByTestId('marker'));
        expect(menu()).toBeNull();
        expect(onMapClick).not.toHaveBeenCalled();

        // The map takes the next click as usual
        await user.click(screen.getByTestId('canvas'));
        expect(onMapClick).toHaveBeenCalledTimes(1);

        // Outside the map the click still does its job
        await user.click(button);
        await user.click(screen.getByRole('button', { name: 'other control' }));
        expect(menu()).toBeNull();
        expect(onOtherClick).toHaveBeenCalledTimes(1);
        expect(store.getState().mapState.mapStyle).toBe(STYLE.light);
    });

    it('works from the keyboard: arrows, Home/End, Enter and Space', async () => {
        const user = userEvent.setup();
        const { button } = renderMenu();
        button.focus();

        // ↓ opens on the current style, ↓/↑ move and wrap around
        await user.keyboard('{ArrowDown}');
        expect(document.activeElement).toBe(item('light'));
        await user.keyboard('{ArrowDown}');
        expect(document.activeElement).toBe(item('dark'));
        await user.keyboard('{ArrowDown}');
        expect(document.activeElement).toBe(item('streets'));
        await user.keyboard('{ArrowUp}');
        expect(document.activeElement).toBe(item('dark'));
        await user.keyboard('{Home}');
        expect(document.activeElement).toBe(item('streets'));
        await user.keyboard('{End}');
        expect(document.activeElement).toBe(item('dark'));

        // Enter chooses
        await user.keyboard('{Enter}');
        expect(store.getState().mapState.mapStyle).toBe(STYLE.dark);
        expect(menu()).toBeNull();
        expect(document.activeElement).toBe(button);

        // ↑ opens on the last item; Space chooses
        await user.keyboard('{ArrowUp}');
        expect(document.activeElement).toBe(item('dark'));
        await user.keyboard('{Home}');
        await user.keyboard(' ');
        expect(store.getState().mapState.mapStyle).toBe(STYLE.streets);
        expect(menu()).toBeNull();

        // Enter on the button opens it too
        await user.keyboard('{Enter}');
        expect(document.activeElement).toBe(item('streets'));
    });

    it('closes when a side panel or the planner opens', async () => {
        const user = userEvent.setup();
        const { button } = renderMenu();
        await user.click(button);
        expect(menu()).not.toBeNull();
        act(() => { store.dispatch(openPlanner()); });
        await waitFor(() => expect(menu()).toBeNull());
        expect(button.getAttribute('aria-expanded')).toBe('false');
    });
});
