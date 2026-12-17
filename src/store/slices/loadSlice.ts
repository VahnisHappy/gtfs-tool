import { createSlice } from "@reduxjs/toolkit";
import type { PayloadAction } from "@reduxjs/toolkit";
import type { LoadKind, LoadState } from "../states";

const notLoaded = { agencyId: null, status: 'idle', error: null, request: 0 } as const;

const initialState: LoadState = {
    stops: { ...notLoaded },
    routes: { ...notLoaded },
    calendars: { ...notLoaded },
    trips: { ...notLoaded },
}

/** How loading a project's stops, routes, calendars and trips from the server went */
const loadSlice = createSlice({
    name: "loadState",
    initialState,
    reducers: {
        /** A load began. On a retry the last error stays until the outcome is known */
        loadStarted: (state, { payload: { kind, agencyId } }: PayloadAction<{ kind: LoadKind, agencyId: string }>) => {
            const load = state[kind];
            if (load.agencyId !== agencyId) load.error = null;
            load.agencyId = agencyId;
            load.status = 'loading';
        },
        loadSucceeded: (state, { payload }: PayloadAction<LoadKind>) => {
            state[payload].status = 'loaded';
            state[payload].error = null;
        },
        loadFailed: (state, { payload: { kind, reason } }: PayloadAction<{ kind: LoadKind, reason: string }>) => {
            state[kind].status = 'failed';
            state[kind].error = reason;
        },
        /** Ask for another try (the kind's load hook runs it) */
        retryLoad: (state, { payload }: PayloadAction<LoadKind>) => {
            state[payload].request++;
        },
    }
})

export default loadSlice;
