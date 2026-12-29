import type { GalleryGroupMeta } from '../galleryContext';

/** The stops tab's panel */
const meta: GalleryGroupMeta = {
    id: 'stops',
    title: 'stops',
    entries: [
        {
            name: 'StopContentDetail',
            files: ['src/components/organisms/StopContentDetail.tsx', 'src/components/molecules/StopOptional.tsx', 'src/services/optionalFields.ts', 'src/hooks/useLoadStops.ts'],
        },
    ],
};
export default meta;
