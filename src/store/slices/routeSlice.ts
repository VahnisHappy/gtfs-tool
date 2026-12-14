import { createSlice } from "@reduxjs/toolkit"
import type { PayloadAction } from "@reduxjs/toolkit";
import type { Point, Route, RouteIndex } from "../../types";
import type { RouteState } from "../states";
import { createRoute as createRouteFactory } from "../../factory";

const initialState: RouteState = {
    data: [],
    currentRoute: null
}

const routeSlice = createSlice({
    name: "routeState",
    initialState,
    reducers: {
        addRoute: (state, { payload }: PayloadAction<Route>) => {
            state.data = [...state.data, payload];
        },
        createRoute: (state, { payload }: PayloadAction<string>) => {
            // Close any existing route being edited
            state.data = state.data.map(r => ({ ...r, edit: false }));
            // Create new route with edit mode
            const newRoute: Route = {
                ...createRouteFactory(payload),
                edit: true,
                isNew: true
            };
            state.data = [...state.data, newRoute];
            state.currentRoute = newRoute;
        },
        startEditingRoute: (state, { payload }: PayloadAction<RouteIndex>) => {
            // Close any existing route being edited and set the selected route to edit mode
            state.data = state.data.map((r, index) => ({
                ...r,
                edit: index === payload,
                isNew: index === payload ? false : r.isNew
            }));
            state.currentRoute = state.data[payload] || null;
        },
        /** Append a stop (by stop_id) to the route being edited, once */
        addStopToRoute: (state, { payload }: PayloadAction<string>) => {
            const route = state.data.find(r => r.edit);
            if (!route || !payload) return;
            if (route.stopIds.includes(payload)) return;
            route.stopIds = [...route.stopIds, payload];
        },
        updateRouteId: (state, { payload }: PayloadAction<string>) => {
            const route = state.data.find(r => r.edit);
            if (route) {
                route.id = { value: payload, error: payload.trim() === '' };
            }
        },
        updateRouteName: (state, { payload }: PayloadAction<string>) => {
            const route = state.data.find(r => r.edit);
            if (route) {
                route.name = { value: payload, error: payload.trim() === '' };
            }
        },
        setRouteColor: (state, { payload }: PayloadAction<string>) => {
            const route = state.data.find(r => r.edit);
            if (route) {
                route.color = payload;
            }
        },
        finishEditingRoute: (state) => {
            const route = state.data.find(r => r.edit);
            if (route) {
                // Validate before finishing
                if (route.name.value.trim() === '' || route.id.value.trim() === '') {
                    return; // Don't finish if invalid
                }
                route.edit = false;
                route.name.error = false;
                route.id.error = false;
            }
            state.currentRoute = null;
        },
        cancelEditingRoute: (state) => {
            const editingRoute = state.data.find(r => r.edit);
            if (editingRoute?.isNew) {
                // Remove the route if it was newly created and never finished
                state.data = state.data.filter(r => !r.edit);
            } else {
                // Just close edit mode for existing routes
                state.data = state.data.map(r => ({ ...r, edit: false }));
            }
            state.currentRoute = null;
        },
        removeRoute: (state, { payload }: PayloadAction<RouteIndex>) => {
            state.data = state.data.filter((_, i) => i !== payload);
        },
        setPath: (state, { payload }: PayloadAction<Point[]>) => {
            const route = state.data.find(r => r.edit);
            if (!route) return;
            route.path = payload;
        },
        updateRouteType: (state, { payload }: PayloadAction<number>) => {
            const route = state.data.find(r => r.edit);
            if (route) {
                route.routeType = payload;
            }
        },
        setRoutes: (state, { payload }: PayloadAction<Route[]>) => {
            state.data = payload;
        },
        updateRoute: (state, { payload }: PayloadAction<{ index: RouteIndex, route: Route }>) => {
            if (payload.index >= 0 && payload.index < state.data.length) {
                state.data[payload.index] = payload.route;
            }
        },
        /** A saved route's new shape (after one of its stops moved) */
        setRoutePath: (state, { payload }: PayloadAction<{ routeId: string, path: Point[] }>) => {
            const route = state.data.find(r => r.id.value === payload.routeId);
            if (route) route.path = payload.path;
        },
        /** Remove a stop (by stop_id) from the route being edited */
        removeStopFromRoute: (state, { payload }: PayloadAction<string>) => {
            const route = state.data.find(r => r.edit);
            if (!route) return;
            route.stopIds = route.stopIds.filter(id => id !== payload);
        },
        /** Remove the entry at this position of the edited route's own stop sequence */
        removeStopFromRouteByArrayIndex: (state, { payload }: PayloadAction<number>) => {
            const route = state.data.find(r => r.edit);
            if (!route) return;
            route.stopIds = route.stopIds.filter((_, idx) => idx !== payload);
        },
        reorderStopsInRoute: (state, { payload }: PayloadAction<{ fromIndex: number, toIndex: number }>) => {
            const route = state.data.find(r => r.edit);
            if (!route) return;
            const stops = [...route.stopIds];
            const [removed] = stops.splice(payload.fromIndex, 1);
            stops.splice(payload.toIndex, 0, removed);
            route.stopIds = stops;
        },
        /**
         * A stop was deleted (the backend did the same in one transaction): the
         * routes left with < 2 stops are gone, the others no longer serve it
         */
        stopDeleted: (state, { payload }: PayloadAction<{ stopId: string, deletedRouteIds: string[] }>) => {
            state.data = state.data
                .filter(r => !payload.deletedRouteIds.includes(r.id.value))
                .map(r => (r.stopIds.includes(payload.stopId)
                    ? { ...r, stopIds: r.stopIds.filter(id => id !== payload.stopId) }
                    : r));
        },
        /** A new stop was saved under another id than the one it was created with */
        renameStopInRoutes: (state, { payload }: PayloadAction<{ from: string, to: string }>) => {
            if (!payload.from || payload.from === payload.to) return;
            for (const r of state.data) {
                if (r.stopIds.includes(payload.from)) r.stopIds = r.stopIds.map(id => (id === payload.from ? payload.to : id));
            }
        },
        /** Routes deleted elsewhere, by route_id */
        removeRoutesById: (state, { payload }: PayloadAction<string[]>) => {
            state.data = state.data.filter(r => !payload.includes(r.id.value));
        }
    }
})

export default routeSlice