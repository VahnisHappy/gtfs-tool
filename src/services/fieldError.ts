import type { FieldError } from 'react-hook-form';

/** What a field's error says under it: its own message, or "<label> is required" for a bare required rule */
export function fieldErrorText(error: FieldError | undefined, label: string): string | undefined {
    if (!error) return undefined;
    if (error.message) return error.message;
    return error.type === 'required' ? `${label} is required` : undefined;
}

/** The ids an input is described by (its hint and its error), or undefined for none */
export function describedBy(...ids: (string | false | undefined)[]): string | undefined {
    const present = ids.filter(Boolean);
    return present.length > 0 ? present.join(' ') : undefined;
}
