import { useState } from 'react';
import { useFormContext } from 'react-hook-form';
import type { FieldError } from 'react-hook-form';

/**
 * When a field's (red) error is shown: once the field was changed and then
 * left, or after a save attempt (formState.submitCount). Focus alone (a
 * panel focusing its first field on open, then a click on the map) never
 * counts. Validation itself still runs on every change and blur; this only
 * decides what's shown, so an error clears as soon as the value is fixed.
 * A form reset (another item opened) starts over.
 * `whileTyping` shows it from the first change instead (never on open either).
 */
export function useShownFieldError(error: FieldError | undefined, whileTyping = false): {
    error: FieldError | undefined;
    /** Call with each change of the value */
    markChanged: () => void;
    /** Call when the field loses focus */
    markLeft: () => void;
} {
    const { formState } = useFormContext();
    const { submitCount, defaultValues } = formState;
    const [touch, setTouch] = useState({ changed: false, left: false, defaults: defaultValues });
    // reset() replaces the form's default values: a new item, nothing touched yet
    if (touch.defaults !== defaultValues) setTouch({ changed: false, left: false, defaults: defaultValues });

    // whileTyping: from the first change (a typed duplicate id turns save off, so it says why at once)
    const shown = submitCount > 0 || touch.left || (whileTyping && touch.changed);
    return {
        error: shown ? error : undefined,
        markChanged: () => setTouch(t => (t.changed ? t : { ...t, changed: true })),
        // Left after a change: from now on the field shows its error
        markLeft: () => setTouch(t => (t.changed && !t.left ? { ...t, left: true } : t)),
    };
}
