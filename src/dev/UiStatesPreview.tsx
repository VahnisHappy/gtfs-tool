/**
 * Development only: a gallery of the app's UI, at #/dev/ui-states. main.tsx
 * mounts it before the router and auth, only when import.meta.env.DEV, so it
 * needs no login and is not in the production build. It makes no API calls
 * (blockApiCalls).
 *
 * Every sample renders the REAL component: edit the component and the app and
 * this page both change. Components that read Redux get a store of their own
 * (gallery/galleryStore.ts) with the app's reducers and mock data.
 *
 * Groups live in gallery/groups: `<id>.meta.ts` (the menu: names and files,
 * loaded with the page) and `<id>.tsx` (the samples, loaded when the group is
 * opened). Links: #/dev/ui-states?g=<group>, ?c=<component>, &theme=dark.
 */
import { useEffect, useMemo, useState } from 'react';
import useDarkClass from '../hooks/useDarkClass';
import { FOCUS_RING, fieldClass, navItemClass } from '../theme/styles';
import { GalleryDark, type GalleryGroupMeta, type GalleryGroupSamples } from './gallery/galleryContext';
import { blockApiCalls } from './gallery/galleryStore';
import { Entry } from './gallery/Frame';

blockApiCalls();

const BASE = '#/dev/ui-states';

/** The menu's groups, in order; one without files yet shows as coming later (a group with files that isn't listed here comes last) */
const GROUPS: { id: string; title: string }[] = [
    { id: 'foundations', title: 'theme colours and text styles' },
    { id: 'map', title: 'map' },
    { id: 'planner', title: 'planner' },
    // The editor, in the app's order: the projects page, then its tabs
    { id: 'projects', title: 'projects' },
    { id: 'stops', title: 'stops' },
    { id: 'routes', title: 'routes' },
    { id: 'calendars', title: 'calendars' },
    { id: 'trips', title: 'trips' },
    { id: 'atoms', title: 'atoms' },
    { id: 'molecules', title: 'molecules' },
    { id: 'panels', title: 'panels' },
    { id: 'dialogs', title: 'dialogs' },
];

const groupId = (path: string) => path.split('/').pop()!.replace(/\.meta\.ts$|\.tsx$/, '');
const METAS: Record<string, GalleryGroupMeta> = Object.fromEntries(
    Object.entries(import.meta.glob<GalleryGroupMeta>('./gallery/groups/*.meta.ts', { eager: true, import: 'default' }))
        .map(([path, meta]) => [groupId(path), meta]),
);
const SAMPLES: Record<string, () => Promise<GalleryGroupSamples>> = Object.fromEntries(
    Object.entries(import.meta.glob<GalleryGroupSamples>('./gallery/groups/*.tsx', { import: 'default' }))
        .map(([path, load]) => [groupId(path), load]),
);

type Route = { group: string | null; component: string | null; dark: boolean };

function readRoute(): Route {
    const query = new URLSearchParams(location.hash.split('?')[1] ?? '');
    return { group: query.get('g'), component: query.get('c'), dark: query.get('theme') === 'dark' };
}

function href(route: Partial<Route>, dark: boolean): string {
    const query = new URLSearchParams();
    if (route.component) query.set('c', route.component);
    else if (route.group) query.set('g', route.group);
    if (dark) query.set('theme', 'dark');
    const text = query.toString();
    return text ? `${BASE}?${text}` : BASE;
}

/** A group's samples, loaded the first time it is opened */
function useSamples(id: string | null): GalleryGroupSamples | null {
    const [loaded, setLoaded] = useState<Record<string, GalleryGroupSamples>>({});
    useEffect(() => {
        if (!id || loaded[id] || !SAMPLES[id]) return;
        let live = true;
        SAMPLES[id]().then(samples => { if (live) setLoaded(l => ({ ...l, [id]: samples })); });
        return () => { live = false; };
    }, [id, loaded]);
    return id ? loaded[id] ?? null : null;
}

export default function UiStatesPreview() {
    const [route, setRoute] = useState(readRoute);
    useEffect(() => {
        const onHash = () => setRoute(readRoute());
        window.addEventListener('hashchange', onHash);
        return () => window.removeEventListener('hashchange', onHash);
    }, []);
    useDarkClass(route.dark);
    const [search, setSearch] = useState('');

    // The component asked for, its group; else the group asked for, else the first one there is
    const componentGroup = route.component
        ? Object.values(METAS).find(g => g.entries.some(e => e.name === route.component))?.id ?? null
        : null;
    const openGroup = componentGroup ?? (route.group && METAS[route.group] ? route.group : GROUPS.find(g => METAS[g.id])?.id ?? null);
    const samples = useSamples(openGroup);
    const meta = openGroup ? METAS[openGroup] : null;
    const shown = meta?.entries.filter(e => !route.component || e.name === route.component) ?? [];

    const query = search.trim().toLowerCase();
    const menu = useMemo(() => [
        ...GROUPS,
        ...Object.values(METAS).filter(m => !GROUPS.some(g => g.id === m.id)).map(m => ({ id: m.id, title: m.title })),
    ].map(g => ({
        ...g,
        entries: (METAS[g.id]?.entries ?? []).filter(e => !query || e.name.toLowerCase().includes(query)),
        available: !!METAS[g.id],
    })), [query]);

    return (
        <GalleryDark.Provider value={route.dark}>
            {/* A map-like backdrop behind the glass (the light and dark map styles' land colour) */}
            <div className="flex min-h-screen bg-[#eceae6] text-ink dark:bg-[#2b2b2b]">
                <nav aria-label="gallery" className="sticky top-0 flex h-screen w-64 shrink-0 flex-col gap-3 overflow-y-auto border-r border-line bg-panel-solid p-4">
                    <h1 className="text-base font-bold text-ink">UI gallery (dev)</h1>
                    <div role="group" aria-label="theme" className="flex overflow-hidden rounded-md border border-line">
                        {(['light', 'dark'] as const).map(theme => (
                            <a
                                key={theme}
                                href={href({ group: route.component ? null : openGroup, component: route.component }, theme === 'dark')}
                                aria-current={route.dark === (theme === 'dark') ? 'true' : undefined}
                                className={`flex-1 py-1 text-center text-sm ${navItemClass(route.dark === (theme === 'dark'))}`}
                            >
                                {theme}
                            </a>
                        ))}
                    </div>
                    <input
                        type="search"
                        value={search}
                        onChange={e => setSearch(e.target.value)}
                        placeholder="search by name"
                        aria-label="search components by name"
                        className={fieldClass()}
                    />
                    {menu.map(group => (
                        <div key={group.id}>
                            {group.available ? (
                                <a
                                    href={href({ group: group.id }, route.dark)}
                                    aria-current={openGroup === group.id && !route.component ? 'page' : undefined}
                                    className={`block rounded-md px-2 py-1 text-sm font-semibold ${navItemClass(openGroup === group.id && !route.component)}`}
                                >
                                    {group.title}
                                </a>
                            ) : (
                                <p className="px-2 py-1 text-sm font-semibold text-ink-muted">{group.title} <span className="font-normal">(next round)</span></p>
                            )}
                            <ul className="mt-0.5">
                                {group.entries.map(entry => (
                                    <li key={entry.name}>
                                        <a
                                            href={href({ component: entry.name }, route.dark)}
                                            aria-current={route.component === entry.name ? 'page' : undefined}
                                            className={`block truncate rounded-md py-0.5 pr-2 pl-4 text-xs ${navItemClass(route.component === entry.name)}`}
                                        >
                                            {entry.name}
                                        </a>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    ))}
                </nav>

                <main className="min-w-0 flex-1 p-8">
                    {meta && (
                        <header className="mb-8">
                            <p className="text-xs text-ink-muted">
                                {route.component
                                    ? <a href={href({ group: meta.id }, route.dark)} className={`underline ${FOCUS_RING}`}>{meta.title}</a>
                                    : meta.title}
                            </p>
                            <p className="mt-1 text-xs text-ink-muted">hover and keyboard focus are live: point at a control, or Tab to it</p>
                        </header>
                    )}
                    {!meta && <p className="text-sm text-ink-muted">no such component or group</p>}
                    {meta && !samples && <p className="text-sm text-ink-muted">loading…</p>}
                    {meta && samples && shown.map(entry => (
                        <Entry key={entry.name} name={entry.name} files={entry.files}>
                            {samples[entry.name]?.() ?? <p className="text-sm text-danger-ink">no samples for “{entry.name}”</p>}
                        </Entry>
                    ))}
                </main>
            </div>
        </GalleryDark.Provider>
    );
}
