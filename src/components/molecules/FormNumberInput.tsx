import { Controller, useFormContext, type RegisterOptions } from "react-hook-form";
import NumberInput, { type NumberInputProps } from "../atoms/NumberInput";
import { fieldErrorText } from "../../services/fieldError";

interface FormNumberInputProps extends Omit<NumberInputProps, 'value' | 'onChange'> {
  name: string;
  rules?: RegisterOptions;
  /** Called with each typed value, after the form has it (typing a stop's lat/lon moves its marker) */
  onValueChange?: (value: number | null) => void;
}

export default function FormNumberInput({ name, rules, onValueChange, ...rest }: FormNumberInputProps) {
    const { control } = useFormContext();

    return (
        <Controller
            name={name}
            control={control}
            rules = {rules}
            render={({ field, fieldState: { error } }) => (
                <NumberInput
                    {...rest}
                    value={field.value ?? ''}
                    onChange={(val) => { field.onChange(val); onValueChange?.(val); }}
                    error={!!error}
                    onBlur={field.onBlur}
                    errorMessage={fieldErrorText(error, rest.label)}
                />
            )}
        />
    );
}
