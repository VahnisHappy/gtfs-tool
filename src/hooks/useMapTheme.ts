import { useSelector } from 'react-redux';
import type { RootState } from '../store';
import { MAP_STYLES } from '../data';
import { MAP_THEME } from '../theme/colors';

const DARK_STYLE = MAP_STYLES.find(({ label }) => label === 'dark')?.id;

/** Whether the dark map style (and so the dark theme) is on */
export function useIsDarkMap(): boolean {
    return useSelector((state: RootState) => state.mapState.mapStyle === DARK_STYLE);
}

/** The map colours of the current theme (theme/colors.ts) */
export function useMapTheme() {
    return MAP_THEME[useIsDarkMap() ? 'dark' : 'light'];
}
