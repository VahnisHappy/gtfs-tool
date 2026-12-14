import { useRef } from 'react';
import type { KeyboardEvent } from 'react';
import { tabIndexForKey } from './tabKeys';

export type TopTab<T extends string> = {
    id: T;
    label: string;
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
        <div role="tablist" aria-label={label} className="flex shrink-0 gap-0.5 border-y border-glass-divider p-1 bg-panel-tint mt-2 mx-2 rounded-md">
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
                        // Equal widths where the labels allow; a longer label ("calendar") widens its tab rather than being cut
                        className={`flex-1 whitespace-nowrap rounded-md px-1 py-1.5 text-center text-[11px] font-semibold leading-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-edge ${
                            selected
                                ? 'bg-panel-selected text-accent-ink'
                                : 'text-ink-soft hover:bg-panel-hover hover:text-ink'
                        }`}
                    >
                        {tab.label}
                    </button>
                );
            })}
        </div>
    );
}
