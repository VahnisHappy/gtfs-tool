import { useId } from "react";

export type TextInputProps = {
    label: string;
    value: string;
    onChange?: (newValue: string) => void;
    placeholder?: string;
    error?: boolean;
    disabled?: boolean;
    /** Shown and selectable but not editable (e.g. an ID after creation) */
    readOnly?: boolean;
    /** Short help under the field, announced with it */
    hint?: string;
    labelClassName?: string
}

export default function TextInput({ label, value, onChange, placeholder = "", error = false, disabled = false, readOnly = false, hint }: TextInputProps) {
    const id = useId();
    const hintId = `${id}-hint`;
    return (
        <div className="flex flex-col">
            <label htmlFor={id}> {label} </label>
            <input
                id={id}
                type="text"
                value={value}
                onChange={onChange ? (e) => onChange(e.target.value) : undefined}
                placeholder={placeholder}
                disabled={disabled}
                readOnly={readOnly}
                aria-describedby={hint ? hintId : undefined}
                className={`border ${
                    error ? 'border-red-500' : 'border-gray-300 focus:border-primary'
                } placeholder:text-ink-muted ${disabled ? 'bg-field-readonly ink-field cursor-not-allowed' : readOnly ? 'bg-field-readonly text-ink-muted border-dashed' : 'bg-field ink-field'}`}
            />
            {hint && <p id={hintId} className="mt-1 text-xs text-ink-muted">{hint}</p>}
        </div>
    );
}
