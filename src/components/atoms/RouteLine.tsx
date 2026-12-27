import { useIsDarkMap } from '../../hooks/useMapTheme';
import { PANEL_BACKDROP, contrastRatio } from '../../theme/colors';

/**
 * A short line in a route's colour (as it is drawn on the map), beside its name: the trips
 * list's route headings and the trip panel's route picker. A colour too close to the panel
 * (under 3:1, a pale yellow in light, a dark blue in dark) gets a thin outline.
 */
export default function RouteLine({ color, onLight = false }: { color: string, /** On a surface that is light in both themes (ink-popup) */ onLight?: boolean }) {
    const dark = useIsDarkMap() && !onLight;
    const fill = color ? (color.startsWith('#') ? color : `#${color}`) : '#00a8e8';
    const faint = contrastRatio(fill, PANEL_BACKDROP[dark ? 'dark' : 'light']) < 3;
    return (
        <span
            aria-hidden="true"
            data-outlined={faint || undefined}
            style={{ backgroundColor: fill }}
            className={faint ? 'inline-block h-1 w-4 shrink-0 rounded-full outline outline-1 outline-input-border' : 'inline-block h-1 w-4 shrink-0 rounded-full'}
        />
    );
}
