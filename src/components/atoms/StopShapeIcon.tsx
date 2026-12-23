import type { ReactNode } from 'react';
import type { StopShape } from '../../theme/colors';
import { squareBox } from '../../services/stopIcons';

/** The stop kinds of the map, each with its shape (real stops: services/stopIcons.ts on the map) */
export type StopKind = 'gravity' | 'grid' | 'real';

const SHAPE: Record<StopKind, StopShape> = { gravity: 'circle', grid: 'square', real: 'triangle' };

/** Fill, outline and number colours: the theme tokens, equal to MAP_THEME (theme/colors.ts) */
const COLORS: Record<StopKind, { shape: string; text: string }> = {
    gravity: { shape: 'fill-stop-gravity stroke-white', text: 'text-white' },
    grid: { shape: 'fill-stop-grid stroke-stop-grid-outline', text: 'text-white' },
    real: { shape: 'fill-stop-real stroke-white', text: 'text-white' },
};

/** The same outline as the map icons (2 px), inset by half so it stays inside */
const STROKE = 2;

/** Sizes in px, as Tailwind classes (no inline styles) */
const SIZE_CLASS = { 14: 'size-3.5', 20: 'size-5', 22: 'size-[22px]' } as const;

function Shape({ shape, size, className, strokeWidth }: { shape: StopShape; size: number; className?: string; strokeWidth?: number }) {
    const lo = STROKE / 2;
    const hi = size - STROKE / 2;
    const props = { className, strokeWidth };
    if (shape === 'circle') return <circle cx={size / 2} cy={size / 2} r={size / 2 - lo} {...props} />;
    if (shape === 'square') {
        // The same visual size as the circle (services/stopIcons.ts)
        const { x, side, radius } = squareBox(size, lo);
        return <rect x={x} y={x} width={side} height={side} rx={radius} {...props} />;
    }
    const base = hi - size * 0.06;
    return <polygon points={`${size / 2},${lo} ${hi},${base} ${lo},${base}`} strokeLinejoin="round" {...props} />;
}

/**
 * A stop's marker: the planned stations on the map (HTML markers) and the
 * legends and lists. Decorative (hidden from screen readers; the text beside
 * it, or the results list, names it), with an optional number in it.
 */
export default function StopShapeIcon({ kind, size, children }: { kind: StopKind; size: keyof typeof SIZE_CLASS; children?: ReactNode }) {
    const { shape, text } = COLORS[kind];
    return (
        <span aria-hidden="true" className={`relative inline-flex shrink-0 items-center justify-center ${SIZE_CLASS[size]}`}>
            <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} strokeWidth={STROKE} className={`absolute inset-0 overflow-visible ${shape}`}>
                {/* Grid-SA: a thin (1.5 px) white outline */}
                <Shape shape={SHAPE[kind]} size={size} strokeWidth={kind === 'grid' ? 1.5 : undefined} />
            </svg>
            {children !== undefined && <span className={`relative text-[10px] font-bold leading-none ${text}`}>{children}</span>}
        </span>
    );
}
