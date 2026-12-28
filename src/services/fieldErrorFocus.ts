/**
 * Focus after a save that didn't go through (a detail panel's blocked save, or "save" in the
 * unsaved-changes dialog): the first error the panel shows (data-field-error), or rather the
 * field it describes. With no field error (the server refused) and `orSave`, the panel's save
 * button, so saving again is one key away (the dialog; a blocked save in the panel leaves focus
 * alone, the user may already be typing). False when nothing got focus.
 */
export function focusFirstFieldError(panel: Element | null | undefined, { orSave = false }: { orSave?: boolean } = {}): boolean {
    if (!panel) return false;
    const error = panel.querySelector<HTMLElement>('[data-field-error]');
    if (error) {
        const field = [...panel.querySelectorAll<HTMLElement>('[aria-describedby]')]
            .find(el => el.getAttribute('aria-describedby')!.split(' ').includes(error.id));
        (field ?? error).focus();
        return true;
    }
    if (!orSave) return false;
    const save = panel.querySelector<HTMLElement>('[data-panel-save]');
    save?.focus();
    return !!save;
}

/** The open detail panel (a right panel on screen with a save button), if any */
export function openDetailPanel(): Element | null {
    return [...document.querySelectorAll('[data-panel-save]')]
        .map(save => save.closest('aside'))
        .find(panel => panel?.hasAttribute('data-covers-map')) ?? null;
}
