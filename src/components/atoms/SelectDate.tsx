import { useState, useRef, useEffect, useId, useLayoutEffect } from 'react';
import type { KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import FieldError from './FieldError';
import { fieldClass } from '../../theme/styles';
import { formatDate, formatDateWithWeekday } from '../../services/dates';
import { placePopover } from '../../services/popoverPlacement';
import type { ADate } from '../../types';

export type SelectDateProps = {
    label: string;
    value: ADate | null;
    onChange: (date: ADate | null) => void;
    placeholder?: string;
    error?: boolean;
    /** Red text under the field (with `error`), linked to its button */
    errorMessage?: string;
    /** id of an error shown elsewhere (under an exception row) instead of errorMessage */
    errorId?: string;
    /** Show the weekday before the date: "Fri 01 May 2026" */
    weekday?: boolean;
}

const months = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
];

const daysInMonth = (month: number, year: number) => {
    return new Date(year, month + 1, 0).getDate();
};

/**
 * A date field with a calendar pop-up. The pop-up is rendered at the page root (the
 * panel's scrolling body would clip it) and placed by placePopover: inside the window
 * and the panel the field is in. Focus moves into it, and back to the field on close.
 */
export default function SelectDate({ label, value, onChange, placeholder = "select date", error = false, errorMessage, errorId, weekday = false }: SelectDateProps) {
    const ownErrorId = `${useId()}-error`;
    const describedBy = errorId ?? (errorMessage ? ownErrorId : undefined);
    const [isOpen, setIsOpen] = useState(false);
    const [currentMonth, setCurrentMonth] = useState(new Date().getMonth());
    const [currentYear, setCurrentYear] = useState(new Date().getFullYear());
    const fieldRef = useRef<HTMLButtonElement>(null);
    const popoverRef = useRef<HTMLDivElement>(null);

    // Set initial month/year from value if provided
    useEffect(() => {
        if (value) {
            setCurrentMonth(value.month);
            setCurrentYear(value.year);
        }
    }, [value]);

    // Close dropdown when clicking outside
    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            const target = event.target as Node;
            if (!fieldRef.current?.contains(target) && !popoverRef.current?.contains(target)) {
                setIsOpen(false);
            }
        };

        if (isOpen) {
            document.addEventListener('mousedown', handleClickOutside);
        }

        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
        };
    }, [isOpen]);

    // Place the pop-up before it is painted, and again when its height (the month shown,
    // the clear button), the window or the scroll position changes
    useLayoutEffect(() => {
        if (!isOpen) return;
        const place = () => {
            const field = fieldRef.current;
            const popover = popoverRef.current;
            if (!field || !popover) return;
            popover.style.maxHeight = '';
            const { left, top, maxHeight } = placePopover(
                field.getBoundingClientRect(),
                { width: popover.offsetWidth, height: popover.offsetHeight },
                { width: window.innerWidth, height: window.innerHeight },
                field.closest('aside')?.getBoundingClientRect(),
            );
            popover.style.left = `${left}px`;
            popover.style.top = `${top}px`;
            popover.style.maxHeight = `${maxHeight}px`;
        };
        place();
        window.addEventListener('resize', place);
        // Captured: scroll events of the panel's body don't bubble
        window.addEventListener('scroll', place, true);
        return () => {
            window.removeEventListener('resize', place);
            window.removeEventListener('scroll', place, true);
        };
    }, [isOpen, currentMonth, currentYear, value]);

    useEffect(() => {
        if (isOpen) popoverRef.current?.focus({ preventScroll: true });
    }, [isOpen]);

    /** Close and go back to the field (the pop-up is elsewhere in the page's tab order) */
    const closeToField = () => {
        setIsOpen(false);
        fieldRef.current?.focus({ preventScroll: true });
    };

    /** Escape, or Tab past either end, goes back to the field */
    const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
        if (e.key === 'Tab') {
            const buttons = [...(popoverRef.current?.querySelectorAll('button') ?? [])];
            const atEnd = e.shiftKey
                ? document.activeElement === popoverRef.current || document.activeElement === buttons[0]
                : document.activeElement === buttons[buttons.length - 1];
            if (!atEnd) return;
        } else if (e.key !== 'Escape') {
            return;
        }
        e.preventDefault();
        e.stopPropagation();
        closeToField();
    };

    const handleDateSelect = (day: number) => {
        onChange({
            date: day,
            month: currentMonth,
            year: currentYear
        });
        closeToField();
    };

    const handleClear = () => {
        onChange(null);
        closeToField();
    };

    const goToPreviousMonth = () => {
        if (currentMonth === 0) {
            setCurrentMonth(11);
            setCurrentYear(currentYear - 1);
        } else {
            setCurrentMonth(currentMonth - 1);
        }
    };

    const goToNextMonth = () => {
        if (currentMonth === 11) {
            setCurrentMonth(0);
            setCurrentYear(currentYear + 1);
        } else {
            setCurrentMonth(currentMonth + 1);
        }
    };

    const renderCalendar = () => {
        const days = daysInMonth(currentMonth, currentYear);
        const firstDay = new Date(currentYear, currentMonth, 1).getDay();
        const calendarDays = [];

        // Empty cells for days before the first day of the month
        for (let i = 0; i < firstDay; i++) {
            calendarDays.push(
                <div key={`empty-${i}`} className="h-8 w-8"></div>
            );
        }

        // Days of the month
        for (let day = 1; day <= days; day++) {
            const isSelected = value?.date === day && value?.month === currentMonth && value?.year === currentYear;
            const isToday = day === new Date().getDate() && 
                          currentMonth === new Date().getMonth() && 
                          currentYear === new Date().getFullYear();

            calendarDays.push(
                <button
                    key={day}
                    // Not a submit: the date picker sits inside the panels' forms
                    type="button"
                    onClick={() => handleDateSelect(day)}
                    className={`h-8 w-8 rounded text-sm flex items-center justify-center transition-colors ${
                        isSelected
                            ? 'bg-primary-soft text-ink font-medium'
                            : isToday
                            ? 'ring-1 ring-inset ring-primary text-primary-ink font-medium hover:bg-glass-hover'
                            : 'hover:bg-glass-hover text-ink'
                    }`}
                >
                    {day}
                </button>
            );
        }

        return calendarDays;
    };

    return (
        <div className="flex min-w-0 flex-col">
            {label && <label>{label}</label>}
            <button
                ref={fieldRef}
                type="button"
                aria-haspopup="dialog"
                aria-expanded={isOpen}
                aria-invalid={error || undefined}
                aria-describedby={error ? describedBy : undefined}
                onClick={() => setIsOpen(!isOpen)}
                className={`flex w-full items-center justify-between gap-1 text-left ${fieldClass({ invalid: !!error })}`}
            >
                <span className={`min-w-0 truncate ${value ? '' : 'text-placeholder'}`}>{value ? (weekday ? formatDateWithWeekday(value) : formatDate(value)) : placeholder}</span>
                <svg className="w-4 h-4 shrink-0 text-ink-muted" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
            </button>
            {error && <FieldError id={ownErrorId} message={errorMessage} />}

            {isOpen && createPortal(
                <div
                    ref={popoverRef}
                    role="dialog"
                    aria-label={label || placeholder}
                    tabIndex={-1}
                    onKeyDown={handleKeyDown}
                    className="fixed top-0 left-0 z-[60] w-max overflow-y-auto bg-white ink-popup border border-line rounded-lg shadow-lg p-3 focus:outline-none"
                >
                    {/* Header with month/year navigation */}
                    <div className="flex items-center justify-between mb-3">
                        <button
                            type="button"
                            onClick={goToPreviousMonth}
                            aria-label="previous month"
                            className="p-1 hover:bg-glass-hover rounded transition-colors"
                        >
                            <svg aria-hidden="true" className="w-5 h-5 text-ink-muted" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                            </svg>
                        </button>
                        <div className="text-sm font-medium text-ink">
                            {months[currentMonth]} {currentYear}
                        </div>
                        <button
                            type="button"
                            onClick={goToNextMonth}
                            aria-label="next month"
                            className="p-1 hover:bg-glass-hover rounded transition-colors"
                        >
                            <svg aria-hidden="true" className="w-5 h-5 text-ink-muted" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                            </svg>
                        </button>
                    </div>

                    {/* Day labels */}
                    <div className="grid grid-cols-7 gap-1 mb-2">
                        {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map(day => (
                            <div key={day} className="h-8 w-8 flex items-center justify-center text-xs font-medium text-ink-muted">
                                {day}
                            </div>
                        ))}
                    </div>

                    {/* Calendar grid */}
                    <div className="grid grid-cols-7 gap-1 mb-2">
                        {renderCalendar()}
                    </div>

                    {/* Footer with clear button */}
                    {value && (
                        <div className="pt-2 border-t border-line">
                            <button
                                type="button"
                                onClick={handleClear}
                                className="w-full py-1 text-sm text-danger-ink hover:bg-glass-hover rounded transition-colors"
                            >
                                clear
                            </button>
                        </div>
                    )}
                </div>,
                document.body,
            )}
        </div>
    );
}
