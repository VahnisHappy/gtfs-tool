import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import type { RootState } from '../store';
import { corridorPathOf } from '../services/planner/areaDisplay';
import type { Point } from '../types';

/** The route the 700 m corridor follows (see corridorPathOf); null before there is one */
export function useCorridorPath(): Point[] | null {
    const importedShape = useSelector((state: RootState) => state.appState.importedRoute?.shape ?? null);
    const routeReview = useSelector((state: RootState) => state.appState.routeReview);
    const scanRoute = useSelector((state: RootState) => state.appState.scanRoute);
    const routePath = useSelector((state: RootState) => state.appState.stationPlanRoutePath);
    return useMemo(
        () => corridorPathOf({ importedShape, routeReview, scanRoute, routePath }),
        [importedShape, routeReview, scanRoute, routePath],
    );
}
