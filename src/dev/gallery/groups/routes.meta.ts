import type { GalleryGroupMeta } from '../galleryContext';

/** The routes tab's list and panel, and how route corners are drawn on the map */
const meta: GalleryGroupMeta = {
    id: 'routes',
    title: 'routes',
    entries: [
        {
            name: 'RouteContent',
            files: ['src/components/templates/RouteContent.tsx', 'src/components/molecules/ListRow.tsx', 'src/components/atoms/RouteLine.tsx', 'src/theme/colors.ts'],
        },
        {
            name: 'route change and its trips',
            files: ['src/components/organisms/RouteTripsUpdate.tsx', 'src/services/routeStopChange.ts', 'src/components/organisms/RouteContentDetail.tsx', 'src/components/molecules/ConfirmDialog.tsx'],
        },
        {
            name: 'RouteContentDetail',
            files: ['src/components/organisms/RouteContentDetail.tsx', 'src/components/molecules/RouteOptional.tsx', 'src/services/optionalFields.ts', 'src/services/routeMapper.ts'],
        },
        { name: 'route corners', files: ['src/services/roundCorners.ts', 'src/services/routeLines.ts', 'src/components/organisms/PathDisplay.tsx'] },
    ],
};
export default meta;
