import type { ReactNode } from 'react';
import type { Point } from '../../../types';
import PointPicker from './PointPicker';

interface Props {
    pointA: Point | null;
    pointB: Point | null;
    mode: string;
    onPickA: () => void;
    onPickB: () => void;
    /** A and B come from a GTFS route and can't be picked on the map */
    routeLocked?: boolean;
    /** Rendered under the A/B pickers (the suggested-route review) */
    children?: ReactNode;
}

function FixedPoint({ label, point }: { label: string; point: Point | null }) {
    return (
        <div className="flex items-center gap-2 py-1 text-xs text-ink-muted">
            <span
                className="w-5 h-5 rounded-full border border-anchor-ink bg-anchor text-anchor-ink text-xs font-bold flex items-center justify-center flex-shrink-0"
            >
                {label}
            </span>
            <span>{point ? `${point.lat.toFixed(6)}, ${point.lng.toFixed(6)}` : '—'}</span>
        </div>
    );
}

/** Planner step 2: pick A and B, then review and accept a route (children) */
export default function PlannerRouteStep({ pointA, pointB, mode, onPickA, onPickB, routeLocked = false, children }: Props) {
    return (
        <>
            {/* Only for a route made from A and B (a GTFS route's A and B are its own ends) */}
            {!routeLocked && (
                <p className="mb-2 text-xs text-ink-muted">
                    A and B set the direction of the route. They are not stations, so the first and last stations may be somewhere else.
                </p>
            )}
            {routeLocked ? (
                <>
                    <FixedPoint label="A" point={pointA} />
                    <FixedPoint label="B" point={pointB} />
                    <p className="text-xs text-ink-muted">start and end of the GTFS route — no routing between A and B</p>
                </>
            ) : (
                <>
                    <PointPicker label="A" point={pointA} isPicking={mode === 'pickA'} onPick={onPickA} />

                    <PointPicker label="B" point={pointB} isPicking={mode === 'pickB'} onPick={onPickB} />
                </>
            )}

            {children}
        </>
    );
}
