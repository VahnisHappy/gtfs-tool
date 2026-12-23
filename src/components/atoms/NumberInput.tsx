import { useId, useState } from "react";
import FieldError from "./FieldError";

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
}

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
}: NumberInputProps) {
    // The label names the input (screen readers, getByLabelText)
    const id = useId();
    const errorId = `${id}-error`;
    // What is typed, while the field has focus: shown as typed, not reformatted under the cursor
    const [draft, setDraft] = useState<string | null>(null);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const val = e.target.value;
        setDraft(val);
        if (!onChange) return;
        if (val === '') {
            onChange(nullable ? null : 0);
            return;
        }
        const numValue = parseFloat(parseFloat(val).toFixed(precision));
        if (!isNaN(numValue)) onChange(numValue);
    };

    // Format the displayed value to the specified precision
    const formatted = value === null
        ? ''
        : typeof value === 'number' && value !== 0
            ? value.toFixed(precision)
            : value;

    return (
        <div className="flex flex-col">
            <label htmlFor={id}> {label} </label>
            <input
                id={id}
                type="number"
                value={draft ?? formatted}
                onChange={handleChange}
                onBlur={() => { setDraft(null); onBlur?.(); }}
                placeholder={placeholder}
                disabled={disabled}
                step={step}
                min={min}
                max={max}
                aria-invalid={error || !!errorMessage || undefined}
                aria-describedby={errorMessage ? errorId : undefined}
                className={`border ${
                    error ? 'border-danger-ink' : 'border-input-border focus:border-primary'
                } placeholder:text-placeholder ${disabled ? 'bg-field-readonly ink-field cursor-not-allowed' : 'bg-field ink-field'}`}
            />
            <FieldError id={errorId} message={errorMessage} />
        </div>
    );
}
