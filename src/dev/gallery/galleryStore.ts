import { configureStore } from '@reduxjs/toolkit';
import stopSlice from '../../store/slices/stopSlice';
import appSlice from '../../store/slices/appSlice';
import routeSlice from '../../store/slices/routeSlice';
import mapSlice from '../../store/slices/mapSlice';
import calendarSlice from '../../store/slices/calendarSlice';
import tripSlice from '../../store/slices/tripSlice';
import agencySlice from '../../store/slices/agencySlice';
import loadSlice from '../../store/slices/loadSlice';

/**
 * A store of its own for one sample: the app's real reducers (src/store/index.ts),
 * without the RTK Query API slice, so nothing in it can fetch. `setup` puts the
 * sample's mock data in with the app's own actions.
 */
export function makeGalleryStore(setup?: (dispatch: GalleryDispatch) => void) {
    const store = configureStore({
        reducer: {
            appState: appSlice.reducer,
            stopState: stopSlice.reducer,
            routeState: routeSlice.reducer,
            calendarState: calendarSlice.reducer,
            mapState: mapSlice.reducer,
            tripState: tripSlice.reducer,
            agencyState: agencySlice.reducer,
            loadState: loadSlice.reducer,
        },
    });
    setup?.(store.dispatch);
    return store;
}

export type GalleryStore = ReturnType<typeof makeGalleryStore>;
export type GalleryDispatch = GalleryStore['dispatch'];

let stubbed = false;

/**
 * No API calls from the gallery: fetch to any other origin (the app's API,
 * OSRM, Overpass, geocoding) is refused with an error the samples show as a
 * failed request, and logged. Requests to the page's own origin (Vite) pass.
 */
export function blockApiCalls(): void {
    if (stubbed) return;
    stubbed = true;
    const realFetch = window.fetch.bind(window);
    window.fetch = (input, init) => {
        const url = new URL(input instanceof Request ? input.url : String(input), location.href);
        if (url.origin === location.origin) return realFetch(input, init);
        console.warn(`[ui gallery] blocked ${url.origin}${url.pathname}`);
        return Promise.reject(new TypeError('blocked in the UI gallery (no API calls)'));
    };
}
