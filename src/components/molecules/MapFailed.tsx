const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-accent-edge';

/** A small notice in place of a map (or the editor) that failed, with a reload button */
export default function MapFailed({ what = 'the map' }: { what?: string }) {
    return (
        <div className="grid size-full place-items-center bg-panel-solid p-6">
            <div role="alert" className="flex items-center gap-3 rounded-lg border border-glass-rule bg-panel-tint px-4 py-3 text-sm text-ink">
                <p>{what} failed to load</p>
                <button
                    type="button"
                    onClick={() => window.location.reload()}
                    className={`h-8 rounded-md bg-primary px-3 text-sm font-medium text-white transition-colors hover:bg-primary-hover ${focusRing}`}
                >
                    reload
                </button>
            </div>
        </div>
    );
}
