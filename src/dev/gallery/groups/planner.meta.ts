import type { GalleryGroupMeta } from '../galleryContext';

const P = 'src/components/organisms/planner';

const meta: GalleryGroupMeta = {
    id: 'planner',
    title: 'planner',
    entries: [
        { name: 'PlannerSavedNotice', files: [`${P}/PlannerSavedNotice.tsx`] },
        { name: 'loader drawings', files: ['src/services/planner/loaderDrawings.ts', `${P}/ScanProgress.tsx`] },
        { name: 'ScanProgress', files: [`${P}/ScanProgress.tsx`, 'src/hooks/useElapsed.ts'] },
        { name: 'PlanProgressRow', files: [`${P}/PlanProgressRow.tsx`, 'src/services/planProgress.ts'] },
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
        { name: 'plan ready', files: [`${P}/PolygonResultsPanel.tsx`, 'src/hooks/usePlanReady.ts', `${P}/StationPlanDisplay.tsx`, 'src/services/planner/planMethod.ts'] },
        { name: 'plan ready, view results', files: [`${P}/PolygonResultsPanel.tsx`, 'src/hooks/usePlanReady.ts'] },
        { name: 'RouteLegend', files: [`${P}/RouteLegend.tsx`] },
    ],
};
export default meta;
