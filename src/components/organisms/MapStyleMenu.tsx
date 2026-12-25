import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import type { RootState } from '../../store';
import MapActions from '../../store/slices/mapSlice';
import { isAnyDetailOpen } from '../../store/slices/appSlice';
import { MAP_STYLES } from '../../data';
import { usePresence } from '../../hooks/usePresence';
import { usePopoverDismiss } from '../../hooks/usePopoverDismiss';
import Tooltip from '../atoms/Tooltip';
import { MAP_ICON_BUTTON, MAP_ICON_BUTTON_OPEN, MAP_POPOVER, POPOVER_MOTION, POPOVER_TIMEOUT_MS, navItemClass } from '../../theme/styles';

const LABEL = 'map style';

/** Phosphor icons (regular, 16 px) of the styles */
const STYLE_ICONS: Record<(typeof MAP_STYLES)[number]['label'], ReactNode> = {
    streets: <path d="M228.92,49.69a8,8,0,0,0-6.86-1.45L160.93,63.52,99.58,32.84a8,8,0,0,0-5.52-.6l-64,16A8,8,0,0,0,24,56V200a8,8,0,0,0,9.94,7.76l61.13-15.28,61.35,30.68A8.15,8.15,0,0,0,160,224a8,8,0,0,0,1.94-.24l64-16A8,8,0,0,0,232,200V56A8,8,0,0,0,228.92,49.69ZM104,52.94l48,24V203.06l-48-24ZM40,62.25l48-12v127.5l-48,12Zm176,131.5-48,12V78.25l48-12Z" />,
    light: <path d="M120,40V16a8,8,0,0,1,16,0V40a8,8,0,0,1-16,0Zm72,88a64,64,0,1,1-64-64A64.07,64.07,0,0,1,192,128Zm-16,0a48,48,0,1,0-48,48A48.05,48.05,0,0,0,176,128ZM58.34,69.66A8,8,0,0,0,69.66,58.34l-16-16A8,8,0,0,0,42.34,53.66Zm0,116.68-16,16a8,8,0,0,0,11.32,11.32l16-16a8,8,0,0,0-11.32-11.32ZM192,72a8,8,0,0,0,5.66-2.34l16-16a8,8,0,0,0-11.32-11.32l-16,16A8,8,0,0,0,192,72Zm5.66,114.34a8,8,0,0,0-11.32,11.32l16,16a8,8,0,0,0,11.32-11.32ZM48,128a8,8,0,0,0-8-8H16a8,8,0,0,0,0,16H40A8,8,0,0,0,48,128Zm80,80a8,8,0,0,0-8,8v24a8,8,0,0,0,16,0V216A8,8,0,0,0,128,208Zm112-88H216a8,8,0,0,0,0,16h24a8,8,0,0,0,0-16Z" />,
    dark: <path d="M233.54,142.23a8,8,0,0,0-8-2,88.08,88.08,0,0,1-109.8-109.8,8,8,0,0,0-10-10,104.84,104.84,0,0,0-52.91,37A104,104,0,0,0,136,224a103.09,103.09,0,0,0,62.52-20.88,104.84,104.84,0,0,0,37-52.91A8,8,0,0,0,233.54,142.23ZM188.9,190.36A88,88,0,0,1,65.64,67.09,89,89,0,0,1,81.2,40.42C75.74,76.43,90.41,114.48,122,146S179.57,180.26,215.58,174.8A89,89,0,0,1,188.9,190.36Z" />,
};

/**
 * The map style control: a square icon button among the top-right map controls
 * that opens a menu below it (right-aligned) with streets, light and dark, the
 * current one checked. Choosing one applies it and closes the menu. It closes
 * on the button, Esc (focus back on the button), Tab, a click outside (which
 * then doesn't reach the map), the search opening, or a side panel or the
 * planner opening. Keys: ↓/↑ open it (on the current / last item) and move
 * through it, Home/End, Enter or Space choose.
 */
export default function MapStyleMenu() {
    const dispatch = useDispatch();
    const mapStyle = useSelector((state: RootState) => state.mapState.mapStyle);
    const rightPanelOpen = useSelector((state: RootState) => isAnyDetailOpen(state.appState) || state.appState.isPolygonPanelOpen);
    const [open, setOpen] = useState(false);
    /** Which item takes the focus when the menu opens */
    const [focusOnOpen, setFocusOnOpen] = useState<'current' | 'last'>('current');
    const rootRef = useRef<HTMLDivElement>(null);
    const buttonRef = useRef<HTMLButtonElement>(null);
    const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
    const menuId = useId();
    const { phase, present, shown, onTransitionEnd } = usePresence(open, POPOVER_TIMEOUT_MS);

    const close = useCallback((returnFocus: boolean) => {
        setOpen(false);
        if (returnFocus) buttonRef.current?.focus();
    }, []);
    const dismiss = useCallback(() => close(false), [close]);
    usePopoverDismiss(open, rootRef, dismiss, { shieldMap: true });

    // A side panel or the planner opening closes it ("adjust state when a prop changes")
    const [panelWasOpen, setPanelWasOpen] = useState(rightPanelOpen);
    if (rightPanelOpen !== panelWasOpen) {
        setPanelWasOpen(rightPanelOpen);
        if (rightPanelOpen) setOpen(false);
    }

    const openMenu = (focus: 'current' | 'last') => {
        setFocusOnOpen(focus);
        setOpen(true);
    };

    // Focus the current (or last) item as soon as the menu is there
    useEffect(() => {
        if (!open || !present) return;
        const current = MAP_STYLES.findIndex(style => style.id === mapStyle);
        itemRefs.current[focusOnOpen === 'last' ? MAP_STYLES.length - 1 : Math.max(current, 0)]?.focus();
        // Only on opening, not when the style changes
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, present]);

    const choose = (id: string) => {
        dispatch(MapActions.actions.setMapStyle(id));
        close(true);
    };

    const handleButtonKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
        if (open || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
        e.preventDefault();
        openMenu(e.key === 'ArrowUp' ? 'last' : 'current');
    };

    const handleMenuKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
        const items = itemRefs.current.filter((item): item is HTMLButtonElement => !!item);
        const index = items.indexOf(document.activeElement as HTMLButtonElement);
        const move = (to: number) => {
            e.preventDefault();
            items[(to + items.length) % items.length]?.focus();
        };
        if (e.key === 'ArrowDown') move(index + 1);
        else if (e.key === 'ArrowUp') move(index - 1);
        else if (e.key === 'Home') move(0);
        else if (e.key === 'End') move(items.length - 1);
        // Tab leaves the menu (to the next control) and closes it
        else if (e.key === 'Tab') close(false);
    };

    const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
        if (e.key === 'Escape' && open) {
            e.preventDefault();
            close(true);
        }
    };

    return (
        <div ref={rootRef} className="relative" onKeyDown={handleKeyDown}>
            {/* The tooltip only wraps the button, so it doesn't show while the focus is in the menu */}
            <Tooltip id={`${menuId}-tip`} text={LABEL} show={!open} placement="below-end">
                <button
                    ref={buttonRef}
                    type="button"
                    aria-label={LABEL}
                    aria-haspopup="menu"
                    aria-expanded={open}
                    aria-controls={present ? menuId : undefined}
                    onClick={() => (open ? close(true) : openMenu('current'))}
                    onKeyDown={handleButtonKeyDown}
                    className={`${MAP_ICON_BUTTON} ${open ? MAP_ICON_BUTTON_OPEN : ''}`}
                >
                    {/* Phosphor Palette, bold, 18 px: the search icon's weight and size */}
                    <svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" width="18" height="18" fill="currentColor" viewBox="0 0 256 256">
                        <path d="M203.57,51A107.9,107.9,0,0,0,20,128c0,44.72,27.6,82.25,72,97.94A36,36,0,0,0,140,192a12,12,0,0,1,12-12h46.21a35.79,35.79,0,0,0,35.1-28A108.6,108.6,0,0,0,236,127.09,107.23,107.23,0,0,0,203.57,51Zm6.34,95.67a11.91,11.91,0,0,1-11.7,9.3H152a36,36,0,0,0-36,36,12,12,0,0,1-16,11.3c-16.65-5.88-30.65-15.76-40.48-28.56A76,76,0,0,1,44,128a84,84,0,0,1,83.13-84H128a84.35,84.35,0,0,1,84,83.29A84.72,84.72,0,0,1,209.91,146.71ZM144,76a16,16,0,1,1-16-16A16,16,0,0,1,144,76Zm-44,24A16,16,0,1,1,84,84,16,16,0,0,1,100,100Zm0,56a16,16,0,1,1-16-16A16,16,0,0,1,100,156Zm88-56a16,16,0,1,1-16-16A16,16,0,0,1,188,100Z" />
                    </svg>
                </button>
            </Tooltip>

            {present && (
                <div
                    id={menuId}
                    role="menu"
                    aria-label={LABEL}
                    // Out of reach while closing
                    inert={phase === 'exit'}
                    onKeyDown={handleMenuKeyDown}
                    onTransitionEnd={onTransitionEnd}
                    className={`${MAP_POPOVER} flex w-36 flex-col gap-0.5 p-1 ${POPOVER_MOTION.base} ${shown ? POPOVER_MOTION.shown : POPOVER_MOTION.hidden}`}
                >
                    {MAP_STYLES.map((style, i) => {
                        const selected = style.id === mapStyle;
                        return (
                            <button
                                key={style.id}
                                ref={el => { itemRefs.current[i] = el; }}
                                type="button"
                                role="menuitemradio"
                                aria-checked={selected}
                                // Arrow keys move the focus inside the menu; Tab leaves it
                                tabIndex={-1}
                                onClick={() => choose(style.id)}
                                className={`flex h-8 w-full items-center gap-2 rounded-lg px-2.5 text-left text-sm font-medium transition-colors ${navItemClass(selected)}`}
                            >
                                <svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" viewBox="0 0 256 256">
                                    {STYLE_ICONS[style.label]}
                                </svg>
                                {style.label}
                            </button>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
