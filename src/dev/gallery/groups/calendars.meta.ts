import type { GalleryGroupMeta } from '../galleryContext';

/** The calendars tab: its list and the calendar panel */
const meta: GalleryGroupMeta = {
    id: 'calendars',
    title: 'calendars',
    entries: [
        {
            name: 'CalendarContent',
            files: ['src/components/templates/CalendarContent.tsx', 'src/components/molecules/CalendarCard.tsx', 'src/services/dates.ts'],
        },
        {
            name: 'CalendarContentDetail',
            files: ['src/components/organisms/CalendarContentDetail.tsx', 'src/components/molecules/ExceptionSection.tsx', 'src/components/organisms/DeleteDialog.tsx', 'src/theme/styles.ts'],
        },
    ],
};
export default meta;
