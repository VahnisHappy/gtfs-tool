/**
 * The projects page: which project is the latest, what its tile says, and its route map
 * (drawn from GET /agencies/previews; display only, nothing is saved).
 */
import type { Agency } from '../types';
import type { AgencyPreviewPayload, PreviewPoint } from './api';
import { roundCorners } from './roundCorners';

/** What a project is called in the app: its project name, or its agency name when it has none */
export const projectLabel = (agency: Agency): string => agency.projectName?.value.trim() || agency.name.value;

/**
 * The project opened last in this browser: the editor's own choice, kept by the
 * dashboard layout under this key (no time is stored with a project)
 */
export const LAST_OPENED_KEY = 'activeAgencyId';

/** The projects with the latest first: the one opened last here, else the first; the rest keep the API's order */
export function latestFirst(agencies: readonly Agency[], lastOpenedId: string | null): Agency[] {
    const latest = agencies.findIndex(a => a.id.value === lastOpenedId);
    if (latest <= 0) return [...agencies];
    return [agencies[latest], ...agencies.slice(0, latest), ...agencies.slice(latest + 1)];
}

/** "1 stop", "12 stops" */
export const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Under the name: "8 routes, 106 stops, 1 trip", "12 routes, no lines drawn" or "no routes yet" */
export function countsText(preview: AgencyPreviewPayload): string {
    if (preview.route_count === 0) return 'no routes yet';
    const routes = count(preview.route_count, 'route', 'routes');
    if (preview.routes.length === 0) return `${routes}, no lines drawn`;
    return `${routes}, ${count(preview.stop_count, 'stop', 'stops')}, ${count(preview.trip_count, 'trip', 'trips')}`;
}

/** The agency url as the card shows it: without "https://", "http://", "www." and a lone trailing "/" */
export function shownUrl(url: string): string {
    return url.trim().replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/^([^/?#]+)\/$/, '$1');
}

/** The agency url as a link, when it is a web address (http or https, a host with a dot); else null */
export function webUrl(url: string): string | null {
    try {
        const parsed = new URL(url.trim());
        const web = (parsed.protocol === 'https:' || parsed.protocol === 'http:') && /^[^.]+(\.[^.]+)+$/.test(parsed.hostname);
        return web ? parsed.href : null;
    } catch {
        return null;
    }
}

export type PreviewDrawing = {
    viewBox: string;
    /** One per route with a line: its colour (null: the theme's route colour) and SVG path */
    routes: { key: string; color: string | null; d: string; start: [number, number]; end: [number, number] }[];
};

const RAD = Math.PI / 180;
const M_PER_DEG_LAT = 110_540;
const M_PER_DEG_LNG = 111_320;
/** The thinner side is at least this share of the larger one (a straight east–west line) */
const MIN_ASPECT = 0.25;

/**
 * The routes in metres around their middle (longitude scaled by the cosine of the
 * latitude, so the map keeps its proportions), corners rounded, north up. Null without
 * any line to draw.
 */
export function previewDrawing(preview: AgencyPreviewPayload): PreviewDrawing | null {
    const lines = preview.routes.filter(r => r.path.length >= 2);
    if (lines.length === 0) return null;
    const all = lines.flatMap(r => r.path);
    const lat0 = all.reduce((sum, [, lat]) => sum + lat, 0) / all.length;
    const lng0 = all.reduce((sum, [lng]) => sum + lng, 0) / all.length;
    const kx = Math.cos(lat0 * RAD) * M_PER_DEG_LNG;
    const project = ({ lat, lng }: { lat: number, lng: number }): [number, number] =>
        [(lng - lng0) * kx, -(lat - lat0) * M_PER_DEG_LAT];

    const routes = lines.map(route => {
        const rounded = roundCorners(route.path.map(([lng, lat]: PreviewPoint) => ({ lat, lng })));
        const points = rounded.map(project);
        const d = points.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
        return { key: route.route_id, color: route.color, d, start: points[0], end: points[points.length - 1] };
    });

    const xs = all.map(([lng]) => (lng - lng0) * kx);
    const ys = all.map(([, lat]) => -(lat - lat0) * M_PER_DEG_LAT);
    let [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const side = Math.max(maxX - minX, maxY - minY, 1);
    // A line along one axis still gets some room across it
    const grow = (lo: number, hi: number): [number, number] => {
        const missing = Math.max(0, side * MIN_ASPECT - (hi - lo)) / 2;
        return [lo - missing, hi + missing];
    };
    [minX, maxX] = grow(minX, maxX);
    [minY, maxY] = grow(minY, maxY);
    // No room in the box: the card's padding is the margin, the same on every card
    const box = [minX, minY, maxX - minX, maxY - minY];
    return { viewBox: box.map(v => v.toFixed(1)).join(' '), routes };
}
