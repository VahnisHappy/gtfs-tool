import { cellToBoundary, latLngToCell } from 'h3-js';
import type { POI } from '../types';

/** H3 resolution of the explore grid: hexagons about 350 m across (edge ~174 m) */
export const HEX_RESOLUTION = 9;
export const HEX_ACROSS_LABEL = '~350 m across';

/**
 * Sequential purple ramp, light → dark (ColorBrewer Purples). One hue, not red,
 * so it never reads as a stop marker; visible on light and dark maps at ~0.6 alpha.
 */
export const HEX_PALETTE = ['#dadaeb', '#bcbddc', '#9e9ac8', '#756bb1', '#54278f'] as const;
export const HEX_CLASS_COUNT = HEX_PALETTE.length;

/** The places in one hexagon */
export type HexCell = { id: string, total: number, byCategory: Record<string, number> };
/** One colour class of the legend: hexagons with min…max places */
export type HexClass = { min: number, max: number, color: string };

/** Count the places of `categories` per resolution-9 hexagon */
export function hexagonCells(pois: POI[], categories: string[]): HexCell[] {
    const shown = new Set(categories);
    const cells = new Map<string, HexCell>();
    for (const poi of pois) {
        if (!shown.has(poi.categoryLabel)) continue;
        const [lng, lat] = poi.coordinates;
        const id = latLngToCell(lat, lng, HEX_RESOLUTION);
        let cell = cells.get(id);
        if (!cell) {
            cell = { id, total: 0, byCategory: {} };
            cells.set(id, cell);
        }
        cell.total += 1;
        cell.byCategory[poi.categoryLabel] = (cell.byCategory[poi.categoryLabel] ?? 0) + 1;
    }
    return [...cells.values()];
}

/**
 * Up to 5 quantile classes of the hexagon counts (each class holds about a
 * fifth of the hexagons). Counts are whole numbers, so classes that would
 * repeat a range merge; fewer distinct counts give fewer classes. Colours
 * spread over the ramp so the darkest class is always the densest.
 */
export function quantileClasses(totals: number[]): HexClass[] {
    if (totals.length === 0) return [];
    const sorted = [...totals].sort((a, b) => a - b);
    const uppers: number[] = [];
    for (let i = 1; i <= HEX_CLASS_COUNT; i++) {
        const upper = sorted[Math.min(sorted.length - 1, Math.ceil((i / HEX_CLASS_COUNT) * sorted.length) - 1)];
        if (uppers.length === 0 || upper > uppers[uppers.length - 1]) uppers.push(upper);
    }
    const last = uppers.length - 1;
    return uppers.map((max, i) => ({
        min: i === 0 ? sorted[0] : uppers[i - 1] + 1,
        max,
        color: HEX_PALETTE[last === 0 ? HEX_CLASS_COUNT - 1 : Math.round((i * (HEX_CLASS_COUNT - 1)) / last)],
    }));
}

/** The class a hexagon count falls in */
export function classOf(total: number, classes: HexClass[]): HexClass | undefined {
    return classes.find(c => total <= c.max) ?? classes[classes.length - 1];
}

/** The grid and its legend for the explored places of the shown categories */
export function exploreHexagons(pois: POI[], categories: string[]) {
    const cells = hexagonCells(pois, categories);
    const classes = quantileClasses(cells.map(c => c.total));
    const geojson: GeoJSON.FeatureCollection<GeoJSON.Polygon, { id: string, total: number, color: string }> = {
        type: 'FeatureCollection',
        features: cells.map(cell => ({
            type: 'Feature',
            geometry: { type: 'Polygon', coordinates: [cellToBoundary(cell.id, true)] },
            properties: { id: cell.id, total: cell.total, color: classOf(cell.total, classes)?.color ?? HEX_PALETTE[0] },
        })),
    };
    return { cells: new Map(cells.map(c => [c.id, c])), classes, geojson };
}
