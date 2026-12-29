import type { GalleryGroupMeta } from '../galleryContext';

/** The trips tab: its list (grouped by route) and the trip panel */
const meta: GalleryGroupMeta = {
    id: 'trips',
    title: 'trips',
    entries: [
        {
            name: 'TripContent',
            files: ['src/components/templates/TripContent.tsx', 'src/components/molecules/TripCard.tsx', 'src/components/atoms/Range.tsx', 'src/components/molecules/ListRow.tsx', 'src/components/atoms/RouteLine.tsx', 'src/services/tripStopTimes.ts', 'src/services/dates.ts'],
        },
        {
            name: 'TripContentDetail',
            files: ['src/components/organisms/TripContentDetail.tsx', 'src/components/molecules/TripStopSequence.tsx', 'src/components/molecules/StopTimeItem.tsx', 'src/components/atoms/Range.tsx', 'src/components/atoms/SelectInput.tsx', 'src/components/molecules/AutoCalculateSection.tsx', 'src/services/routeStopChange.ts'],
        },
    ],
};
export default meta;
