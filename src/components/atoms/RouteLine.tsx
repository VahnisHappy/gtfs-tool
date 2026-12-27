/**
 * A route's colour (as it is drawn on the map) beside its name, as a small upright bar of
 * one size everywhere: a routes-list row, the trips list's route headings and the trip
 * panel's route picker
 */
export default function RouteLine({ color }: { color: string }) {
    const fill = color ? (color.startsWith('#') ? color : `#${color}`) : '#00a8e8';
    return (
        <span
            aria-hidden="true"
            style={{ backgroundColor: fill }}
            className="inline-block h-4 w-1 shrink-0 rounded-full"
        />
    );
}
