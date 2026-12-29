import type { GalleryGroupMeta } from '../galleryContext';

/** The projects page: route-map cards of one size, at phone, tablet and wide widths; and the project form */
const meta: GalleryGroupMeta = {
    id: 'projects',
    title: 'projects',
    entries: [
        { name: 'projects, none', files: ['src/components/pages/Dashboard.tsx', 'src/layouts/DashboardLayout.tsx', 'src/theme/styles.ts'] },
        { name: 'projects, 1', files: ['src/components/pages/Dashboard.tsx', 'src/components/organisms/ProjectTile.tsx', 'src/services/projectPreview.ts'] },
        { name: 'projects, 3', files: ['src/components/pages/Dashboard.tsx', 'src/components/organisms/ProjectTile.tsx', 'src/services/projectPreview.ts'] },
        { name: 'projects, 5', files: ['src/components/pages/Dashboard.tsx', 'src/components/organisms/ProjectTile.tsx', 'src/services/projectPreview.ts'] },
        { name: 'ProjectTile', files: ['src/components/organisms/ProjectTile.tsx', 'src/hooks/useMenuPopover.ts', 'src/services/projectPreview.ts', 'src/services/roundCorners.ts', 'src/components/atoms/Tooltip.tsx'] },
        { name: 'ProjectModal', files: ['src/components/organisms/ProjectModal.tsx', 'src/components/atoms/SelectInput.tsx'] },
        { name: 'ProjectModal, id from the agency name', files: ['src/components/organisms/ProjectModal.tsx', 'src/services/uniqueIds.ts'] },
        { name: 'ProjectModal, id already used', files: ['src/components/organisms/ProjectModal.tsx', 'src/services/uniqueIds.ts'] },
        { name: 'ProjectModal, edit with a project name', files: ['src/components/organisms/ProjectModal.tsx'] },
    ],
};
export default meta;
