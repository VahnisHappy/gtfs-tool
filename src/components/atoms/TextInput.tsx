import { useId } from "react";
import FieldError from "./FieldError";
import { describedBy } from "../../services/fieldError";
import { fieldClass } from "../../theme/styles";

export type TextInputProps = {
    label: string;
    value: string;
    onChange?: (newValue: string) => void;
    placeholder?: string;
    error?: boolean;
    /** The field's validation error, in red under it */
    errorMessage?: string;
    onBlur?: () => void;
    disabled?: boolean;
    /** Shown and selectable but not editable (e.g. an ID after creation) */
    readOnly?: boolean;
    /** Short help under the field, announced with it */
    hint?: string;
    labelClassName?: string
    maxLength?: number;
    autoComplete?: string;
    /** Gets the focus when the dialog it is in opens (Modal's data-autofocus) */
    autoFocus?: boolean;
}

export default function TextInput({ label, value, onChange, onBlur, placeholder = "", error = false, errorMessage, disabled = false, readOnly = false, hint, maxLength, autoComplete, autoFocus = false }: TextInputProps) {
    const id = useId();
    const hintId = `${id}-hint`;
    const errorId = `${id}-error`;
    const invalid = error || !!errorMessage;
    return (
        <div className="flex flex-col">
            <label htmlFor={id}> {label} </label>
            <input
                id={id}
                type="text"
                value={value}
                onChange={onChange ? (e) => onChange(e.target.value) : undefined}
                onBlur={onBlur}
                placeholder={placeholder}
                disabled={disabled}
                readOnly={readOnly}
                maxLength={maxLength}
                autoComplete={autoComplete}
                data-autofocus={autoFocus || undefined}
                aria-invalid={invalid || undefined}
                aria-describedby={describedBy(errorMessage && errorId, hint && hintId)}
                // Read-only: the same solid border as the other fields, a muted fill and muted text
                className={fieldClass({ invalid, disabled, readOnly })}
            />
            <FieldError id={errorId} message={errorMessage} />
            {hint && <p id={hintId} className="mt-1 text-xs text-ink-muted">{hint}</p>}
        </div>
    );
}
