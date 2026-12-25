import type { GalleryGroupMeta } from '../galleryContext';

const P = 'src/components/organisms/planner';

const meta: GalleryGroupMeta = {
    id: 'planner',
    title: 'planner',
    entries: [
        { name: 'PlannerSavedNotice', files: [`${P}/PlannerSavedNotice.tsx`] },
        { name: 'ScanProgress', files: [`${P}/ScanProgress.tsx`] },
        { name: 'PlanProgressRow', files: [`${P}/PlanProgressRow.tsx`] },
        { name: 'PlannerAreaPoisStep', files: [`${P}/PlannerAreaPoisStep.tsx`] },
        { name: 'PlannerStep', files: [`${P}/PlannerStep.tsx`] },
        { name: 'PlannerStepper', files: [`${P}/PlannerStepper.tsx`] },
    ],
};
export default meta;
