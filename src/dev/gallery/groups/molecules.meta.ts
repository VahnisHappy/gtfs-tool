import type { GalleryGroupMeta } from '../galleryContext';

/** Molecules: fill in times (kept from the earlier preview), a calendar's exception dates, the map search and a route's unrouted segments (a neutral note); the rest come next round */
const meta: GalleryGroupMeta = {
    id: 'molecules',
    title: 'molecules',
    entries: [
        { name: 'AutoCalculateSection', files: ['src/components/molecules/AutoCalculateSection.tsx'] },
        { name: 'ExceptionSection', files: ['src/components/molecules/ExceptionSection.tsx', 'src/components/atoms/SelectDate.tsx', 'src/services/saveRequirements.ts'] },
        { name: 'SearchLocation', files: ['src/components/molecules/SearchLocation.tsx', 'src/hooks/usePopoverDismiss.ts'] },
        { name: 'RouteShapeWarning', files: ['src/components/molecules/RouteShapeWarning.tsx', 'src/components/atoms/Range.tsx', 'src/theme/styles.ts'] },
    ],
};
export default meta;
