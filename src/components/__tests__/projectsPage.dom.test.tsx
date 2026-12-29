// @vitest-environment jsdom
/**
 * The projects page: "projects" with "new project", the projects as route-map cards of one
 * size (the one opened last here first), their details (counts, url, timezone), "…" menus
 * (edit, import, delete) and url links that never open the project, the cards' states (no
 * lines, no routes, preview loading or failed), the empty page, and the project form's GTFS
 * field names. The previews reload after a project is
 * created, edited, imported into or deleted. What a save sends is as before.
 */

import '../../test/dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import store from '../../store';
import { AgencyActions } from '../../store/actions';
import Dashboard from '../pages/Dashboard';
import { agencyApi, ApiError, gtfsApi, type AgencyPreviewPayload, type CreateAgencyPayload } from '../../services/api';
import { LAST_OPENED_KEY } from '../../services/projectPreview';
import { AGENCY_NAME_HINT, AGENCY_TIMEZONE_HINT, PROJECT_NAME_HINT } from '../organisms/ProjectModal';
import ProjectBackButton from '../molecules/ProjectBackButton';
import { PROJECT_ID_TAKEN } from '../../services/uniqueIds';

const AGENCIES: CreateAgencyPayload[] = [
    { agency_id: 'hsl', agency_name: 'HSL', agency_url: 'https://hsl.fi', agency_timezone: 'Europe/Helsinki', agency_phone: '+358 9 4766 4000' },
    { agency_id: 'tram', agency_name: 'Tram study', agency_url: '', agency_timezone: '' },
    { agency_id: 'draft', agency_name: 'Feeder lines', agency_url: 'feeder lines site', agency_timezone: 'Europe/Helsinki' },
    { agency_id: 'new', agency_name: 'Empty draft', agency_url: 'https://example.com', agency_timezone: 'Europe/Helsinki' },
];
const PREVIEWS: AgencyPreviewPayload[] = [
    { agency_id: 'hsl', route_count: 8, stop_count: 106, trip_count: 3, routes: [{ route_id: 'M1', color: '#FF6319', path: [[24.9, 60.16], [24.95, 60.17]] }, { route_id: '20', color: null, path: [[24.93, 60.15], [24.94, 60.19]] }] },
    { agency_id: 'tram', route_count: 1, stop_count: 1, trip_count: 1, routes: [{ route_id: 'T4', color: '#00985F', path: [[24.92, 60.17], [24.93, 60.18]] }] },
    { agency_id: 'draft', route_count: 12, stop_count: 40, trip_count: 0, routes: [] },
    { agency_id: 'new', route_count: 0, stop_count: 0, trip_count: 0, routes: [] },
];

let getPreviews: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
    localStorage.clear();
    store.dispatch(AgencyActions.setAgencies([]));
    vi.spyOn(agencyApi, 'getAll').mockResolvedValue(AGENCIES);
    getPreviews = vi.spyOn(agencyApi, 'getPreviews').mockResolvedValue(PREVIEWS);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

function show() {
    const user = userEvent.setup();
    render(
        <Provider store={store}>
            <MemoryRouter>
                <Routes>
                    <Route path="/" element={<Dashboard />} />
                    <Route path="/app" element={<p>the editor</p>} />
                </Routes>
            </MemoryRouter>
        </Provider>,
    );
    return user;
}
/** A card's open button (its name, stretched over the card), by the project's name */
const tile = (name: string) => screen.queryAllByRole('button').find(b => b.hasAttribute('data-open-project') && b.textContent === name)!;
/** The card itself (its list item) */
const card = (name: string) => tile(name).closest('li')!;
const tiles = () => within(screen.getByRole('list', { name: 'projects' })).getAllByRole('listitem');
const menuButton = (name: string) => screen.getByRole('button', { name: `project actions, ${name}` });
/** What the open button's description says: the counts */
const counts = (name: string) => document.getElementById(tile(name).getAttribute('aria-describedby')!)!.textContent;
/** The card's url and timezone rows, as "label: value" */
const rows = (name: string) => [...card(name).querySelectorAll('dt')].map(dt => {
    const dd = dt.nextElementSibling!;
    // The value as shown (the url's tooltip left out)
    return `${dt.textContent}: ${(dd.querySelector('a, span.truncate') ?? dd).textContent}`;
});
/** The card's route map (its decorative svg), if drawn */
const map = (name: string) => card(name).querySelector<SVGSVGElement>('.bg-tile svg');
/** The previews are in (HSL's card says its counts) */
const loaded = () => waitFor(() => expect(counts('HSL')).toBe('8 routes, 106 stops, 3 trips'));

describe('the page', () => {
    it('"projects" with "new project"; each card: name, counts, then url and timezone', async () => {
        show();
        await loaded();
        expect(screen.getByRole('heading', { name: 'projects' })).toBeTruthy();
        expect(screen.getAllByRole('button', { name: 'new project' })).toHaveLength(1);
        expect(counts('Tram study')).toBe('1 route, 1 stop, 1 trip');
        expect(counts('Feeder lines')).toBe('12 routes, no lines drawn');
        expect(counts('Empty draft')).toBe('no routes yet');
        // Without "https://" and "www."; empty: "not set", muted
        expect(rows('HSL')).toEqual(['url: hsl.fi', 'timezone: Europe/Helsinki']);
        expect(rows('Tram study')).toEqual(['url: not set', 'timezone: not set']);
        expect(within(card('Tram study')).getAllByText('not set').every(el => el.className.includes('text-ink-muted'))).toBe(true);
        // The name and the "…" share a line
        expect(menuButton('HSL').closest('div.flex')!.contains(tile('HSL'))).toBe(true);
    });

    it('the url: a link in a new tab only when it is a web address; the full text in its tooltip; it never opens the project', async () => {
        const user = show();
        await loaded();
        const link = within(card('HSL')).getByRole('link', { name: 'hsl.fi' });
        expect(link.getAttribute('href')).toBe('https://hsl.fi/');
        expect(link.getAttribute('target')).toBe('_blank');
        expect(link.getAttribute('rel')).toBe('noopener noreferrer');
        expect(document.getElementById(link.getAttribute('aria-describedby')!)!.textContent).toBe('https://hsl.fi');
        expect(link.className).toContain('truncate');
        // Not a web address: plain text
        expect(within(card('Feeder lines')).queryByRole('link')).toBeNull();
        expect(rows('Feeder lines')[0]).toBe('url: feeder lines site');
        // jsdom can't open the tab; the project must stay closed
        document.addEventListener('click', e => e.preventDefault(), { once: true });
        await user.click(link);
        expect(screen.queryByText('the editor')).toBeNull();
    });

    it('the project opened last here is first; every card has the same size and look', async () => {
        localStorage.setItem(LAST_OPENED_KEY, 'draft');
        show();
        await loaded();
        expect(tiles().map(li => li.querySelector('[data-open-project]')!.textContent))
            .toEqual(['Feeder lines', 'HSL', 'Tram study', 'Empty draft']);
        expect(new Set(tiles().map(li => li.className)).size).toBe(1);
        expect(tiles()[0].className).not.toMatch(/span/);
        // The map: the same height on every card (8rem); an import's messages make the card taller below it
        expect(tiles().every(li => li.querySelector('.bg-tile.h-32'))).toBe(true);
    });

    it('the route maps: each route in its colour on a white casing, the same widths on every card; hidden from screen readers', async () => {
        show();
        await loaded();
        const [hsl, tram] = [map('HSL')!, map('Tram study')!];
        expect(hsl.closest('[aria-hidden="true"]')).not.toBeNull();
        const strokes = (svg: SVGElement) => [...svg.querySelectorAll('path')].map(p => `${p.getAttribute('stroke')} ${p.getAttribute('stroke-width')}`);
        expect(strokes(hsl)).toEqual(['white 6', 'white 6', '#FF6319 3', 'currentColor 3']);
        expect(strokes(tram)).toEqual(['white 6', '#00985F 3']);
    });

    it('routes without lines: a pale dashed line; no routes: no map', async () => {
        show();
        await loaded();
        expect(map('Feeder lines')!.querySelector('path')!.getAttribute('stroke-dasharray')).toBe('6 6');
        expect(map('Empty draft')).toBeNull();
    });

    it('preview loading: the map plain, the counts line kept empty', async () => {
        getPreviews.mockReturnValue(new Promise(() => undefined));
        show();
        await waitFor(() => expect(tile('HSL')).toBeTruthy());
        expect(counts('HSL')).toBe('');
        expect(map('HSL')).toBeNull();
        expect(card('HSL').querySelector('.min-h-5')).not.toBeNull();
    });

    it('preview failed: no counts, and the card still opens', async () => {
        getPreviews.mockRejectedValue(new ApiError(500, 'database is down'));
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const user = show();
        await waitFor(() => expect(tile('HSL')).toBeTruthy());
        await waitFor(() => expect(getPreviews).toHaveBeenCalled());
        expect(counts('HSL')).toBe('');
        await user.click(tile('HSL'));
        expect(screen.getByText('the editor')).toBeTruthy();
        expect(store.getState().agencyState.activeAgencyId).toBe('hsl');
    });

    it('no projects: one card that invites the first, with "new project"', async () => {
        vi.mocked(agencyApi.getAll).mockResolvedValue([]);
        getPreviews.mockResolvedValue([]);
        const user = show();
        const first = await screen.findByRole('region', { name: 'make your first project' });
        expect(first.textContent).toContain('Add stops and routes, plan stations, then export GTFS.');
        expect(screen.getAllByRole('button', { name: 'new project' })).toHaveLength(1);
        await user.click(within(first).getByRole('button', { name: 'new project' }));
        expect(screen.getByRole('dialog', { name: 'new project' })).toBeTruthy();
    });
});

describe('opening a project', () => {
    it('the name is stretched over the whole card (the focus ring round the card); a click opens it', async () => {
        const user = show();
        await loaded();
        expect(tile('HSL').className).toContain('after:absolute after:inset-0');
        expect(tile('HSL').className).toContain('focus-visible:after:ring-2');
        await user.click(tile('Tram study'));
        expect(screen.getByText('the editor')).toBeTruthy();
        expect(store.getState().agencyState.activeAgencyId).toBe('tram');
    });

    it('by keyboard: Tab reaches the card, its "…", then its url link; Enter opens', async () => {
        const user = show();
        await loaded();
        await user.tab(); // new project
        await user.tab();
        expect(document.activeElement).toBe(tile('HSL'));
        await user.tab();
        expect(document.activeElement).toBe(menuButton('HSL'));
        await user.tab();
        expect(document.activeElement).toBe(within(card('HSL')).getByRole('link'));
        await user.tab();
        expect(document.activeElement).toBe(tile('Tram study'));
        await user.tab({ shift: true });
        await user.tab({ shift: true });
        await user.tab({ shift: true });
        await user.keyboard('{Enter}');
        expect(screen.getByText('the editor')).toBeTruthy();
    });
});

describe('the … menu', () => {
    it('opens edit, import and delete; it never opens the project', async () => {
        const user = show();
        await loaded();
        await user.click(menuButton('HSL'));
        const menu = screen.getByRole('menu', { name: 'project actions, HSL' });
        expect(within(menu).getAllByRole('menuitem').map(i => i.textContent)).toEqual(['edit', 'import', 'delete']);
        expect(document.activeElement).toBe(within(menu).getByRole('menuitem', { name: 'edit' }));
        expect(screen.queryByText('the editor')).toBeNull();
    });

    it('keyboard: ↓ opens it, arrows move round, Esc closes it with focus back on "…"', async () => {
        const user = show();
        await loaded();
        menuButton('HSL').focus();
        await user.keyboard('{ArrowDown}');
        await user.keyboard('{ArrowUp}');
        expect(document.activeElement?.textContent).toBe('delete');
        await user.keyboard('{ArrowDown}');
        expect(document.activeElement?.textContent).toBe('edit');
        await user.keyboard('{Escape}');
        expect(screen.queryByRole('menu')).toBeNull();
        expect(document.activeElement).toBe(menuButton('HSL'));
        expect(screen.queryByText('the editor')).toBeNull();
    });

    it('edit: "edit project" with the project, then the previews reload', async () => {
        const update = vi.spyOn(agencyApi, 'update').mockResolvedValue(AGENCIES[0]);
        const user = show();
        await loaded();
        await user.click(menuButton('HSL'));
        await user.click(screen.getByRole('menuitem', { name: 'edit' }));
        const dialog = screen.getByRole('dialog', { name: 'edit project' });
        expect((within(dialog).getByLabelText('agency name') as HTMLInputElement).value).toBe('HSL');
        getPreviews.mockClear();
        await user.click(within(dialog).getByRole('button', { name: 'save' }));
        await waitFor(() => expect(update).toHaveBeenCalled());
        // As before: the same fields, optional ones left out when empty
        expect(update).toHaveBeenCalledWith('hsl', {
            agency_id: 'hsl', agency_name: 'HSL', agency_url: 'https://hsl.fi', agency_timezone: 'Europe/Helsinki',
            agency_lang: undefined, agency_phone: '+358 9 4766 4000', agency_fare_url: undefined, agency_email: undefined,
            project_name: null,
        });
        await waitFor(() => expect(getPreviews).toHaveBeenCalledTimes(1));
    });

    it('import: the file goes to the project; progress and the result stay on the tile; the previews reload', async () => {
        let finish: (v: Awaited<ReturnType<typeof gtfsApi.importZip>>) => void = () => undefined;
        const importZip = vi.spyOn(gtfsApi, 'importZip').mockReturnValue(new Promise(r => { finish = r; }));
        const user = show();
        await loaded();
        await user.click(menuButton('Tram study'));
        const input = tiles()[1].querySelector<HTMLInputElement>('input[type="file"]')!;
        const click = vi.spyOn(input, 'click');
        await user.click(screen.getByRole('menuitem', { name: 'import' }));
        expect(click).toHaveBeenCalled();
        const file = new File(['zip'], 'gtfs.zip');
        await user.upload(input, file);
        expect(importZip).toHaveBeenCalledWith(file, 'tram');
        expect(within(tiles()[1]).getByRole('status').textContent).toBe('Importing the GTFS file…');
        getPreviews.mockClear();
        finish({ message: 'ok', imported: { stops: 12, routes: 3, calendars: 0, calendarDates: 0, trips: 0, stopTimes: 0, shapes: 0, notes: [] } } as never);
        await waitFor(() => expect(within(tiles()[1]).getByRole('status').textContent).toBe('Imported 12 stops, 3 routes.'));
        expect(getPreviews).toHaveBeenCalledTimes(1);
    });

    it('import failed: the error stays on the tile', async () => {
        vi.spyOn(gtfsApi, 'importZip').mockRejectedValue(new ApiError(400, 'stops.txt is missing'));
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const user = show();
        await loaded();
        await user.upload(tiles()[1].querySelector<HTMLInputElement>('input[type="file"]')!, new File(['zip'], 'bad.zip'));
        expect((await within(tiles()[1]).findByRole('alert')).textContent).toBe("Couldn't import the file: stops.txt is missing. Nothing was changed.");
    });

    it('a refused file: each problem on its own line, until dismissed', async () => {
        const problems = [
            'stops.txt is missing from the file.',
            '393 trips in stop_times.txt are missing from trips.txt, such as SaIGDLEL0830.',
        ];
        vi.spyOn(gtfsApi, 'importZip').mockRejectedValue(new ApiError(400, `The file was not imported. ${problems.join(' ')}`, undefined, { problems }));
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const user = show();
        await loaded();
        await user.upload(tiles()[1].querySelector<HTMLInputElement>('input[type="file"]')!, new File(['zip'], 'bad.zip'));
        const alert = await within(tiles()[1]).findByRole('alert');
        expect([...alert.querySelectorAll('p, span')].map(e => e.childNodes[0].textContent)).toEqual([
            "Couldn't import the file. Nothing was changed.", ...problems,
        ]);
        await user.click(within(tiles()[1]).getByRole('button', { name: 'dismiss' }));
        expect(within(tiles()[1]).queryByRole('alert')).toBeNull();
    });

    it('an import with notes: they stay with the result, until dismissed', async () => {
        const notes = ['12 stops without a name were skipped.', 'The file has 3 agencies (A, B, C). They were merged into this project.'];
        vi.spyOn(gtfsApi, 'importZip').mockResolvedValue({ message: 'ok', imported: { stops: 40, routes: 3, calendars: 1, calendarDates: 0, trips: 9, stopTimes: 90, shapes: 3, notes } });
        const user = show();
        await loaded();
        await user.upload(tiles()[1].querySelector<HTMLInputElement>('input[type="file"]')!, new File(['zip'], 'gtfs.zip'));
        const status = await within(tiles()[1]).findByRole('status');
        await waitFor(() => expect([...status.querySelectorAll('p')].map(p => p.textContent)).toEqual([
            'Imported 40 stops, 3 routes, 1 calendar, 9 trips, 90 stop times, 3 shapes.', ...notes,
        ]));
        await user.click(within(status).getByRole('button', { name: 'dismiss' }));
        expect(within(tiles()[1]).queryByRole('status')).toBeNull();
    });

    it('delete: asks first (cancel focused), then deletes and reloads the previews', async () => {
        const remove = vi.spyOn(agencyApi, 'delete').mockResolvedValue(undefined);
        const user = show();
        await loaded();
        await user.click(menuButton('Tram study'));
        await user.click(screen.getByRole('menuitem', { name: 'delete' }));
        const dialog = screen.getByRole('dialog', { name: 'delete project Tram study?' });
        expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: 'cancel' }));
        await user.click(within(dialog).getByRole('button', { name: 'cancel' }));
        expect(remove).not.toHaveBeenCalled();

        await user.click(menuButton('Tram study'));
        await user.click(screen.getByRole('menuitem', { name: 'delete' }));
        getPreviews.mockClear();
        await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'delete' }));
        await waitFor(() => expect(tile('Tram study')).toBeUndefined());
        expect(remove).toHaveBeenCalledWith('tram');
        expect(getPreviews).toHaveBeenCalledTimes(1);
    });
});

describe('the project form', () => {
    it('"new project": GTFS field names, help under agency name and timezone; saves the same fields as before', async () => {
        const create = vi.spyOn(agencyApi, 'create').mockResolvedValue(AGENCIES[1]);
        const user = show();
        await loaded();
        await user.click(screen.getByRole('button', { name: 'new project' }));
        const dialog = screen.getByRole('dialog', { name: 'new project' });
        const name = within(dialog).getByLabelText('agency name');
        expect(within(dialog).getByLabelText('agency id')).toBeTruthy();
        expect(within(dialog).getByLabelText('agency url')).toBeTruthy();
        expect(within(dialog).getByText('agency timezone')).toBeTruthy();
        expect(document.getElementById(name.getAttribute('aria-describedby')!)!.textContent).toBe(AGENCY_NAME_HINT);
        expect(AGENCY_NAME_HINT).toBe('The transit operator, such as HSL.');
        expect(within(dialog).getByText(AGENCY_TIMEZONE_HINT)).toBeTruthy();
        expect(AGENCY_TIMEZONE_HINT).toBe('Used for all times in this project.');
        await user.click(within(dialog).getByRole('button', { name: 'optional fields' }));
        for (const label of ['agency lang', 'agency phone', 'agency fare url', 'agency email']) expect(within(dialog).getByLabelText(label)).toBeTruthy();

        await user.type(within(dialog).getByLabelText('agency id'), 'tram2');
        await user.type(name, 'Tram 2');
        await user.type(within(dialog).getByLabelText('agency url'), 'https://example.com');
        await user.click(within(dialog).getByRole('button', { name: /select/ }));
        await user.type(within(dialog).getByPlaceholderText('search…'), 'Helsinki');
        await user.click(within(dialog).getAllByText(/Europe\/Helsinki/).find(el => el.tagName === 'LI')!);
        getPreviews.mockClear();
        await user.click(within(dialog).getByRole('button', { name: 'save' }));
        await waitFor(() => expect(create).toHaveBeenCalled());
        expect(create).toHaveBeenCalledWith({
            agency_id: 'tram2', agency_name: 'Tram 2', agency_url: 'https://example.com', agency_timezone: 'Europe/Helsinki',
            agency_lang: undefined, agency_phone: undefined, agency_fare_url: undefined, agency_email: undefined,
            project_name: null,
        });
        await waitFor(() => expect(getPreviews).toHaveBeenCalledTimes(1));
        expect(tile('Tram 2')).toBeTruthy();
    });

    it('project name: the first field, optional, only for this app; the card and the editor header show it', async () => {
        const create = vi.spyOn(agencyApi, 'create').mockResolvedValue(AGENCIES[1]);
        const user = show();
        await loaded();
        await user.click(screen.getByRole('button', { name: 'new project' }));
        const dialog = screen.getByRole('dialog', { name: 'new project' });
        const fields = [...dialog.querySelectorAll('input')];
        const projectName = within(dialog).getByLabelText('project name');
        expect(fields[0]).toBe(projectName);
        expect(projectName.getAttribute('aria-required')).not.toBe('true');
        expect(document.getElementById(projectName.getAttribute('aria-describedby')!)!.textContent).toBe(PROJECT_NAME_HINT);
        expect(PROJECT_NAME_HINT).toBe('Only used in this app. Not exported.');

        await user.type(projectName, 'Tram plan 2027');
        await user.type(within(dialog).getByLabelText('agency name'), 'Tram 2');
        await user.type(within(dialog).getByLabelText('agency url'), 'https://example.com');
        await user.click(within(dialog).getByRole('button', { name: /select/ }));
        await user.type(within(dialog).getByPlaceholderText('search…'), 'Helsinki');
        await user.click(within(dialog).getAllByText(/Europe\/Helsinki/).find(el => el.tagName === 'LI')!);
        await user.click(within(dialog).getByRole('button', { name: 'save' }));
        await waitFor(() => expect(create).toHaveBeenCalledWith(expect.objectContaining({
            agency_id: 'tram-2', agency_name: 'Tram 2', project_name: 'Tram plan 2027',
        })));
        // The card shows the project name; the editor header too
        await waitFor(() => expect(tile('Tram plan 2027')).toBeTruthy());
        store.dispatch(AgencyActions.setActiveAgency('tram-2'));
        render(<Provider store={store}><ProjectBackButton onBack={() => undefined} /></Provider>);
        expect(screen.getByRole('button', { name: 'Back to the dashboard (project Tram plan 2027)' })).toBeTruthy();
    });

    it('without a project name, the card shows the agency name', async () => {
        vi.mocked(agencyApi.getAll).mockResolvedValue([{ ...AGENCIES[0], project_name: null }, { ...AGENCIES[1], project_name: 'Tram plan' }]);
        show();
        await loaded();
        expect(tile('HSL')).toBeTruthy();
        expect(tile('Tram plan')).toBeTruthy();
        expect(tile('Tram study')).toBeUndefined();
    });

    it('a new project\'s agency id follows the agency name until the user types their own', async () => {
        const user = show();
        await loaded();
        await user.click(screen.getByRole('button', { name: 'new project' }));
        const dialog = screen.getByRole('dialog', { name: 'new project' });
        const id = within(dialog).getByLabelText('agency id') as HTMLInputElement;
        const name = within(dialog).getByLabelText('agency name');
        await user.type(name, 'Chiang Mai Bus');
        expect(id.value).toBe('chiang-mai-bus');
        // One the user has already: the next free one
        await user.clear(name);
        await user.type(name, 'HSL');
        expect(id.value).toBe('hsl-2');
        // Typed by the user: it stays
        await user.clear(id);
        await user.type(id, 'cm-bus');
        await user.type(name, ' night');
        expect(id.value).toBe('cm-bus');
    });

    it('an id the user already has says so under the field, without a browser alert', async () => {
        const alert = vi.spyOn(window, 'alert').mockImplementation(() => undefined);
        const create = vi.spyOn(agencyApi, 'create').mockRejectedValue(new ApiError(409, 'Agency with id "tram3" already exists'));
        const user = show();
        await loaded();
        await user.click(screen.getByRole('button', { name: 'new project' }));
        const dialog = screen.getByRole('dialog', { name: 'new project' });
        const id = within(dialog).getByLabelText('agency id');
        await user.type(id, 'tram');
        expect(document.getElementById(id.getAttribute('aria-describedby')!.split(' ').at(-1)!)!.textContent).toBe(PROJECT_ID_TAKEN);
        expect(PROJECT_ID_TAKEN).toBe('You already have a project with this id.');

        // Taken on the server since the list loaded (another tab): the same message
        await user.type(id, '3');
        await user.type(within(dialog).getByLabelText('agency name'), 'Tram 3');
        await user.type(within(dialog).getByLabelText('agency url'), 'https://example.com');
        await user.click(within(dialog).getByRole('button', { name: /select/ }));
        await user.type(within(dialog).getByPlaceholderText('search…'), 'Helsinki');
        await user.click(within(dialog).getAllByText(/Europe\/Helsinki/).find(el => el.tagName === 'LI')!);
        await user.click(within(dialog).getByRole('button', { name: 'save' }));
        await waitFor(() => expect(create).toHaveBeenCalled());
        await waitFor(() => expect(within(dialog).getByText(PROJECT_ID_TAKEN)).toBeTruthy());
        expect(alert).not.toHaveBeenCalled();
    });
});
