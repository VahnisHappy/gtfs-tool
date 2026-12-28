import { useState, useRef, useEffect, useMemo, useId } from "react";
import FieldError from "./FieldError";
import { describedBy } from "../../services/fieldError";
import { fieldClass } from "../../theme/styles";
import RouteLine from "./RouteLine";

export type SelectInputProps = {
    label: string;
    value?: string | number;
    onChange?: (value: string | number) => void;
    /** `color`: a route's colour, shown as its line before the label (the trip panel's route picker) */
    options?: { value: string | number; label: string; color?: string }[];
    placeholder?: string;
    labelClassName?: string;
    error?: boolean;
    /** The field's validation error, in red under it */
    errorMessage?: string;
    searchable?: boolean;
    /** Short help under the field, announced with it (as TextInput's) */
    hint?: string;
}

export default function SelectInput({ label, value, onChange, options = [], placeholder = "select", error = false, errorMessage, searchable = false, hint }: SelectInputProps) {
    const id = useId();
    const errorId = `${id}-error`;
    const hintId = `${id}-hint`;
    const invalid = error || !!errorMessage;
    const [isOpen, setIsOpen] = useState(false);
    const [search, setSearch] = useState("");
    const dropdownRef = useRef<HTMLDivElement>(null);
    const searchInputRef = useRef<HTMLInputElement>(null);

    // Get the label for the selected value
    const selectedOption = options.find(opt => String(opt.value) === String(value));
    const displayText = selectedOption ? selectedOption.label : placeholder;

    // Filter options by search term
    const filteredOptions = useMemo(() => {
        if (!search.trim()) return options;
        const lower = search.toLowerCase();
        return options.filter(opt =>
            opt.label.toLowerCase().includes(lower) ||
            String(opt.value).toLowerCase().includes(lower)
        );
    }, [options, search]);

    // Close dropdown when clicking outside
    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
                setIsOpen(false);
                setSearch("");
            }
        };

        document.addEventListener('mousedown', handleClickOutside);
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
        };
    }, []);

    // Auto-focus search input when dropdown opens
    useEffect(() => {
        if (isOpen && searchable) {
            // Small delay to ensure the input is rendered
            requestAnimationFrame(() => searchInputRef.current?.focus());
        }
    }, [isOpen, searchable]);

    const handleSelect = (optionValue: string | number) => {
        if (String(value) === String(optionValue)) { onChange?.(optionValue === '' ? '' : optionValue)}
        else {onChange?.(optionValue)}
        setIsOpen(false);
        setSearch("");
    };

    const handleToggle = () => {
        setIsOpen(!isOpen);
        if (isOpen) setSearch("");
    };

    return (
        <div className="flex flex-col">
            <label> {label} </label>
            <div className="relative" ref={dropdownRef}>
                <button
                    type="button"
                    onClick={handleToggle}
                    aria-invalid={invalid || undefined}
                    aria-describedby={describedBy(errorMessage && errorId, hint && hintId)}
                    className={`flex w-full items-center justify-between text-left ${fieldClass({ invalid })}`}
                >
                    <span className={`mr-2 flex min-w-0 items-center gap-2 ${selectedOption ? 'text-ink' : 'text-placeholder'}`}
                        title={displayText}>
                        {selectedOption?.color !== undefined && <RouteLine color={selectedOption.color} />}
                        <span className="truncate">{displayText}</span>
                    </span>
                    <svg
                        className={`w-4 h-4 text-ink-muted transition-transform flex-shrink-0 ${isOpen ? 'rotate-180' : ''}`}
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                    >
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                    </svg>
                </button>

                {isOpen && (
                    <div className="absolute z-10 w-full mt-1 bg-white ink-popup border border-line rounded-md shadow-lg">
                        {/* Search input */}
                        {searchable && (
                            <div className="p-2 border-b border-line">
                                <input
                                    ref={searchInputRef}
                                    type="text"
                                    value={search}
                                    onChange={e => setSearch(e.target.value)}
                                    placeholder="search…"
                                    className={fieldClass()}
                                />
                            </div>
                        )}

                        <div className="max-h-52 overflow-auto">
                            {filteredOptions.length === 0 ? (
                                <div className="px-3 py-2 text-ink-muted text-sm">
                                    {search ? 'no results found' : 'no options available'}
                                </div>
                            ) : (
                                <ul className="py-1">
                                    {filteredOptions.map((option) => (
                                        <li
                                            key={String(option.value)}
                                            onClick={() => handleSelect(option.value)}
                                            className={`flex items-center gap-2 px-3 py-2 cursor-pointer hover:bg-glass-hover text-sm ${
                                                String(value) === String(option.value) ? 'bg-primary-soft text-ink' : 'text-ink'
                                            }`}
                                        >
                                            {option.color !== undefined && <RouteLine color={option.color} />}
                                            {option.label}
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>
                    </div>
                )}
            </div>
            <FieldError id={errorId} message={errorMessage} />
            {hint && <p id={hintId} className="mt-1 text-xs text-ink-muted">{hint}</p>}
        </div>
    );
}