import { useRef } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { tabIndexForKey } from './tabKeys';

export type TopTab<T extends string> = {
    id: T;
    label: string;
    icon: ReactNode;
};

export type TopTabBarProps<T extends string> = {
    tabs: readonly TopTab<T>[];
    /** The selected tab */
    value: T;
    /** A tab was activated (click, Enter or Space) */
    onChange: (id: T) => void;
    /** Accessible name of the tab list */
    label: string;
    /** id of the element the tabs control (role="tabpanel") */
    panelId: string;
    /** Prefix of each tab's element id: `${idPrefix}-${tab.id}` (for the panel's aria-labelledby) */
    idPrefix: string;
};

/**
 * Horizontal, equal-width tabs: an icon with a short label underneath.
 *
 * Keyboard: Left/Right (and Home/End) move focus between tabs; Enter or Space
 * activates the focused one. Activation is manual rather than on focus, since
 * activating a tab can navigate away (the editor's "project" tab).
 */
export default function TopTabBar<T extends string>({ tabs, value, onChange, label, panelId, idPrefix }: TopTabBarProps<T>) {
    const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

    const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
        const next = tabIndexForKey(e.key, index, tabs.length);
        if (next === null) return;
        e.preventDefault();
        tabRefs.current[next]?.focus();
    };

    // The selected tab is the one Tab lands on; with none selected, the first
    const tabStop = Math.max(0, tabs.findIndex(t => t.id === value));

    return (
        <div role="tablist" aria-label={label} className="flex gap-1 border-b border-gray-200 bg-white p-1">
            {tabs.map((tab, index) => {
                const selected = tab.id === value;
                return (
                    <button
                        key={tab.id}
                        ref={el => { tabRefs.current[index] = el; }}
                        id={`${idPrefix}-${tab.id}`}
                        type="button"
                        role="tab"
                        aria-selected={selected}
                        aria-controls={panelId}
                        tabIndex={index === tabStop ? 0 : -1}
                        onClick={() => onChange(tab.id)}
                        onKeyDown={e => handleKeyDown(e, index)}
                        className={`flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-md px-0.5 py-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00A8E8] ${
                            selected
                                ? 'bg-[#B6EBFF] text-[#00A8E8]'
                                : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'
                        }`}
                    >
                        <span aria-hidden="true" className="flex h-5 w-5 items-center justify-center">{tab.icon}</span>
                        <span className="w-full truncate text-center text-[11px] font-semibold leading-tight">{tab.label}</span>
                    </button>
                );
            })}
        </div>
    );
}
