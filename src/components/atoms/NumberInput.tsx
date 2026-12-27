import { useEffect, useId, useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent } from "react";
import FieldError from "./FieldError";
import { fieldClass } from "../../theme/styles";

export type NumberInputProps = {
    label: string;
    /** null (with `nullable`): no value yet, an empty field */
    value: number | string | null;
    /** The parsed value; null for an emptied field when `nullable` (else 0) */
    onChange?: (newValue: number | null) => void;
    placeholder?: string;
    error?: boolean;
    /** Shown under the field and linked to it (aria-describedby) */
    errorMessage?: string;
    onBlur?: () => void;
    disabled?: boolean;
    labelClassName?: string;
    step?: number;
    min?: number;
    max?: number;
    precision?: number;
    /** An empty field means "no value" (null) instead of 0 */
    nullable?: boolean;
    /**
     * Fine adjustment: up/down arrows in the field, and the up/down keys, change the value
     * by `step` (`shiftStep` with Shift), rounded to `precision` decimals and kept within
     * min and max. Holding an arrow repeats; an empty field stays empty. Typed values
     * are kept exactly as typed (any number of decimals), and the scroll wheel changes
     * nothing (a text field with the spinbutton role, not type="number").
     */
    stepper?: { step: number, shiftStep: number };
}

/** Hold an arrow this long before it repeats, then repeat this often (ms) */
const REPEAT_DELAY = 400;
const REPEAT_EVERY = 60;

/** `value` moved by `delta`, rounded to `decimals` (no floating-point leftovers) and kept within min and max */
const stepped = (value: number, delta: number, decimals: number, min = -Infinity, max = Infinity) =>
    Math.min(max, Math.max(min, Number((value + delta).toFixed(decimals))));

/** How many decimals a number is written with */
const decimalsOf = (n: number) => (String(n).split('.')[1] ?? '').length;

const arrowButton = 'flex flex-1 items-center justify-center text-ink-muted hover:bg-panel-hover hover:text-ink';

export default function NumberInput({
    label,
    value,
    onChange,
    placeholder = "",
    error = false,
    errorMessage,
    onBlur,
    disabled = false,
    step = 0.000001,
    min,
    max,
    precision = 6,
    nullable = false,
    stepper,
}: NumberInputProps) {
    // The label names the input (screen readers, getByLabelText)
    const id = useId();
    const errorId = `${id}-error`;
    // What is typed, while the field has focus: shown as typed, not reformatted under the cursor
    const [draft, setDraft] = useState<string | null>(null);
    const inputRef = useRef<HTMLInputElement>(null);
    const repeat = useRef<ReturnType<typeof setTimeout> | null>(null);
    const stopRepeat = () => {
        if (repeat.current) clearTimeout(repeat.current);
        repeat.current = null;
    };
    useEffect(() => stopRepeat, []);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const val = e.target.value;
        setDraft(val);
        if (!onChange) return;
        if (val === '') {
            onChange(nullable ? null : 0);
            return;
        }
        const parsed = parseFloat(val);
        // A stepper field keeps what is typed; others round to their precision
        const numValue = stepper ? parsed : parseFloat(parsed.toFixed(precision));
        if (!isNaN(numValue)) onChange(numValue);
    };

    /** One step from what the field shows now (read from the field, so a held arrow keeps counting) */
    const stepBy = (delta: number) => {
        const text = inputRef.current?.value.trim() ?? '';
        const current = Number(text);
        if (text === '' || !Number.isFinite(current)) return;
        setDraft(null);
        onChange?.(stepped(current, delta, precision, min, max));
    };

    const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
        if (!stepper || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
        e.preventDefault();
        const size = e.shiftKey ? stepper.shiftStep : stepper.step;
        stepBy(e.key === 'ArrowUp' ? size : -size);
    };

    /** An arrow pressed: one step, then repeating while it is held */
    const pressArrow = (direction: 1 | -1) => (e: PointerEvent<HTMLButtonElement>) => {
        if (!stepper || e.button !== 0 || disabled) return;
        // The text field keeps (or gets) the focus, not the arrow
        e.preventDefault();
        inputRef.current?.focus();
        const size = (e.shiftKey ? stepper.shiftStep : stepper.step) * direction;
        stopRepeat();
        stepBy(size);
        const tick = () => { stepBy(size); repeat.current = setTimeout(tick, REPEAT_EVERY); };
        repeat.current = setTimeout(tick, REPEAT_DELAY);
    };

    // Format the displayed value to the specified precision (a stepper field shows a typed value's extra decimals)
    const formatted = value === null
        ? ''
        : typeof value === 'number' && value !== 0
            ? (stepper && decimalsOf(value) > precision ? String(value) : value.toFixed(precision))
            : value;
    const shown = draft ?? formatted;
    const numeric = typeof value === 'number' ? value : undefined;

    const input = (
        <input
            ref={inputRef}
            id={id}
            value={shown}
            onChange={handleChange}
            onBlur={() => { setDraft(null); onBlur?.(); }}
            placeholder={placeholder}
            disabled={disabled}
            aria-invalid={error || !!errorMessage || undefined}
            aria-describedby={errorMessage ? errorId : undefined}
            {...(stepper
                ? {
                    type: 'text',
                    inputMode: 'decimal' as const,
                    role: 'spinbutton',
                    'aria-valuenow': numeric,
                    'aria-valuetext': shown === '' ? undefined : String(shown),
                    'aria-valuemin': min,
                    'aria-valuemax': max,
                    onKeyDown: handleKeyDown,
                    className: `${fieldClass({ invalid: error, disabled })} pr-7`,
                }
                : { type: 'number', step, min, max, className: fieldClass({ invalid: error, disabled }) })}
        />
    );

    return (
        <div className="flex flex-col">
            <label htmlFor={id}> {label} </label>
            {stepper ? (
                <div className="relative">
                    {input}
                    {/* For the mouse; the keyboard has the up/down keys (hidden from screen readers) */}
                    <div aria-hidden="true" className="absolute inset-y-px right-px flex w-5 flex-col overflow-hidden rounded-r-[5px]">
                        {([1, -1] as const).map(direction => (
                            <button
                                key={direction}
                                type="button"
                                tabIndex={-1}
                                disabled={disabled}
                                data-step={direction === 1 ? 'up' : 'down'}
                                onPointerDown={pressArrow(direction)}
                                onPointerUp={stopRepeat}
                                onPointerLeave={stopRepeat}
                                onPointerCancel={stopRepeat}
                                className={arrowButton}
                            >
                                <svg viewBox="0 0 10 6" className={`size-2 ${direction === -1 ? 'rotate-180' : ''}`} fill="currentColor"><path d="M5 0 10 6H0z" /></svg>
                            </button>
                        ))}
                    </div>
                </div>
            ) : input}
            <FieldError id={errorId} message={errorMessage} />
        </div>
    );
}
