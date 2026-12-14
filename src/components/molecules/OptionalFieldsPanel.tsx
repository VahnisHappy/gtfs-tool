import { useId, useState, type ReactNode } from 'react';

interface OptionalFieldsPanelProps {
    label?: string;
    children: ReactNode;
}

/**
 * A collapsible group of optional fields. The fields sit in the normal flow
 * (not a floating dropdown), so opening them grows the panel up to its maximum
 * height, after which the panel body scrolls; closing shrinks it back.
 */
export default function OptionalFieldsPanel({ label = 'optional fields', children }: OptionalFieldsPanelProps) {
    const [isOpen, setIsOpen] = useState(false);
    const contentId = useId();

    return (
        <div className="w-full">
            <button
                type="button"
                onClick={() => setIsOpen(!isOpen)}
                aria-expanded={isOpen}
                aria-controls={contentId}
                className="flex h-9 w-full items-center justify-between rounded-md border border-glass-rule bg-field px-3 text-sm text-ink transition-colors hover:bg-glass-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-edge"
            >
                <span>{label}</span>
                <svg
                    aria-hidden="true"
                    className={`h-4 w-4 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                >
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                </svg>
            </button>

            {isOpen && (
                <div id={contentId} className="mt-2 space-y-4 rounded-md border border-glass-rule p-4">
                    {children}
                </div>
            )}
        </div>
    );
}
