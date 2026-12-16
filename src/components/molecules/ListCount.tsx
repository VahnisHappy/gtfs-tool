/** The heading of a list in the left panel, e.g. "12 stops" or "1 route"; an empty list has none (its message says so) */
export default function ListCount({ count, noun }: { count: number, noun: string }) {
    if (count === 0) return null;
    return (
        <div className="shrink-0 py-2">
            <h3 className="text-sm font-semibold text-ink">{count} {count === 1 ? noun : `${noun}s`}</h3>
        </div>
    );
}
