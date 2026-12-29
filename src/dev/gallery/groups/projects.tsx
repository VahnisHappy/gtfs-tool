/* eslint-disable react-refresh/only-export-components -- the default export is the group's
   lazy-loaded map of samples, not a component; the gallery needs no fast refresh */
import { useEffect, useRef, type ReactNode } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import DashboardLayout from '../../../layouts/DashboardLayout';
import AuthContext from '../../../context/AuthContext';
import { ProjectsView } from '../../../components/pages/Dashboard';
import ProjectTile, { type TilePreview } from '../../../components/organisms/ProjectTile';
import ProjectModal from '../../../components/organisms/ProjectModal';
import { AgencyActions } from '../../../store/actions';
import { ApiError, gtfsApi, type AgencyPreviewPayload, type PreviewPoint } from '../../../services/api';
import type { Agency } from '../../../types';
import { noop, type GalleryGroupSamples } from '../galleryContext';
import { ScreenState, State, StoreState } from '../Frame';

// ---- mock data: made-up lines around a city centre, in metres east and north of it ---------

const CENTRE = { lat: 60.17, lng: 24.94 };
const toPoint = ([east, north]: [number, number]): PreviewPoint => [
    CENTRE.lng + east / (111_320 * Math.cos(CENTRE.lat * Math.PI / 180)),
    CENTRE.lat + north / 110_540,
];
const line = (...points: [number, number][]) => points.map(toPoint);

const CITY_LINES: AgencyPreviewPayload['routes'] = [
    { route_id: 'M1', color: '#FF6319', path: line([-6000, -800], [-3000, -300], [-500, 0], [2500, 1500], [5200, 2600], [7600, 2700]) },
    { route_id: 'M2', color: '#FF6319', path: line([-500, 0], [1500, -1800], [3800, -3200], [6000, -3600]) },
    { route_id: 'T4', color: '#00985F', path: line([-2600, 4200], [-1900, 2600], [-900, 1200], [-400, 100], [200, -1600], [400, -3000]) },
    { route_id: 'T7', color: '#00A651', path: line([-4400, 1800], [-2200, 1500], [-300, 600], [1700, 700], [3200, -200]) },
    { route_id: '550', color: '#007AC9', path: line([-5200, 3600], [-2400, 4600], [800, 5000], [3600, 3800], [5600, 1200]) },
    { route_id: '20', color: '#007AC9', path: line([-1200, -3800], [-1400, -1600], [-600, -200], [600, 1800], [500, 3600]) },
    { route_id: 'R', color: '#8C4799', path: line([-200, 300], [-1400, 3200], [-3600, 6200], [-5200, 8200]) },
    { route_id: 'Ferry', color: '#00B9E4', path: line([400, -900], [1800, -2400], [2200, -4800]) },
];
const preview = (id: string, routes: AgencyPreviewPayload['routes'], routeCount: number, stopCount: number, tripCount: number): AgencyPreviewPayload =>
    ({ agency_id: id, route_count: routeCount, stop_count: stopCount, trip_count: tripCount, routes });

const agency = (id: string, name: string, url: string, timezone = 'Europe/Helsinki', projectName?: string): Agency =>
    ({ id: { value: id }, name: { value: name }, url: { value: url }, timezone: { value: timezone }, ...(projectName && { projectName: { value: projectName } }) });

const PROJECTS: { agency: Agency; preview: TilePreview }[] = [
    { agency: agency('hsl', 'HSL', 'https://www.hsl.fi/en'), preview: preview('hsl', CITY_LINES, 8, 106, 1) },
    // No url
    { agency: agency('tram', 'Tram study', ''), preview: preview('tram', CITY_LINES.slice(2, 4), 2, 31, 24) },
    // A long url, cut; no timezone
    { agency: agency('night', 'Night buses, a long project name that does not fit', 'https://www.example.com/transit/night-bus-network-2027', ''), preview: preview('night', [CITY_LINES[4], CITY_LINES[5]], 12, 1, 0) },
    // Not a web address: plain text, no link; a project name, shown instead of the agency name (Feeder lines)
    { agency: agency('draft', 'Feeder lines', 'feeder lines site', 'Europe/Helsinki', 'Feeder plan 2027'), preview: preview('draft', [], 12, 40, 0) },
    { agency: agency('new', 'Empty draft', 'https://example.com/'), preview: preview('new', [], 0, 0, 0) },
];

const USER = { user: { id: 'u1', email: 'someone@example.com', name: 'Alex' }, loading: false, logout: noop };

// ---- frames ---------------------------------------------------------------------------------

/** The page as in the app (header, layout, page), `width` wide: the grid follows the page's width */
function Page({ label, width, height, projects, previews }: {
    label: string; width: number; height: number; projects: Agency[];
    previews?: (id: string) => TilePreview;
}) {
    const previewOf = previews ?? ((id: string) => PROJECTS.find(p => p.agency.id.value === id)?.preview ?? 'loading');
    return (
        <ScreenState label={label} width={width} height={height}>
            <StoreState setup={d => d(AgencyActions.setAgencies(projects))}>
                <AuthContext.Provider value={USER}>
                    <MemoryRouter>
                        <Routes>
                            <Route path="/" element={<DashboardLayout />}>
                                <Route index element={<ProjectsView agencies={projects} previewOf={previewOf} onNew={noop} onEdit={noop} onChanged={noop} />} />
                            </Route>
                        </Routes>
                    </MemoryRouter>
                </AuthContext.Provider>
            </StoreState>
        </ScreenState>
    );
}

const WIDTHS = [[1440, 'wide (1440 px)'], [1024, 'laptop or tablet across (1024 px)'], [390, 'phone (390 px)']] as const;
const pages = (count: number, heights: [number, number, number]) => <>
    {WIDTHS.map(([width, label], i) => (
        <Page key={width} label={label} width={width} height={heights[i]} projects={PROJECTS.slice(0, count).map(p => p.agency)} />
    ))}
</>;

/** One card, the size of a card on a wide page, in the page's colours; taller when its content needs it, as the page's rows grow */
function Tile({ label, children }: { label: string; children: ReactNode }) {
    return (
        <State label={label}>
            <div className="flex bg-surface p-4" style={{ width: 380, minHeight: 320 }}>
                <MemoryRouter><StoreState>{children}</StoreState></MemoryRouter>
            </div>
        </State>
    );
}

// What the server says about a refused file, and about one imported with notes (as the backend words them)
const REFUSED = [
    'trips.txt is missing from the file.',
    '393 trips in stop_times.txt are missing from trips.txt, such as WK_0815, WK_0830 and WK_0845.',
    '1 stop in stop_times.txt is missing from stops.txt: S_1042.',
];
const NOTES = [
    '12 stops without a name were skipped.',
    '2 stops without a name (a node or boarding area) use their id as the name.',
    'The file has 3 agencies (City Bus, Harbour Ferry, Commuter Rail). They were merged into this project.',
    "Not imported, as this app doesn't use it: frequencies.txt.",
];

// The import as the tile would see it: never finishing, refused (with or without problems), or done with notes
gtfsApi.importZip = (file: File) => {
    if (file.name === 'pending.zip') return new Promise(() => undefined);
    if (file.name === 'refused.zip') return Promise.reject(new ApiError(400, `The file was not imported. ${REFUSED.join(' ')}`, undefined, { problems: REFUSED }));
    if (file.name === 'notes.zip') return Promise.resolve({ message: 'ok', imported: { stops: 94, routes: 6, calendars: 2, calendarDates: 0, trips: 48, stopTimes: 1210, shapes: 6, notes: NOTES } });
    return Promise.reject(new ApiError(500, 'Internal server error'));
};

/** Chooses a file in the tile's import, as the file picker would */
function Imported({ file, children }: { file: string; children: ReactNode }) {
    const ref = useRef<HTMLDivElement>(null);
    const done = useRef(false);
    useEffect(() => {
        if (done.current) return;
        done.current = true;
        const input = ref.current!.querySelector<HTMLInputElement>('input[type="file"]')!;
        const files = new DataTransfer();
        files.items.add(new File(['zip'], file));
        input.files = files.files;
        input.dispatchEvent(new Event('change', { bubbles: true }));
    }, [file]);
    return <div ref={ref} className="flex flex-1">{children}</div>;
}

/** Types into the open dialog's fields once, by label, as the user would (each changed and left) */
function Typed({ values, children }: { values: Record<string, string>; children: ReactNode }) {
    const done = useRef(false);
    useEffect(() => {
        if (done.current) return;
        done.current = true;
        const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
        for (const [label, value] of Object.entries(values)) {
            const forId = [...document.querySelectorAll('label')].find(l => l.textContent?.trim() === label)?.htmlFor;
            const input = forId ? document.getElementById(forId) as HTMLInputElement | null : null;
            if (!input) continue;
            setValue.call(input, value);
            input.dispatchEvent(new Event('input', { bubbles: true }));
            input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
        }
    }, [values]);
    return <>{children}</>;
}

/** Opens the "…" menu once, as a click would */
function MenuOpen({ children }: { children: ReactNode }) {
    const ref = useRef<HTMLDivElement>(null);
    const done = useRef(false);
    useEffect(() => {
        if (done.current) return;
        done.current = true;
        ref.current!.querySelector<HTMLButtonElement>('[aria-haspopup="menu"]')!.click();
    }, []);
    return <div ref={ref} className="flex flex-1">{children}</div>;
}

const tile = (p: (typeof PROJECTS)[number], extra: { preview?: TilePreview } = {}) => (
    <ProjectTile agency={p.agency} preview={extra.preview ?? p.preview} onEdit={noop} onChanged={noop} />
);

// ---- samples ----------------------------------------------------------------------------------

const samples: GalleryGroupSamples = {
    'projects, none': () => pages(0, [760, 760, 760]),
    'projects, 1': () => pages(1, [760, 760, 760]),
    'projects, 3': () => pages(3, [760, 1100, 1340]),
    'projects, 5': () => pages(5, [1100, 1420, 2100]),
    ProjectTile: () => <>
        <Tile label="routes, stops and trips; the url as a link, without https:// and www.">{tile(PROJECTS[0])}</Tile>
        <Tile label="no url: not set">{tile(PROJECTS[1])}</Tile>
        <Tile label="a long name and url, cut (full url in the tooltip); no timezone">{tile(PROJECTS[2])}</Tile>
        <Tile label="routes without lines; a url that is not a web address (no link)">{tile(PROJECTS[3])}</Tile>
        <Tile label="no routes yet">{tile(PROJECTS[4])}</Tile>
        <Tile label="preview loading: the map plain, the same size">{tile(PROJECTS[0], { preview: 'loading' })}</Tile>
        <Tile label="preview failed: no counts, still opens">{tile(PROJECTS[0], { preview: 'failed' })}</Tile>
        <Tile label="the … menu open">
            <MenuOpen>{tile(PROJECTS[1])}</MenuOpen>
        </Tile>
        <Tile label="importing">
            <Imported file="pending.zip">{tile(PROJECTS[1])}</Imported>
        </Tile>
        <Tile label="import failed on the server: the error stays on the card">
            <Imported file="bad.zip">{tile(PROJECTS[1])}</Imported>
        </Tile>
        <Tile label="a file refused: each problem on its own line; nothing changed">
            <Imported file="refused.zip">{tile(PROJECTS[1])}</Imported>
        </Tile>
        <Tile label="imported with notes: what was skipped and why, agencies merged; stays until dismissed">
            <Imported file="notes.zip">{tile(PROJECTS[1])}</Imported>
        </Tile>
        <Tile label="a project name: shown instead of the agency name">{tile(PROJECTS[3])}</Tile>
    </>,
    ProjectModal: () => <>
        <State label="new project (opens over the page; one at a time)">
            <StoreState><ProjectModal isOpen onClose={noop} /></StoreState>
        </State>
    </>,
    'ProjectModal, id from the agency name': () => <>
        <State label="the agency id follows the agency name until the user types their own">
            <StoreState setup={d => d(AgencyActions.setAgencies(PROJECTS.map(p => p.agency)))}>
                <Typed values={{ 'project name': 'Night network study', 'agency name': 'Chiang Mai Bus' }}><ProjectModal isOpen onClose={noop} /></Typed>
            </StoreState>
        </State>
    </>,
    'ProjectModal, id already used': () => <>
        <State label="an agency id the user already has: said under the field as they type">
            <StoreState setup={d => d(AgencyActions.setAgencies(PROJECTS.map(p => p.agency)))}>
                <Typed values={{ 'agency id': 'hsl', 'agency name': 'Helsinki night buses' }}><ProjectModal isOpen onClose={noop} /></Typed>
            </StoreState>
        </State>
    </>,
    'ProjectModal, edit with a project name': () => <>
        <State label="edit project: the project name first; the agency id can't be changed">
            <StoreState><ProjectModal isOpen onClose={noop} agency={PROJECTS[3].agency} /></StoreState>
        </State>
    </>,
};
export default samples;
