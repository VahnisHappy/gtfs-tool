import { useEffect, useId, useState } from 'react';
import { formatElapsed, LOADING_SHOW_DELAY_MS, useElapsed, useShownAfter } from '../../../hooks/useElapsed';
import { prefersReducedMotion } from '../../../hooks/usePresence';
import { CYCLE_MS, FINISHED_MS, frameAt, loadedLoaderDrawings, loadLoaderDrawings } from '../../../services/planner/loaderDrawings';
import type { LoaderDrawing } from '../../../services/planner/loaderDrawings';
import { DRAWING_SHAPE_OPACITY, poiDrawingColors } from '../../../services/planner/poiCategories';
import { LINK_BUTTON } from '../../../theme/styles';

/**
 * One category's drawing `ms` into its loop (FINISHED_MS: complete): the
 * shape and lines in the category's drawing colours (poiDrawingColors), each still-drawing
 * line through its mask (loaderDrawings). Decorative: hidden from screen readers.
 */
export function LoaderDrawingFrame({ drawing, ms, dark }: { drawing: LoaderDrawing, ms: number, dark: boolean }) {
    const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
    const frame = frameAt(drawing, ms);
    const colours = poiDrawingColors(drawing.category, dark);
    const [vx, vy, vw, vh] = drawing.viewBox.split(/[\s,]+/).map(Number);
    return (
        <svg viewBox={drawing.viewBox} aria-hidden="true" focusable="false" className="size-30" data-category={drawing.category}>
            <defs>
                {drawing.lines.map((line, i) => {
                    const p = frame.lines[i];
                    if (p <= 0 || p >= 1 || line.reveal.kind === 'stroke') return null;
                    const r = line.reveal;
                    return (
                        <mask key={i} id={`${uid}-${i}`} maskUnits="userSpaceOnUse" x={vx - vw} y={vy - vh} width={vw * 3} height={vh * 3}>
                            {r.kind === 'sweep'
                                ? <line x1={r.x1} y1={r.y1} x2={r.x2} y2={r.y2} stroke="white" strokeWidth={r.width}
                                    strokeDasharray={`${r.length} ${r.length}`} strokeDashoffset={r.length * (1 - p)} />
                                // A ring as wide as its radius: its dash uncovers the disc like a clock hand
                                : <circle cx={r.cx} cy={r.cy} r={r.r / 2} fill="none" stroke="white" strokeWidth={r.r}
                                    strokeDasharray={`${Math.PI * r.r} ${Math.PI * r.r}`} strokeDashoffset={Math.PI * r.r * (1 - p)}
                                    transform={`rotate(${r.startAngle} ${r.cx} ${r.cy})`} />}
                        </mask>
                    );
                })}
            </defs>
            {/* Opacity on the group, so overlapping shape paths don't darken where they overlap */}
            <g fill={colours.fill} opacity={DRAWING_SHAPE_OPACITY * frame.shape}>
                {drawing.shape.map((s, i) => <path key={i} d={s.d} fillRule={s.fillRule as 'evenodd' | undefined} />)}
            </g>
            {drawing.lines.map((line, i) => {
                const p = frame.lines[i];
                if (p <= 0) return null;
                if (line.reveal.kind === 'stroke') {
                    return (
                        <path key={i} d={line.d} fill="none" className={colours.ink === 'ink' ? 'stroke-ink' : 'stroke-ink-fixed'} strokeWidth={line.reveal.strokeWidth}
                            pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - p} />
                    );
                }
                return (
                    <path key={i} d={line.d} fillRule={line.fillRule as 'evenodd' | undefined} className={colours.ink === 'ink' ? 'fill-ink' : 'fill-ink-fixed'}
                        mask={p < 1 ? `url(#${uid}-${i})` : undefined} />
                );
            })}
        </svg>
    );
}

/** Milliseconds since `running` turned true, a frame at a time; 0 while it is false */
function useLoopClock(running: boolean): number {
    const [ms, setMs] = useState(0);
    useEffect(() => {
        if (!running) return;
        const start = performance.now();
        let frame = requestAnimationFrame(function tick(now) {
            // A frame's time is when the frame began, which can be just before `start`
            setMs(Math.max(0, now - start));
            frame = requestAnimationFrame(tick);
        });
        return () => { cancelAnimationFrame(frame); setMs(0); };
    }, [running]);
    return ms;
}

/**
 * The drawings one after another, looping: each category's shape appears, its
 * lines draw, a hold, the next. With reduced motion: the first one, finished.
 */
export function LoaderDrawingLoop({ drawings, dark }: { drawings: LoaderDrawing[], dark: boolean }) {
    const [still] = useState(prefersReducedMotion);
    const ms = useLoopClock(!still && drawings.length > 0);
    if (drawings.length === 0) return null;
    const drawing = still ? drawings[0] : drawings[Math.floor(ms / CYCLE_MS) % drawings.length];
    return <LoaderDrawingFrame drawing={drawing} ms={still ? FINISHED_MS : ms % CYCLE_MS} dark={dark} />;
}

/** The loading drawings, once loaded (the planner starts loading them when it opens) */
function useLoaderDrawings(): LoaderDrawing[] | null {
    const [drawings, setDrawings] = useState(loadedLoaderDrawings);
    useEffect(() => {
        if (drawings !== null) return;
        let current = true;
        loadLoaderDrawings().then(d => { if (current) setDrawings(d); });
        return () => { current = false; };
    }, [drawings]);
    return drawings;
}

/**
 * A running POI scan: after a moment the categories' drawings, then the label,
 * elapsed time and cancel. Screen readers hear only that the scan runs.
 */
export default function ScanProgress({ label, startedAt, onCancel, dark = false }: {
    label: string, startedAt: number | null, onCancel: () => void,
    /** Dark theme: the drawings' line ink follows it */
    dark?: boolean,
}) {
    const elapsed = useElapsed(startedAt);
    const shown = useShownAfter(true, LOADING_SHOW_DELAY_MS);
    const drawings = useLoaderDrawings();
    return (
        <div className="flex flex-col items-center gap-1 py-3">
            {/* The drawing's room from the start, so the text below never moves when it appears */}
            <div aria-hidden="true" className="flex size-30 items-center justify-center">
                {shown && (drawings?.length
                    ? <LoaderDrawingLoop drawings={drawings} dark={dark} />
                    // No drawings (still loading, or failed): the plain spinner
                    : <div className="size-5 animate-spin rounded-full border-b-2 border-spinner" />)}
            </div>
            <span role="status" className="sr-only">{label}</span>
            <div className="flex items-center justify-center gap-2">
                <span className="text-sm text-ink-muted">
                    {label}... <span className="tabular-nums">{formatElapsed(elapsed)}</span>
                </span>
                <button type="button" onClick={onCancel} className={LINK_BUTTON}>cancel</button>
            </div>
        </div>
    );
}
