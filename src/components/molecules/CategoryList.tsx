import type { Category } from "../../types";

interface Props {
    selectedCount: number;
    totalCount: number;
    availableCategories: Category[];
    selectedCategories: Set<string>;
    priorityCategories: Set<string>;
    toggleCategory: (id: string) => void;
    togglePriority: (id: string) => void;
    categoryCounts: Map<string, number>;
}

export default function CategoryList({
    selectedCount,
    totalCount,
    availableCategories,
    selectedCategories,
    priorityCategories,
    toggleCategory,
    togglePriority,
    categoryCounts,
}: Props) {
    return (
        <div className="space-y-1.5">
            <p className="text-xs text-ink-muted mb-2">
                {selectedCount} of {totalCount} places selected
            </p>
            {availableCategories.map(cat => {
                const isSelected = selectedCategories.has(cat.id);
                const isPriority = priorityCategories.has(cat.id);
                const count = categoryCounts.get(cat.id) || 0;
                return (
                    <div
                        key={cat.id}
                        className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-md text-sm transition-all ${isSelected
                            ? 'bg-panel-tint border-l-4 shadow-sm'
                            : 'bg-panel-tint border-glass-rule hover:bg-white/75'
                            }`}
                        style={isSelected ? { borderLeftColor: cat.color } : {}}
                    >
                        {/* Category toggle button */}
                        <button
                            type="button"
                            onClick={() => toggleCategory(cat.id)}
                            className="flex items-center gap-3 flex-1 min-w-0"
                        >
                            <div
                                className={`w-5 h-5 rounded flex items-center justify-center text-xs transition-colors ${isSelected ? 'text-white' : 'text-ink-muted'
                                    }`}
                                style={isSelected ? { backgroundColor: cat.color, color: 'white' } : {}}
                            >
                                {isSelected && cat.icon ? (
                                    <span dangerouslySetInnerHTML={{ __html: cat.icon }} />
                                ) : isSelected ? (
                                    'selected'
                                ) : cat.icon ? (
                                    <span style={{ color: cat.color }} dangerouslySetInnerHTML={{ __html: cat.icon }} />
                                ) : ''}
                            </div>
                            <span className={`flex-1 text-left font-medium ${isSelected ? 'text-ink' : 'text-ink-muted'}`}>
                                {cat.label}
                            </span>
                        </button>

                        {/* Priority star — only shown when category is selected */}
                        {isSelected && (
                            <button
                                type="button"
                                onClick={(e) => { e.stopPropagation(); togglePriority(cat.id); }}
                                title={isPriority ? 'Remove priority' : 'Mark as priority'}
                                className="flex-shrink-0 transition-all hover:scale-110"
                            >
                                <svg
                                    xmlns="http://www.w3.org/2000/svg"
                                    width="16" height="16"
                                    viewBox="0 0 24 24"
                                    fill={isPriority ? '#f59e0b' : 'none'}
                                    stroke={isPriority ? '#f59e0b' : '#9ca3af'}
                                    strokeWidth="2"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                >
                                    <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                                </svg>
                            </button>
                        )}

                        <span className={`text-xs px-2 py-0.5 rounded-full flex-shrink-0 ${isSelected ? 'bg-panel-selected text-primary-ink font-semibold' : 'bg-panel-hover text-ink-muted'}`}>
                            {count}
                        </span>
                    </div>
                );
            })}
        </div>
    );
}
