import { useController, useFormContext } from "react-hook-form";
import type { RegisterOptions } from "react-hook-form";
import SelectInput, { type SelectInputProps } from "../atoms/SelectInput";
import { fieldErrorText } from "../../services/fieldError";
import { useShownFieldError } from "../../hooks/useShownFieldError";

interface FormSelectInputProps extends Omit<SelectInputProps, 'value' | 'onChange'> {
  name: string;
  rules?: RegisterOptions;
}

/**
 * A select of the panel's form. Picking an option is changing and leaving it at once;
 * its error shows from then on, or after a save attempt
 */
export default function FormSelectInput({ name, rules, ...rest }: FormSelectInputProps) {
    const { control } = useFormContext();
    const { field, fieldState } = useController({ name, control, rules });
    const shown = useShownFieldError(fieldState.error);

    return (
        <SelectInput
            {...rest}
            value={field.value}
            onChange={value => { field.onChange(value); field.onBlur(); shown.markChanged(); shown.markLeft(); }}
            error={!!shown.error}
            errorMessage={fieldErrorText(shown.error, rest.label)}
        />
    );
}
