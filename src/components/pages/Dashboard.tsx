import { useCallback, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { useSelector, useDispatch } from "react-redux";
import type { RootState } from "../../store";
import ButtonAction from "../atoms/ButtonAction";
import ProjectModal from "../organisms/ProjectModal";
import ProjectTile, { NoLines, type TilePreview } from "../organisms/ProjectTile";
import { AgencyActions } from "../../store/actions";
import { agencyApi, errorReason, type AgencyPreviewPayload } from "../../services/api";
import { projectDeleteFailure } from "../../services/projectDeleteFailure";
import { LAST_OPENED_KEY, latestFirst, projectLabel } from "../../services/projectPreview";
import Notice from "../molecules/Notice";
import { PROJECTS_PAGE } from "../../theme/styles";
import type { Agency } from "../../types";

/** The previews of every project, by agency_id, once loaded */
type Previews = 'loading' | 'failed' | Map<string, AgencyPreviewPayload>;

const toAgency = (a: Awaited<ReturnType<typeof agencyApi.getAll>>[number]): Agency => ({
    id: { value: a.agency_id },
    name: { value: a.agency_name },
    url: { value: a.agency_url },
    timezone: { value: a.agency_timezone },
    ...(a.agency_lang && { lang: { value: a.agency_lang } }),
    ...(a.agency_phone && { phone: { value: a.agency_phone } }),
    ...(a.agency_fare_url && { fareUrl: { value: a.agency_fare_url } }),
    ...(a.agency_email && { email: { value: a.agency_email } }),
    ...(a.project_name && { projectName: { value: a.project_name } }),
});

/**
 * The projects page: "projects" with "new project", then the projects as cards of one size,
 * the latest (opened last in this browser) first. No projects: one wide card that invites
 * the first one. The previews reload after a project is created, edited,
 * imported into or deleted.
 */
export default function Dashboard() {
    const dispatch = useDispatch();
    const [isCreateOpen, setIsCreateOpen] = useState(false);
    const [editAgency, setEditAgency] = useState<Agency | null>(null);
    const agencies = useSelector((state: RootState) => state.agencyState.data);
    const [listState, setListState] = useState<'loading' | 'loaded' | { error: string }>('loading');
    const [previews, setPreviews] = useState<Previews>('loading');
    // Read once: opening a project leaves the page
    const [lastOpened] = useState(() => localStorage.getItem(LAST_OPENED_KEY));

    const deleteFailure = useSyncExternalStore(projectDeleteFailure.subscribe, projectDeleteFailure.get);
    const undeleted = agencies.find(a => a.id.value === deleteFailure?.agencyId);
    useEffect(() => () => projectDeleteFailure.set(null), []);

    /** The previews (again): a failed reload keeps the ones shown */
    const loadPreviews = useCallback(() => agencyApi.getPreviews().then(
        list => setPreviews(new Map(list.map(p => [p.agency_id, p]))),
        error => {
            console.error('Failed to load project previews:', error);
            setPreviews(shown => (shown instanceof Map ? shown : 'failed'));
        },
    ), []);

    useEffect(() => {
        const loadAgencies = async () => {
            try {
                const data = await agencyApi.getAll();
                dispatch(AgencyActions.setAgencies(data.map(toAgency)));
                setListState('loaded');
            } catch (error) {
                console.error('Failed to load agencies:', error);
                setListState({ error: errorReason(error) });
            }
        };
        void loadAgencies();
    }, [dispatch]);
    useEffect(() => { void loadPreviews(); }, [loadPreviews]);

    const previewOf = (id: string): TilePreview =>
        previews instanceof Map ? previews.get(id) ?? 'loading' : previews;

    const ordered = latestFirst(agencies, lastOpened);
    // The list is still on its way: nothing yet (the first-project tile would flash)
    const waiting = (listState === 'loading' || typeof listState === 'object') && agencies.length === 0;

    return (
        <ProjectsView
            agencies={ordered}
            previewOf={previewOf}
            waiting={waiting}
            onNew={() => setIsCreateOpen(true)}
            onEdit={setEditAgency}
            onChanged={() => { void loadPreviews(); }}
            notices={<>
                <Notice className="mb-6">
                    {deleteFailure && `Couldn't delete ${undeleted ? `"${projectLabel(undeleted)}"` : 'the project'}: ${deleteFailure.reason}. The project is still here.`}
                </Notice>
                <Notice className="mb-6">
                    {typeof listState === 'object' && `Couldn't load your projects: ${listState.error}. Reload the page to try again.`}
                </Notice>
            </>}
        >
            <ProjectModal isOpen={isCreateOpen} onClose={() => setIsCreateOpen(false)} onSaved={() => { void loadPreviews(); }} />

            {editAgency && (
                <ProjectModal
                    isOpen={!!editAgency}
                    onClose={() => setEditAgency(null)}
                    onSaved={() => { void loadPreviews(); }}
                    agency={editAgency}
                />
            )}
        </ProjectsView>
    );
}

export type ProjectsViewProps = {
    /** The projects, the latest first */
    agencies: Agency[];
    previewOf: (agencyId: string) => TilePreview;
    /** The list is still loading (or failed with nothing to show): no tiles, no first-project tile */
    waiting?: boolean;
    onNew: () => void;
    onEdit: (agency: Agency) => void;
    onChanged: () => void;
    notices?: ReactNode;
    /** The dialogs */
    children?: ReactNode;
};

/** The page itself (also the gallery's): heading and "new project", then the cards or the first-project card */
export function ProjectsView({ agencies, previewOf, waiting = false, onNew, onEdit, onChanged, notices, children }: ProjectsViewProps) {
    return (
        <div className={PROJECTS_PAGE.container}>
            <div className={PROJECTS_PAGE.inner}>
                <div className="mb-6 flex items-center justify-between gap-4">
                    <h2 className="text-2xl font-semibold text-ink">projects</h2>
                    {/* No projects: the first-project tile has the one "new project" */}
                    {(waiting || agencies.length > 0) && <ButtonAction label="new project" onClick={onNew} />}
                </div>
                {notices}
                {waiting ? null : agencies.length > 0 ? (
                    <ul className={PROJECTS_PAGE.grid} aria-label="projects">
                        {agencies.map(agency => (
                            <li key={agency.id.value} className={`flex min-w-0 ${PROJECTS_PAGE.card}`}>
                                <ProjectTile
                                    agency={agency}
                                    preview={previewOf(agency.id.value)}
                                    onEdit={() => onEdit(agency)}
                                    onChanged={onChanged}
                                />
                            </li>
                        ))}
                    </ul>
                ) : (
                    <section aria-labelledby="first-project" className="flex flex-col rounded-xl bg-panel-solid">
                        {/* Where a project's route map will be */}
                        <div className="relative h-40 shrink-0 rounded-t-xl bg-tile" aria-hidden="true"><NoLines /></div>
                        <div className="flex flex-col items-start gap-3 px-4 pb-6 pt-4 @min-[40rem]:px-6">
                            <h3 id="first-project" className="text-xl font-semibold text-ink">make your first project</h3>
                            <p className="max-w-md text-base text-ink">Add stops and routes, plan stations, then export GTFS.</p>
                            <ButtonAction label="new project" onClick={onNew} />
                        </div>
                    </section>
                )}
                {children}
            </div>
        </div>
    );
}
