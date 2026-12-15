const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-accent-edge';

/** Where the notice sits: filling the map, in a panel's flow, where the right panel would be, or mid-screen */
export type SectionFailedPlacement = 'fill' | 'inline' | 'right' | 'page';

const PLACEMENT: Record<SectionFailedPlacement, string> = {
    fill: 'grid size-full place-items-center p-6',
    inline: 'p-2',
    right: 'fixed right-3 top-3 z-30',
    page: 'grid h-screen place-items-center p-6',
};

/** A small "… failed to load" notice with a reload button, in place of a part of the editor that failed */
export default function SectionFailed({ what, placement }: { what: string, placement: SectionFailedPlacement }) {
    return (
        <div className={PLACEMENT[placement]}>
            <div role="alert" className="flex items-center gap-3 rounded-lg border border-glass-rule bg-panel-solid px-3 py-2 text-sm text-ink shadow-lg">
                <p>{what} failed to load</p>
                <button
                    type="button"
                    onClick={() => window.location.reload()}
                    className={`h-7 shrink-0 rounded-md bg-primary px-2.5 text-xs font-medium text-white transition-colors hover:bg-primary-hover ${focusRing}`}
                >
                    reload
                </button>
            </div>
        </div>
    );
}
