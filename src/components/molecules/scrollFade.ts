/** Whether a scroll container has content below its visible part (1 px tolerance for fractional scroll positions) */
export function hasMoreBelow(scrollHeight: number, scrollTop: number, clientHeight: number): boolean {
    return scrollHeight - scrollTop - clientHeight > 1;
}
