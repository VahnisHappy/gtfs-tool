import { useController, useFormContext } from "react-hook-form";
import type { RegisterOptions } from "react-hook-form";
import TextInput, { type TextInputProps } from "../atoms/TextInput";
import { fieldErrorText } from "../../services/fieldError";
import { useShownFieldError } from "../../hooks/useShownFieldError";

interface FormInputProps extends Omit<TextInputProps, 'value' | 'onChange'> {
  name: string;
  rules?: RegisterOptions;
  /** Show the error from the first change, without waiting for the field to be left (a duplicate id) */
  errorWhileTyping?: boolean;
}

/** A text field of the panel's form; its error shows once it was changed and left, or after a save attempt */
export default function FormInput({ name, rules, errorWhileTyping = false, ...rest }: FormInputProps) {
    const { control } = useFormContext();
    const { field, fieldState } = useController({ name, control, rules });
    const shown = useShownFieldError(fieldState.error, errorWhileTyping);

    return (
        <TextInput
            {...rest}
            value={field.value || ''}
            onChange={value => { field.onChange(value); shown.markChanged(); }}
            onBlur={() => { field.onBlur(); shown.markLeft(); }}
            error={!!shown.error}
            errorMessage={fieldErrorText(shown.error, rest.label)}
        />
    );
}
