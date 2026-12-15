import { Fragment, useEffect, useId, useRef, useState } from 'react';
import type { DragEvent, KeyboardEvent } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import type { RootState } from '../../store';
import { RouteActions } from '../../store/actions';
import Tooltip from '../atoms/Tooltip';
import { stopHighlight } from '../../services/stopHighlight';
import { MAX_TRANSFER_CHIPS, MIN_ROUTE_STOPS, placeholderSide, stepIndex, transfersAt } from '../../services/stripMap';
import type { Transfer } from '../../services/stripMap';

interface RouteStopsSectionProps {
    /** The route's stops in order, by stop_id */
    stopIds: string[];
    /** The route's colour (#rrggbb), for the line and the stop circles */
    color: string;
    /** A save was tried with too few stops: the "at least 2 stops" hint turns into a red error */
    showError?: boolean;
}

const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-edge';
/** Row tools (drag handle, remove): shown on hover and keyboard focus, always on touch screens */
const rowTool = 'invisible group-hover:visible group-focus-within:visible [@media(hover:none)]:visible';

/**
 * The line and the stop's circle, in the route colour. The line runs through
 * the whole column (from the circle down for the first stop, up for the last);
 * a wider panel-contrast stroke under it keeps a light or dark route colour
 * visible on both panel themes. Termini: larger, filled; others: a ring.
 */
function StopNode({ color, position }: { color: string, position: 'first' | 'middle' | 'last' | 'only' | 'gap' }) {
    const top = position === 'middle' || position === 'last' || position === 'gap';
    const bottom = position === 'middle' || position === 'first' || position === 'gap';
    const terminus = position === 'first' || position === 'last' || position === 'only';
    return (
        <svg aria-hidden="true" className="h-full w-6 shrink-0 overflow-visible" preserveAspectRatio="none" viewBox="0 0 24 36">
            {top && <line x1="12" y1="0" x2="12" y2="18" strokeWidth="6" className="stroke-glass-rule" />}
            {bottom && <line x1="12" y1="18" x2="12" y2="36" strokeWidth="6" className="stroke-glass-rule" />}
            {top && <line x1="12" y1="0" x2="12" y2="18" strokeWidth="4" stroke={color} />}
            {bottom && <line x1="12" y1="18" x2="12" y2="36" strokeWidth="4" stroke={color} />}
            {position !== 'gap' && (terminus
                ? <circle cx="12" cy="18" r="7" fill={color} strokeWidth="1.5" className="stroke-ink-muted" />
                : <circle cx="12" cy="18" r="4.5" strokeWidth="2.5" stroke={color} className="fill-panel-solid" />)}
        </svg>
    );
}

/** Other routes at the stop: up to three chips, then "+n" listing the rest */
function TransferChips({ transfers, tooltipId }: { transfers: Transfer[], tooltipId: string }) {
    if (transfers.length === 0) return null;
    const shown = transfers.slice(0, MAX_TRANSFER_CHIPS);
    const rest = transfers.slice(MAX_TRANSFER_CHIPS);
    const chip = 'flex max-w-20 shrink-0 items-center gap-1 rounded-full border border-glass-rule px-1.5 text-xs leading-5 text-ink-soft';
    return (
        <span aria-hidden="true" className="flex shrink-0 items-center gap-1">
            {shown.map(t => (
                <span key={t.id} className={chip}>
                    <svg viewBox="0 0 8 8" className="size-2 shrink-0"><circle cx="4" cy="4" r="4" fill={t.color} /></svg>
                    <span className="truncate">{t.label}</span>
                </span>
            ))}
            {rest.length > 0 && (
                <Tooltip id={tooltipId} text={rest.map(t => t.label).join(', ')} placement="below-end">
                    <span className={chip}>+{rest.length}</span>
                </Tooltip>
            )}
        </span>
    );
}

/**
 * The route's stops as a transit strip map: a line in the route colour through
 * a circle per stop, each with its number, stop ID, name and the other routes
 * there. Reorder by dragging the handle or with Alt+↑ / Alt+↓ on a focused row;
 * the trash button removes the stop from this route only. Hovering or focusing
 * a row highlights the stop on the map.
 */
export default function RouteStopsSection({ stopIds, color, showError = false }: RouteStopsSectionProps) {
    const dispatch = useDispatch();
    const stops = useSelector((state: RootState) => state.stopState.data);
    const routes = useSelector((state: RootState) => state.routeState.data);
    const [draggedIdx, setDraggedIdx] = useState<number | null>(null);
    const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);
    const [announcement, setAnnouncement] = useState('');
    /** After a keyboard move, the row to focus once it has re-rendered at its new place */
    const pendingFocus = useRef<number | null>(null);
    const rowRefs = useRef<(HTMLLIElement | null)[]>([]);
    const baseId = useId();

    // The route's own order (duplicates allowed, e.g. a loop), resolved by stop_id
    const stopById = new Map(stops.map(s => [s.id.value, s]));
    const lineColor = color || '#00a8e8';

    useEffect(() => {
        if (pendingFocus.current === null) return;
        rowRefs.current[pendingFocus.current]?.focus();
        pendingFocus.current = null;
    }, [stopIds]);
    // No highlight left behind when the list goes away
    useEffect(() => () => stopHighlight.set(null), []);

    const handleRemoveStop = (arrayIndex: number) => {
        stopHighlight.set(null);
        dispatch(RouteActions.removeStopFromRouteByArrayIndex(arrayIndex));
        setAnnouncement(`${stopIds[arrayIndex]} removed from the route`);
    };

    const handleDragStart = (e: DragEvent, idx: number) => {
        e.dataTransfer.effectAllowed = 'move';
        setDraggedIdx(idx);
    };
    const handleDragOver = (e: DragEvent, idx: number) => {
        e.preventDefault();
        if (dragOverIdx !== idx) setDragOverIdx(idx);
    };
    const handleDrop = (toIdx: number) => {
        if (draggedIdx !== null && draggedIdx !== toIdx) {
            dispatch(RouteActions.reorderStopsInRoute({ fromIndex: draggedIdx, toIndex: toIdx }));
            setAnnouncement(`${stopIds[draggedIdx]} moved to position ${toIdx + 1}`);
        }
        setDraggedIdx(null);
        setDragOverIdx(null);
    };
    const handleDragEnd = () => {
        setDraggedIdx(null);
        setDragOverIdx(null);
    };

    /** Alt+↑ / Alt+↓ on a focused row moves it one place */
    const handleRowKeyDown = (e: KeyboardEvent, idx: number) => {
        if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') || e.target !== e.currentTarget) return;
        e.preventDefault();
        const to = stepIndex(idx, e.key === 'ArrowUp' ? -1 : 1, stopIds.length);
        if (to === null) return;
        dispatch(RouteActions.reorderStopsInRoute({ fromIndex: idx, toIndex: to }));
        setAnnouncement(`${stopIds[idx]} moved to position ${to + 1}`);
        pendingFocus.current = to;
    };

    const placeholderAt = draggedIdx !== null && dragOverIdx !== null ? placeholderSide(draggedIdx, dragOverIdx) : null;
    // The drop placeholder: the line runs through it, and a drop on it lands where it shows
    const gap = (
        <li
            aria-hidden="true"
            onDragOver={e => e.preventDefault()}
            onDrop={() => { if (dragOverIdx !== null) handleDrop(dragOverIdx); }}
            className="flex h-9 items-stretch pl-6"
        >
            <StopNode color={lineColor} position="gap" />
            <span className="my-1.5 ml-2 flex-1 rounded-md border border-primary bg-primary/10" />
        </li>
    );
    const last = stopIds.length - 1;
    const instructionsId = `${baseId}-instructions`;

    return (
        <section aria-labelledby={`${baseId}-title`} className="border-t border-glass-rule pt-4">
            <h4 id={`${baseId}-title`} className="mb-2 text-sm font-semibold text-ink">
                stop sequence ({stopIds.length})
            </h4>
            <p id={instructionsId} className="sr-only">Alt plus up or down arrow moves the focused stop.</p>
            <p aria-live="polite" className="sr-only">{announcement}</p>

            {stopIds.length > 0 ? (
                <ol aria-label="stops in order" className="-mx-1">
                    {stopIds.map((stopId, idx) => {
                        const stop = stopById.get(stopId);
                        const name = stop ? (stop.name.value || 'unnamed stop') : 'stop not found';
                        const isDragging = draggedIdx === idx;
                        const transfers = transfersAt(stopId, routes);
                        const position = stopIds.length === 1 ? 'only' : idx === 0 ? 'first' : idx === last ? 'last' : 'middle';
                        const showGap = dragOverIdx === idx && placeholderAt !== null;
                        return (
                            <Fragment key={`${stopId}-${idx}`}>
                                    {showGap && placeholderAt === 'before' && gap}
                                    <li
                                        ref={el => { rowRefs.current[idx] = el; }}
                                        tabIndex={0}
                                        aria-label={`${idx + 1} of ${stopIds.length}: ${stopId}, ${name}${transfers.length > 0 ? `, also on ${transfers.map(t => t.label).join(', ')}` : ''}`}
                                        aria-describedby={instructionsId}
                                        onKeyDown={e => handleRowKeyDown(e, idx)}
                                        onMouseEnter={() => stopHighlight.set(stopId)}
                                        onMouseLeave={() => stopHighlight.set(null)}
                                        onFocus={() => stopHighlight.set(stopId)}
                                        onBlur={() => stopHighlight.set(null)}
                                        onDragOver={e => handleDragOver(e, idx)}
                                        onDrop={() => handleDrop(idx)}
                                        className={`group flex h-9 items-stretch rounded-md pr-1 text-sm transition-colors hover:bg-panel-hover ${focusRing} ${
                                            isDragging ? 'bg-panel-selected shadow-md' : ''}`}
                                    >
                                        {/* Drag handle: the row is dragged by it */}
                                        <span
                                            draggable
                                            onDragStart={e => handleDragStart(e, idx)}
                                            onDragEnd={handleDragEnd}
                                            title="drag to reorder"
                                            className={`flex w-6 shrink-0 cursor-grab items-center justify-center text-ink-muted active:cursor-grabbing ${rowTool}`}
                                        >
                                            <svg aria-hidden="true" className="size-3.5" fill="currentColor" viewBox="0 0 20 20">
                                                <path d="M7 2a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM7 8a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM7 14a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM13 2a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM13 8a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM13 14a2 2 0 1 1-4 0 2 2 0 0 1 4 0z" />
                                            </svg>
                                        </span>
                                        <StopNode color={lineColor} position={position} />
                                        <span className="ml-2 flex min-w-0 flex-1 items-center gap-2">
                                            <span aria-hidden="true" className="w-4 shrink-0 text-right text-xs tabular-nums text-ink-muted">{idx + 1}</span>
                                            <span className="shrink-0 font-medium text-ink">{stopId}</span>
                                            <span className={`min-w-0 truncate ${stop ? 'text-ink-soft' : 'italic text-ink-muted'}`}>{name}</span>
                                            <TransferChips transfers={transfers} tooltipId={`${baseId}-more-${idx}`} />
                                        </span>
                                        <Tooltip id={`${baseId}-remove-${idx}`} text="remove from route" placement="below-end" className="shrink-0 items-center">
                                            <button
                                                type="button"
                                                onClick={() => handleRemoveStop(idx)}
                                                aria-label={`remove ${stopId} from route`}
                                                className={`flex size-7 items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-glass-hover hover:text-danger-ink ${focusRing} ${rowTool}`}
                                            >
                                                <svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" className="size-4" viewBox="0 0 20 20" fill="currentColor">
                                                    <path fillRule="evenodd" d="M9 2a1 1 0 00-.894.553L7.382 4H4a1 1 0 000 2v10a2 2 0 002 2h8a2 2 0 002-2V6a1 1 0 100-2h-3.382l-.724-1.447A1 1 0 0011 2H9zM7 8a1 1 0 012 0v6a1 1 0 11-2 0V8zm5-1a1 1 0 00-1 1v6a1 1 0 102 0V8a1 1 0 00-1-1z" clipRule="evenodd" />
                                                </svg>
                                            </button>
                                        </Tooltip>
                                    </li>
                                    {showGap && placeholderAt === 'after' && gap}
                            </Fragment>
                        );
                    })}
                </ol>
            ) : (
                <p className="text-sm italic text-ink-muted">no stops added yet. click on the map to add stops.</p>
            )}

            {stopIds.length < MIN_ROUTE_STOPS && (
                // A muted hint while the route is being built; red only once a save was tried
                <p role="status" className={`mt-2 text-sm ${showError ? 'text-danger-ink' : 'text-ink-muted'}`}>a route needs at least {MIN_ROUTE_STOPS} stops</p>
            )}
        </section>
    );
}
