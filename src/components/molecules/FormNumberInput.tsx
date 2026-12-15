import { useController, useFormContext, type RegisterOptions } from "react-hook-form";
import NumberInput, { type NumberInputProps } from "../atoms/NumberInput";
import { fieldErrorText } from "../../services/fieldError";
import { useShownFieldError } from "../../hooks/useShownFieldError";

interface FormNumberInputProps extends Omit<NumberInputProps, 'value' | 'onChange'> {
  name: string;
  rules?: RegisterOptions;
  /** Called with each typed value, after the form has it (typing a stop's lat/lon moves its marker) */
  onValueChange?: (value: number | null) => void;
}

/** A number field of the panel's form; its error shows once it was changed and left, or after a save attempt */
export default function FormNumberInput({ name, rules, onValueChange, ...rest }: FormNumberInputProps) {
    const { control } = useFormContext();
    const { field, fieldState } = useController({ name, control, rules });
    const shown = useShownFieldError(fieldState.error);

    return (
        <NumberInput
            {...rest}
            value={field.value ?? ''}
            onChange={(val) => { field.onChange(val); shown.markChanged(); onValueChange?.(val); }}
            onBlur={() => { field.onBlur(); shown.markLeft(); }}
            error={!!shown.error}
            errorMessage={fieldErrorText(shown.error, rest.label)}
        />
    );
}
