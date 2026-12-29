import { useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import type { RootState } from '../../store';
import Tooltip from '../atoms/Tooltip';
import { projectLabel } from '../../services/projectPreview';

export type ProjectBackButtonProps = {
    /** Leave the editor for the dashboard */
    onBack: () => void;
};


export default function ProjectBackButton({ onBack }: ProjectBackButtonProps) {
    const projectName = useSelector((state: RootState) => {
        const { data, activeAgencyId } = state.agencyState;
        const agency = data.find(a => a.id.value === activeAgencyId);
        return agency ? projectLabel(agency) : '';
    });
    const nameRef = useRef<HTMLSpanElement>(null);
    const [truncated, setTruncated] = useState(false);
    // Measured when the tooltip could show, so it only appears for a cut-off name
    const measure = () => {
        const el = nameRef.current;
        setTruncated(!!el && el.scrollWidth > el.clientWidth);
    };
    const label = projectName || 'projects';

    return (
        <div className="flex shrink-0 px-2 pt-2 pb-1.5 border-b border-line dark:border-b-0 bg-header text-header-ink dark:bg-panel-tint dark:text-ink rounded-t-xl [--focus:var(--header-focus)]">
            <Tooltip id="project-name-tooltip" text={label} show={truncated} className="min-w-0 max-w-full">
                <button
                    type="button"
                    onClick={onBack}
                    onMouseEnter={measure}
                    onFocus={measure}
                    aria-label={`Back to the dashboard (project ${label})`}
                    aria-describedby={truncated ? 'project-name-tooltip' : undefined}
                    className="flex min-w-0 max-w-full items-center gap-1.5 rounded-md px-1.5 py-1 text-sm font-semibold text-header-ink dark:text-ink transition-colors hover:bg-panel-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                >
                    <svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" viewBox="0 0 256 256" className="shrink-0">
                        <path d="M224,128a8,8,0,0,1-8,8H59.31l58.35,58.34a8,8,0,0,1-11.32,11.32l-72-72a8,8,0,0,1,0-11.32l72-72a8,8,0,0,1,11.32,11.32L59.31,120H216A8,8,0,0,1,224,128Z"></path>
                    </svg>
                    <span ref={nameRef} className="truncate">{label}</span>
                </button>
            </Tooltip>
        </div>
    );
}
