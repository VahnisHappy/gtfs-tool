import { poi_categories } from '../../data';

/**
 * The planner's loading drawings (src/assets/loaders/<category>.svg, the
 * category id with spaces as dashes): each file's `line` group (paths in file
 * order, nested groups included) is drawn one path after another in the ink
 * colour over the rest, the shape, in the category's POI colour. A file
 * replaced with one of the same name and groups needs no code change.
 *
 * The lines are mostly outlined strokes (filled paths), so each one is
 * revealed through its own mask: a thick white stroke along the path's longest
 * direction, or for a roundish path a circular sweep around its centre, grown
 * with its dash offset. A path with a real stroke draws that stroke instead.
 */

/** One path of the drawing, in its own coordinates (the files use no transforms) */
export type DrawingPath = { d: string; fillRule?: string };

/** How a line path is revealed */
export type LineReveal =
    /** A straight white stroke from (x1, y1) to (x2, y2), `width` wide, `length` long */
    | { kind: 'sweep'; x1: number; y1: number; x2: number; y2: number; width: number; length: number }
    /** A disc of radius `r` uncovered clockwise from `startAngle` (degrees, 0 = 3 o'clock) */
    | { kind: 'circle'; cx: number; cy: number; r: number; startAngle: number }
    /** The path's own stroke, drawn along its length */
    | { kind: 'stroke'; strokeWidth: number };

export type DrawingLine = DrawingPath & { reveal: LineReveal; /** ms into the drawing */ start: number; end: number };

export type LoaderDrawing = {
    category: string;
    viewBox: string;
    shape: DrawingPath[];
    lines: DrawingLine[];
};

/** The loop of one category: the shape fades in, the lines draw one after another, a hold */
export const SHAPE_IN_MS = 250;
export const DRAW_MS = 1800;
export const HOLD_MS = 700;
export const CYCLE_MS = SHAPE_IN_MS + DRAW_MS + HOLD_MS;

/** A path whose narrow side is at least this share of its long side is revealed by a circular sweep */
const ROUND_RATIO = 0.55;
/** Extra mask around each path, in viewBox units, so anti-aliased edges are covered too */
const MARGIN = 1;
/** The shortest line gets at least this share of the average line's drawing time */
const MIN_SHARE = 0.3;

type Point = [number, number];

/**
 * The path's end and control points, absolute: they enclose the path (a Bézier
 * curve stays inside its control points), so a mask covering them covers it.
 * Arcs contribute their end points and a radius around them.
 */
export function pathPoints(d: string): Point[] {
    const points: Point[] = [];
    let x = 0, y = 0, startX = 0, startY = 0;
    const re = /([MmLlHhVvCcSsQqTtAaZz])([^MmLlHhVvCcSsQqTtAaZz]*)/g;
    for (const [, cmd, args] of d.matchAll(re)) {
        const n = (args.match(/-?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) ?? []).map(Number);
        const rel = cmd === cmd.toLowerCase();
        const C = cmd.toUpperCase();
        if (C === 'Z') { x = startX; y = startY; continue; }
        const size = { M: 2, L: 2, T: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, A: 7 }[C] ?? 2;
        for (let i = 0; i + size <= n.length; i += size) {
            const a = n.slice(i, i + size);
            const ox = rel ? x : 0, oy = rel ? y : 0;
            if (C === 'H') { x = a[0] + (rel ? x : 0); points.push([x, y]); continue; }
            if (C === 'V') { y = a[0] + (rel ? y : 0); points.push([x, y]); continue; }
            if (C === 'A') {
                const r = Math.max(Math.abs(a[0]), Math.abs(a[1]));
                const ex = a[5] + ox, ey = a[6] + oy;
                for (const [px, py] of [[x, y], [ex, ey]]) points.push([px - r, py - r], [px + r, py + r]);
                x = ex; y = ey;
                continue;
            }
            for (let j = 0; j < size; j += 2) points.push([a[j] + ox, a[j + 1] + oy]);
            x = a[size - 2] + ox; y = a[size - 1] + oy;
            if (C === 'M' && i === 0) { startX = x; startY = y; }
        }
    }
    return points;
}

/** How to reveal a filled path: along its principal axis, or a sweep around it when it is roundish */
export function revealFor(points: Point[]): LineReveal {
    if (points.length === 0) return { kind: 'circle', cx: 0, cy: 0, r: 0, startAngle: 0 };
    const cx = points.reduce((s, p) => s + p[0], 0) / points.length;
    const cy = points.reduce((s, p) => s + p[1], 0) / points.length;
    let sxx = 0, syy = 0, sxy = 0;
    for (const [px, py] of points) {
        sxx += (px - cx) ** 2; syy += (py - cy) ** 2; sxy += (px - cx) * (py - cy);
    }
    const angle = 0.5 * Math.atan2(2 * sxy, sxx - syy);
    const ux = Math.cos(angle), uy = Math.sin(angle);
    let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
    for (const [px, py] of points) {
        const u = (px - cx) * ux + (py - cy) * uy;
        const v = -(px - cx) * uy + (py - cy) * ux;
        minU = Math.min(minU, u); maxU = Math.max(maxU, u);
        minV = Math.min(minV, v); maxV = Math.max(maxV, v);
    }
    const [firstX, firstY] = points[0];
    const long = maxU - minU, short = maxV - minV;
    if (long === 0 || short / long >= ROUND_RATIO) {
        const r = Math.max(...points.map(([px, py]) => Math.hypot(px - cx, py - cy))) + MARGIN;
        return { kind: 'circle', cx, cy, r, startAngle: Math.atan2(firstY - cy, firstX - cx) * 180 / Math.PI };
    }
    // From the end nearer the path's first point, so it draws the way it was drawn
    const firstU = (firstX - cx) * ux + (firstY - cy) * uy;
    const [fromU, toU] = firstU - minU <= maxU - firstU ? [minU - MARGIN, maxU + MARGIN] : [maxU + MARGIN, minU - MARGIN];
    const midV = (minV + maxV) / 2;
    const at = (u: number): Point => [cx + u * ux - midV * uy, cy + u * uy + midV * ux];
    const [x1, y1] = at(fromU), [x2, y2] = at(toU);
    return { kind: 'sweep', x1, y1, x2, y2, width: short + 2 * MARGIN, length: Math.abs(toU - fromU) };
}

/** A reveal's length, for sharing the drawing time between the lines */
function revealLength(reveal: LineReveal, points: Point[]): number {
    if (reveal.kind === 'sweep') return reveal.length;
    if (reveal.kind === 'circle') return Math.PI * reveal.r;
    let length = 0;
    for (let i = 1; i < points.length; i++) length += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
    return length;
}

const hasRealStroke = (el: Element) => {
    const stroke = el.getAttribute('stroke');
    const fill = el.getAttribute('fill');
    return stroke !== null && stroke !== 'none' && fill === 'none';
};

const isBackground = (el: Element) => el.tagName.toLowerCase() === 'rect'
    && /^(white|#fff|#ffffff)$/i.test(el.getAttribute('fill') ?? '')
    && !el.getAttribute('x') && !el.getAttribute('y');

/** A drawing from its SVG text; its masks and timings are worked out here, once */
export function parseLoaderDrawing(svg: string, category: string): LoaderDrawing {
    const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
    const root = doc.documentElement;
    const lineGroup = root.querySelector('#line');
    const toPath = (el: Element): DrawingPath => ({
        d: el.getAttribute('d') ?? '',
        ...(el.getAttribute('fill-rule') ? { fillRule: el.getAttribute('fill-rule')! } : {}),
    });

    const shape = [...root.querySelectorAll('path')]
        .filter(el => !lineGroup?.contains(el) && !isBackground(el) && el.getAttribute('fill') !== 'none')
        .map(toPath);

    const measured = [...(lineGroup?.querySelectorAll('path') ?? [])].map(el => {
        const path = toPath(el);
        const points = pathPoints(path.d);
        const reveal: LineReveal = hasRealStroke(el)
            ? { kind: 'stroke', strokeWidth: Number(el.getAttribute('stroke-width') ?? 1) }
            : revealFor(points);
        return { path, reveal, length: revealLength(reveal, points) };
    });
    const mean = measured.reduce((s, m) => s + m.length, 0) / Math.max(1, measured.length);
    const weights = measured.map(m => Math.max(m.length, MIN_SHARE * mean, 1e-6));
    const total = weights.reduce((s, w) => s + w, 0);
    let at = 0;
    const lines = measured.map(({ path, reveal }, i) => {
        const start = at;
        at += (weights[i] / total) * DRAW_MS;
        return { ...path, reveal, start, end: i === measured.length - 1 ? DRAW_MS : at };
    });

    return { category, viewBox: root.getAttribute('viewBox') ?? '0 0 120 120', shape, lines };
}

/** What shows `ms` into a category's loop: the shape's opacity (0–1) and each line's share drawn (0–1) */
export function frameAt(drawing: LoaderDrawing, ms: number): { shape: number; lines: number[] } {
    const t = Math.max(0, ms);
    const drawn = t - SHAPE_IN_MS;
    return {
        shape: Math.min(1, t / SHAPE_IN_MS),
        lines: drawing.lines.map(l => Math.min(1, Math.max(0, (drawn - l.start) / (l.end - l.start)))),
    };
}

/** The finished drawing: what a still (reduced motion, a gallery still) shows */
export const FINISHED_MS = SHAPE_IN_MS + DRAW_MS;

/** File name (no extension) of a category's drawing: its id, spaces as dashes */
export const drawingFileName = (categoryId: string) => categoryId.replace(/\s+/g, '-');

/** The drawing files, fetched on first use: a separate chunk each */
const FILES = import.meta.glob<string>('../../assets/loaders/*.svg', { query: '?raw', import: 'default' });

let loading: Promise<LoaderDrawing[]> | null = null;
let loaded: LoaderDrawing[] | null = null;

/**
 * The drawings of the POI categories that have one, in the categories' order;
 * a file for no category is ignored. Fetched and parsed once: the planner
 * calls this when it opens, the scan shows them when they are ready.
 */
export function loadLoaderDrawings(): Promise<LoaderDrawing[]> {
    loading ??= Promise.all(poi_categories.map(async ({ id }) => {
        const load = FILES[`../../assets/loaders/${drawingFileName(id)}.svg`];
        return load ? parseLoaderDrawing(await load(), id) : null;
    })).then(drawings => {
        loaded = drawings.filter(d => d !== null);
        return loaded;
    }).catch(() => {
        loading = null; // a failed chunk is tried again next time; the scan shows no drawing meanwhile
        return [];
    });
    return loading;
}

/** The drawings if they are loaded, else null */
export const loadedLoaderDrawings = (): LoaderDrawing[] | null => loaded;
