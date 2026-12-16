/**
 * The line and the stop's circle, in the route colour. The line runs through
 * the whole column (from the circle down for the first stop, up for the last);
 * a wider panel-contrast stroke under it keeps a light or dark route colour
 * visible on both panel themes. Termini: larger, filled; others: a ring. 'gap': the
 * line alone. Used by the strip maps of the route and trip panels.
 */
export default function StopNode({ color, position }: { color: string, position: 'first' | 'middle' | 'last' | 'only' | 'gap' }) {
    const top = position === 'middle' || position === 'last' || position === 'gap';
    const bottom = position === 'middle' || position === 'first' || position === 'gap';
    const terminus = position === 'first' || position === 'last' || position === 'only';
    return (
        <svg aria-hidden="true" className="h-full w-6 shrink-0 overflow-visible" preserveAspectRatio="none" viewBox="0 0 24 36">
            {top && <line x1="12" y1="0" x2="12" y2="18" strokeWidth="6" className="stroke-glass-rule" />}
            {bottom && <line x1="12" y1="18" x2="12" y2="36" strokeWidth="6" className="stroke-glass-rule" />}
            {top && <line x1="12" y1="0" x2="12" y2="18" strokeWidth="4" stroke={color} />}
            {bottom && <line x1="12" y1="18" x2="12" y2="36" strokeWidth="4" stroke={color} />}
            {position !== 'gap' && (terminus
                ? <circle cx="12" cy="18" r="7" fill={color} strokeWidth="1.5" className="stroke-ink-muted" />
                : <circle cx="12" cy="18" r="4.5" strokeWidth="2.5" stroke={color} className="fill-panel-solid" />)}
        </svg>
    );
}
