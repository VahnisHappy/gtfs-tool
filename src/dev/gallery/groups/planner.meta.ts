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
        { name: 'PlannerAreaStep', files: [`${P}/PlannerAreaStep.tsx`] },
        { name: 'PointPicker', files: [`${P}/PointPicker.tsx`] },
        { name: 'PlannerRouteStep', files: [`${P}/PlannerRouteStep.tsx`] },
        { name: 'RouteReviewPanel', files: [`${P}/RouteReviewPanel.tsx`] },
        { name: 'PlannerSettingsStep', files: [`${P}/PlannerSettingsStep.tsx`, 'src/constants/plannerMethod.ts'] },
        { name: 'PlannerWhySection', files: [`${P}/PlannerWhySection.tsx`] },
        { name: 'PlanStationsButton', files: [`${P}/PlanStationsButton.tsx`] },
        { name: 'PlanStationsLink', files: [`${P}/PlanStationsLink.tsx`] },
        { name: 'RouteLegend', files: [`${P}/RouteLegend.tsx`] },
    ],
};
export default meta;
