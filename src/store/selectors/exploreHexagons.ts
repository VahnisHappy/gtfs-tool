import { createSelector } from '@reduxjs/toolkit';
import type { RootState } from '..';
import { exploreHexagons } from '../../services/exploreHexagons';

/**
 * The explore grid of the shown categories, shared by the map and the legend.
 * Recomputed when the explored places or the category chips change, so the
 * quantile classes always fit the places on show.
 */
export const selectExploreHexagons = createSelector(
    [(state: RootState) => state.appState.explorePOIs, (state: RootState) => state.appState.exploreCategories],
    (pois, categories) => exploreHexagons(pois, categories),
);
