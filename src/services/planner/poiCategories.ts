import type { ExpressionSpecification } from 'mapbox-gl';
import { poi_categories, UNKNOWN_POI_COLOR } from '../../data';

/** A category's label; an unknown id is shown as it is */
export function poiCategoryLabel(id: string): string {
    return poi_categories.find(c => c.id === id)?.label ?? id;
}

/** A category's color in the light or dark theme */
export function poiCategoryColor(id: string, dark: boolean): string {
    const category = poi_categories.find(c => c.id === id);
    if (!category) return UNKNOWN_POI_COLOR;
    return dark ? category.darkColor ?? category.color : category.color;
}

/** Map color of a feature by its `category` property (a category id) */
export function poiColorExpression(dark: boolean): ExpressionSpecification {
    return [
        'match', ['get', 'category'],
        ...poi_categories.flatMap(c => [c.id, poiCategoryColor(c.id, dark)]),
        UNKNOWN_POI_COLOR,
    ] as unknown as ExpressionSpecification;
}
