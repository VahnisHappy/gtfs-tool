import { useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import type { Agency } from '../../types';
import { AppActions, AgencyActions } from '../../store/actions';
import { agencyApi, ApiError, errorReason, gtfsApi, type AgencyPreviewPayload } from '../../services/api';
import { count, countsText, previewDrawing, projectLabel, shownUrl, webUrl, type PreviewDrawing } from '../../services/projectPreview';
import { useMenuPopover } from '../../hooks/useMenuPopover';
import ConfirmDialog from '../molecules/ConfirmDialog';
import Notice from '../molecules/Notice';
import Tooltip from '../atoms/Tooltip';
import { CARD_OPEN, FOCUS_RING, LINK_BUTTON, NOTE_BOX, PAGE_POPOVER, POPOVER_MOTION, navItemClass } from '../../theme/styles';

/** A tile's preview: loading, failed, or the project's counts and route lines */
export type TilePreview = 'loading' | 'failed' | AgencyPreviewPayload;

export type ProjectTileProps = {
    agency: Agency;
    preview: TilePreview;
    onEdit: () => void;
    /** Something in the project changed (imported, deleted): the page reloads the previews */
    onChanged: () => void;
};

const MENU_ITEMS = ['edit', 'import', 'delete'] as const;

/** The route map: each route in its own colour on a white casing, the same widths on every card; decorative (hidden from screen readers) */
function RouteMap({ drawing }: { drawing: PreviewDrawing }) {
    return (
        <svg viewBox={drawing.viewBox} preserveAspectRatio="xMidYMid meet" className="absolute inset-0 size-full overflow-visible p-4 text-route" aria-hidden="true" focusable="false">
            <g fill="none" strokeLinecap="round" strokeLinejoin="round">
                {/* White casings first, so close colours stay apart where lines cross or run together */}
                {drawing.routes.map(r => <path key={`c-${r.key}`} d={r.d} stroke="white" strokeWidth={6} vectorEffect="non-scaling-stroke" />)}
                {drawing.routes.map(r => <path key={r.key} d={r.d} stroke={r.color ?? 'currentColor'} strokeWidth={3} vectorEffect="non-scaling-stroke" />)}
            </g>
        </svg>
    );
}

/** Routes without a line (and the first-project tile): a pale dashed line across the map's space */
export function NoLines() {
    return (
        <svg viewBox="0 0 100 50" preserveAspectRatio="none" className="absolute inset-0 size-full p-4 text-primary/30" aria-hidden="true" focusable="false">
            <path d="M4 38 C 28 38, 30 14, 52 14 S 80 30, 96 12" fill="none" stroke="currentColor" strokeWidth={2} strokeDasharray="6 6" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        </svg>
    );
}

/** A url or timezone row's value: "not set" (muted) when empty */
function NotSet() {
    return <span className="text-ink-muted">not set</span>;
}

/** What an import said: a success with its notes, or why it failed (lines: one per problem) */
type ImportOutcome = { status: 'success' | 'error'; message: string; lines: string[] };

/** A refused file (400) lists its problems; anything else failed on the way, and the import saves all or nothing */
function importFailure(error: unknown): ImportOutcome {
    const problems = error instanceof ApiError ? (error.details as { problems?: unknown } | undefined)?.problems : undefined;
    if (Array.isArray(problems) && problems.every(p => typeof p === 'string') && problems.length > 0) {
        return { status: 'error', message: "Couldn't import the file. Nothing was changed.", lines: problems };
    }
    return { status: 'error', message: `Couldn't import the file: ${errorReason(error)}. Nothing was changed.`, lines: [] };
}

/**
 * A project card on the projects page: its route map on top (a light tint, 8rem: about 45 % of
 * a card at its least height; the card grows below it for an import's messages), then on white
 * the project's name with the "…" button, "8 routes, 106 stops, 1 trip",
 * and the url and timezone. The whole card opens the project (mouse and keyboard, the shared
 * focus ring round the card; hover darkens the map). The "…" menu (edit, import, delete) and
 * the url link sit above it and never open the project. An import's progress, result and
 * errors stay on the card.
 */
export default function ProjectTile({ agency, preview, onEdit, onChanged }: ProjectTileProps) {
    const navigate = useNavigate();
    const dispatch = useDispatch();
    const name = projectLabel(agency);
    const menu = useMenuPopover({ itemCount: MENU_ITEMS.length });
    const fileInputRef = useRef<HTMLInputElement>(null);
    const [importing, setImporting] = useState(false);
    const [importResult, setImportResult] = useState<ImportOutcome | null>(null);
    const [askDelete, setAskDelete] = useState(false);
    const [deleting, setDeleting] = useState(false);

    const loaded = typeof preview === 'object' ? preview : null;
    const drawing = loaded ? previewDrawing(loaded) : null;
    const counts = loaded ? countsText(loaded) : null;
    const url = agency.url.value.trim();
    const href = webUrl(url);
    const timezone = agency.timezone.value.trim();
    const id = useId();

    const openProject = () => {
        dispatch(AgencyActions.setActiveAgency(agency.id.value));
        dispatch(AppActions.setContent('stops'));
        navigate('/app');
    };

    const choose = (item: (typeof MENU_ITEMS)[number]) => {
        // Focus back on "…" first: a dialog opened next returns it there when it closes
        menu.close(true);
        if (item === 'edit') onEdit();
        else if (item === 'import') fileInputRef.current?.click();
        else setAskDelete(true);
    };

    const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setImporting(true);
        setImportResult(null);
        try {
            const { imported } = await gtfsApi.importZip(file, agency.id.value);
            const parts: string[] = [];
            if (imported.stops > 0) parts.push(count(imported.stops, 'stop', 'stops'));
            if (imported.routes > 0) parts.push(count(imported.routes, 'route', 'routes'));
            if (imported.calendars > 0) parts.push(count(imported.calendars, 'calendar', 'calendars'));
            if (imported.trips > 0) parts.push(count(imported.trips, 'trip', 'trips'));
            if (imported.stopTimes > 0) parts.push(count(imported.stopTimes, 'stop time', 'stop times'));
            if (imported.shapes > 0) parts.push(count(imported.shapes, 'shape', 'shapes'));
            const notes = imported.notes ?? [];
            setImportResult({ status: 'success', message: parts.length > 0 ? `Imported ${parts.join(', ')}.` : 'Imported. The file had nothing to add.', lines: notes });
            // A plain success goes after a while; one with notes, and an error, stay until dismissed or the next import
            if (notes.length === 0) setTimeout(() => setImportResult(r => (r?.status === 'success' && r.lines.length === 0 ? null : r)), 5000);
        } catch (error) {
            console.error('Failed to import GTFS:', error);
            setImportResult(importFailure(error));
        } finally {
            setImporting(false);
            // The same file can be chosen again
            if (fileInputRef.current) fileInputRef.current.value = '';
            onChanged();
        }
    };

    const confirmDelete = async () => {
        setDeleting(true);
        try {
            await agencyApi.delete(agency.id.value);
            dispatch(AgencyActions.removeAgency(agency.id.value));
        } catch (error) {
            // The page says why (projectDeleteFailure); the project stays
            console.error('Failed to delete agency:', error);
        } finally {
            setDeleting(false);
            setAskDelete(false);
            onChanged();
        }
    };

    return (
        <div className="group/card relative flex min-w-0 flex-1 flex-col rounded-xl bg-panel-solid">
            {/* The map's room is there while loading too, so nothing moves when it arrives */}
            <div className="relative h-32 shrink-0 rounded-t-xl bg-tile transition-colors group-has-[[data-open-project]:hover]/card:bg-tile-hover" aria-hidden="true">
                {drawing ? <RouteMap drawing={drawing} /> : loaded && loaded.route_count > 0 && <NoLines />}
            </div>

            <div className="flex min-w-0 flex-1 flex-col px-4 pb-4 pt-3">
                <div className="flex items-center gap-2">
                    {/* Covers the whole card (CARD_OPEN); the "…" and the url link sit above it */}
                    <button
                        type="button"
                        data-open-project
                        onClick={openProject}
                        aria-describedby={`${id}-counts`}
                        className={`min-w-0 flex-1 truncate text-left text-base font-semibold text-ink ${CARD_OPEN}`}
                    >
                        {name}
                    </button>
                    <div {...menu.rootProps} className="relative z-10 shrink-0">
                        <button
                            {...menu.buttonProps}
                            aria-label={`project actions, ${name}`}
                            className={`-my-1 flex size-8 items-center justify-center rounded-md text-ink transition-colors hover:bg-panel-hover hover:text-primary-ink ${FOCUS_RING}`}
                        >
                            {/* Phosphor DotsThree, bold */}
                            <svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" width="18" height="18" fill="currentColor" viewBox="0 0 256 256">
                                <path d="M144,128a16,16,0,1,1-16-16A16,16,0,0,1,144,128ZM60,112a16,16,0,1,0,16,16A16,16,0,0,0,60,112Zm136,0a16,16,0,1,0,16,16A16,16,0,0,0,196,112Z" />
                            </svg>
                        </button>
                        {menu.present && (
                            <div
                                {...menu.menuProps}
                                aria-label={`project actions, ${name}`}
                                className={`${PAGE_POPOVER} z-10 flex w-36 flex-col gap-0.5 p-1 ${POPOVER_MOTION.base} ${menu.shown ? POPOVER_MOTION.shown : POPOVER_MOTION.hidden}`}
                            >
                                {MENU_ITEMS.map((item, i) => (
                                    <button
                                        key={item}
                                        {...menu.itemProps(i)}
                                        type="button"
                                        role="menuitem"
                                        disabled={item === 'import' && importing}
                                        onClick={() => choose(item)}
                                        className={`flex h-8 w-full items-center rounded-lg px-2.5 text-left text-sm font-medium transition-colors disabled:cursor-wait disabled:opacity-60 ${
                                            item === 'delete' ? `text-danger-ink hover:bg-danger/10 ${FOCUS_RING}` : navItemClass(false)
                                        }`}
                                    >
                                        {item === 'import' && importing ? 'importing…' : item}
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
                {/* Loading or failed: the line keeps its height, empty */}
                <p id={`${id}-counts`} className="min-h-5 text-sm text-ink-muted">{counts}</p>

                <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5 text-sm">
                    <dt className="text-ink-muted">url</dt>
                    <dd className="min-w-0">
                        {url ? (
                            <Tooltip id={`${id}-url`} text={url} className="relative z-10 max-w-full">
                                {href ? (
                                    <a href={href} target="_blank" rel="noopener noreferrer" aria-describedby={`${id}-url`} className={`block truncate rounded text-primary-ink underline-offset-2 hover:underline ${FOCUS_RING}`}>
                                        {shownUrl(url)}
                                    </a>
                                ) : (
                                    <span className="block truncate text-ink">{shownUrl(url)}</span>
                                )}
                            </Tooltip>
                        ) : <NotSet />}
                    </dd>
                    <dt className="text-ink-muted">timezone</dt>
                    <dd className="min-w-0 truncate text-ink">{timezone || <NotSet />}</dd>
                </dl>

            {(importing || importResult) && (
                <div className="relative z-10 mt-2" role="status">
                    {importing && <p className="text-sm text-ink">Importing the GTFS file…</p>}
                    {importResult?.status === 'success' && <p className="text-sm text-ink">{importResult.message}</p>}
                    {importResult?.status === 'success' && importResult.lines.length > 0 && (
                        <div className={`mt-1.5 ${NOTE_BOX}`}>
                            {importResult.lines.map(line => <p key={line}>{line}</p>)}
                        </div>
                    )}
                    {importResult?.status === 'error' && (
                        <Notice>
                            {importResult.message}
                            {importResult.lines.map(line => <span key={line} className="mt-1 block">{line}</span>)}
                        </Notice>
                    )}
                    {importResult && importResult.lines.length > 0 && (
                        <button type="button" onClick={() => setImportResult(null)} className={`mt-1 ${LINK_BUTTON}`}>dismiss</button>
                    )}
                </div>
            )}

            </div>

            {/* The GTFS file to import (opened by the menu's "import") */}
            <input ref={fileInputRef} type="file" accept=".zip" className="hidden" tabIndex={-1} aria-hidden="true" onChange={handleFileSelected} />

            <ConfirmDialog
                isOpen={askDelete}
                title={`delete project ${name}?`}
                confirmLabel="delete"
                tone="danger"
                busy={deleting}
                busyLabel="deleting…"
                onConfirm={() => { void confirmDelete(); }}
                onCancel={() => setAskDelete(false)}
            >
                <p>Its stops, routes, calendars and trips are deleted with it. This can't be undone.</p>
            </ConfirmDialog>
        </div>
    );
}
