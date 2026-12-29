import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Provider } from 'react-redux';
import { ModalHost } from '../../components/atoms/modalHost';
import { DETAIL_PANEL_FILL, PANEL_FILL, PANEL_FRAME } from '../../theme/styles';
import UnsavedChangesProvider from '../../components/organisms/UnsavedChangesProvider';
import { PANEL_WIDTH } from '../../services/mapFocus';
import MapActions from '../../store/slices/mapSlice';
import { MAP_STYLES } from '../../data';
import { countText, usageOf, type Usage } from './usage';
import { makeGalleryStore, type GalleryDispatch } from './galleryStore';
import { useGalleryDark } from './galleryContext';

/** A count of files, generated from the sources, with their list on opening */
export function UsageDetails({ label, load }: { label: ReactNode; load: () => Promise<Usage> }) {
    const [usage, setUsage] = useState<Usage | null>(null);
    useEffect(() => {
        let live = true;
        load().then(u => { if (live) setUsage(u); });
        return () => { live = false; };
    }, [load]);
    return (
        <details className="text-xs">
            <summary className="cursor-pointer text-ink-muted">
                {label}
                {usage === null ? 'counting…' : countText(usage)}
            </summary>
            {usage && (
                <ul className="mt-1 ml-4 list-disc text-ink-muted">
                    {[...usage.files, ...usage.tests].map(p => <li key={p}><code>{p}</code></li>)}
                </ul>
            )}
        </details>
    );
}

/** "path, used by 7 files (+3 tests)": the files that import it */
function UsageLine({ file }: { file: string }) {
    const load = useCallback(() => usageOf(file), [file]);
    return <UsageDetails load={load} label={<><code className="text-ink">{file}</code>{', used by '}</>} />;
}

/** One component: its name (a link to it alone), the files an edit touches with who uses them, and its states */
export function Entry({ name, files, note, children }: { name: string; files: string[]; note?: ReactNode; children: ReactNode }) {
    return (
        <section id={`c-${name}`} className="mb-12 scroll-mt-4">
            <h2 className="text-base font-semibold text-ink">
                <a href={`#/dev/ui-states?c=${encodeURIComponent(name)}`} className="hover:underline">{name}</a>
            </h2>
            <div className="mt-1 mb-4 space-y-0.5">
                {files.map(file => <UsageLine key={file} file={file} />)}
                {note && <p className="text-xs text-ink-muted">{note}</p>}
            </div>
            <div className="flex flex-wrap items-start gap-6">{children}</div>
        </section>
    );
}

/** One state, unframed (a component that brings its own surface) */
export function State({ label, children }: { label: string; children: ReactNode }) {
    return (
        <figure className="m-0">
            <figcaption className="mb-1.5 font-mono text-xs text-ink-muted">{label}</figcaption>
            {children}
        </figure>
    );
}

/** One state on a right-hand panel: its real width (PANEL_WIDTH.right) and glass */
export function PanelState({ label, padded = false, children }: { label: string; padded?: boolean; children: ReactNode }) {
    return (
        <State label={label}>
            <div style={{ width: PANEL_WIDTH.right }} className={`overflow-hidden ${padded ? 'p-4' : ''} ${PANEL_FRAME} ${DETAIL_PANEL_FILL}`}>{children}</div>
        </State>
    );
}

/** A panel state that opens a dialog over itself (Modal `contained`): tall enough for it, and its host */
export function DialogPanelState({ label, width = PANEL_WIDTH.right, height = 600, children }: { label: string; width?: number; height?: number; children: ReactNode }) {
    const [host, setHost] = useState<HTMLElement | null>(null);
    return (
        <State label={label}>
            <div ref={setHost} style={{ width, height }} className={`relative p-4 ${PANEL_FRAME} ${DETAIL_PANEL_FILL}`}>
                <ModalHost.Provider value={host}>{children}</ModalHost.Provider>
            </div>
        </State>
    );
}

/**
 * A state of a component that reads Redux: its own store (the app's reducers,
 * filled by `setup` with mock data), whose map style follows the gallery's switch
 */
export function StoreState({ setup, children }: { setup?: (dispatch: GalleryDispatch) => void; children: ReactNode }) {
    const [store] = useState(() => makeGalleryStore(setup));
    const dark = useGalleryDark();
    useEffect(() => {
        const style = MAP_STYLES.find(s => s.label === (dark ? 'dark' : 'light'))!.id;
        store.dispatch(MapActions.actions.setMapStyle(style));
    }, [dark, store]);
    return <Provider store={store}>{children}</Provider>;
}

/**
 * Room for a component that positions itself on the screen (position: fixed,
 * such as the right panel): a transform makes this box its containing block,
 * so it lands here, as on the map, and not on the page
 */
export function ScreenState({ label, width, height, children }: { label: string; width: number; height: number; children: ReactNode }) {
    return (
        <State label={label}>
            <div style={{ width, height }} className="relative overflow-hidden rounded-xl border border-line bg-surface [transform:translateZ(0)]">{children}</div>
        </State>
    );
}

/** A start time `seconds` ago, fixed on mount: an elapsed-time counter starts there (1:23 counts up from 1:23) */
export function Elapsed({ seconds, children }: { seconds: number; children: (startedAt: number) => ReactNode }) {
    const [startedAt] = useState(() => Date.now() - seconds * 1000);
    return <>{children(startedAt)}</>;
}

/**
 * A state reached by one click (a section that starts collapsed): clicks the
 * first element matching `selector` inside, once, after mounting, as a user would.
 * `delay` (ms): after a panel that loads its values on opening has settled
 */
export function ClickedOnce({ selector, delay = 0, children }: { selector: string; delay?: number; children: ReactNode }) {
    const ref = useRef<HTMLDivElement>(null);
    // Once only: StrictMode runs effects twice in development, and a second click would undo the first
    const clicked = useRef(false);
    useEffect(() => {
        if (clicked.current) return;
        const click = () => {
            clicked.current = true;
            ref.current?.querySelector<HTMLElement>(selector)?.click();
        };
        if (delay === 0) {
            click();
            return;
        }
        const timer = setTimeout(click, delay);
        return () => clearTimeout(timer);
    }, [selector, delay]);
    return <div ref={ref}>{children}</div>;
}

/** A list tab on the left panel as on the map (its width and glass), with its own store filled by `setup` */
export function LeftPanelState({ label, setup, children }: { label: string; setup: (d: GalleryDispatch) => void; children: ReactNode }) {
    return (
        <State label={label}>
            <StoreState setup={setup}>
                <UnsavedChangesProvider>
                    <div style={{ width: PANEL_WIDTH.left }} className={`flex max-h-[520px] flex-col p-2 ${PANEL_FRAME} ${PANEL_FILL}`}>{children}</div>
                </UnsavedChangesProvider>
            </StoreState>
        </State>
    );
}
