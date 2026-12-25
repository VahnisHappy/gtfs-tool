import type { GalleryGroupMeta } from '../galleryContext';

/** The theme itself: colour tokens, the palette, text styles. Read from index.css and colors.ts, not copied */
const meta: GalleryGroupMeta = {
    id: 'foundations',
    title: 'theme colours and text styles',
    entries: [
        { name: 'theme tokens', files: ['src/index.css', 'src/theme/colors.ts'] },
        { name: 'palette', files: ['src/theme/colors.ts'] },
        { name: 'text styles', files: ['src/index.css', 'src/theme/styles.ts'] },
    ],
};
export default meta;
