import type { Point } from '../../../types';

interface Props {
    label: string;
    point: Point | null;
    isPicking: boolean;
    onPick: () => void;
}

export default function PointPicker({ label, point, isPicking, onPick }: Props) {
    return (
        <div className="flex items-center gap-2 mb-2">
            <div
                // The same pin as on the map once set; a dashed outline while not set
                className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${point ? 'border border-anchor-ink bg-anchor text-anchor-ink' : 'border-1 border-dashed border-ink-muted text-ink-muted'}`}
            >
                {label}
            </div>
            <div className="flex-1 min-w-0">
                {point ? (
                    <p className="text-sm text-ink truncate">
                        {point.lat.toFixed(6)}, {point.lng.toFixed(6)}
                    </p>
                ) : (
                    <p className="text-sm text-ink-muted">not set</p>
                )}
            </div>
            <button
                onClick={onPick}
                className={`px-3 py-1 text-xs rounded font-medium transition-colors ${isPicking
                    ? 'bg-primary text-white'
                    : 'bg-panel-hover text-ink-muted hover:bg-panel-hover'
                    }`}
            >
                {isPicking ? 'Click map...' : point ? 'Change' : 'Set'}
            </button>
        </div>
    );
}
