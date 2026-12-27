import type { GalleryGroupMeta } from '../galleryContext';

/** Molecules: fill in times (kept from the earlier preview) and the map search; the rest come next round */
const meta: GalleryGroupMeta = {
    id: 'molecules',
    title: 'molecules',
    entries: [
        { name: 'AutoCalculateSection', files: ['src/components/molecules/AutoCalculateSection.tsx'] },
        { name: 'SearchLocation', files: ['src/components/molecules/SearchLocation.tsx', 'src/hooks/usePopoverDismiss.ts'] },
    ],
};
export default meta;
