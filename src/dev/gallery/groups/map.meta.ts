import type { GalleryGroupMeta } from '../galleryContext';

const P = 'src/components/organisms/planner';

/** The planner's map: the POI selector, POI dots and station markers, on map-like backgrounds */
const meta: GalleryGroupMeta = {
    id: 'map',
    title: 'map',
    entries: [
        { name: 'POI category selector', files: [`${P}/PlannerAreaPoisStep.tsx`, 'src/services/planner/poiCategories.ts', 'src/data/index.ts'] },
        { name: 'POI colours', files: ['src/data/index.ts', 'src/services/planner/poiCategories.ts'] },
        { name: 'POI dots', files: [`${P}/AreaDisplay.tsx`, 'src/theme/mapMarkers.ts', 'src/services/planner/poiCategories.ts', 'src/data/index.ts'] },
        {
            name: 'station markers',
            files: [`${P}/StationPlanDisplay.tsx`, 'src/components/atoms/StopShapeIcon.tsx', 'src/components/atoms/StopMarker.tsx', 'src/services/stopIcons.ts', 'src/theme/mapMarkers.ts', 'src/theme/colors.ts', 'src/theme/styles.ts'],
        },
        { name: 'crowded map', files: [`${P}/AreaDisplay.tsx`, `${P}/StationPlanDisplay.tsx`, 'src/theme/mapMarkers.ts'] },
    ],
};
export default meta;
