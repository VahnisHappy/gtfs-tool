import { useEffect, useRef, useState } from 'react';
import type { FormEventHandler, ReactNode } from 'react';
import Tooltip from '../atoms/Tooltip';
import { ModalHost } from '../atoms/modalHost';
import { rightPanelBottom } from '../../services/rightPanelBounds';
import { usePresence } from '../../hooks/usePresence';
import { DETAIL_PANEL_FILL, PANEL_FRAME } from '../../theme/styles';

interface RightPanelProps {
  isOpen?: boolean;
  /** id of the title heading; it names the panel for assistive technology */
  titleId: string;
  /** Shown on one line; a long title is cut with an ellipsis and shown in full in a tooltip */
  title: string;
  onClose: () => void;
  /** Accessible name of the close (X) button, e.g. "Close stop panel" */
  closeLabel: string;
  /** Accessible name of the panel, when it should differ from the visible title */
  label?: string;
  /** Wraps body and footer in a <form> with this submit handler */
  onSubmit?: FormEventHandler<HTMLFormElement>;
  /** Fixed at the bottom, below the scrolling body (action buttons, save errors) */
  footer?: ReactNode;
  /** The scrolling body */
  children: ReactNode;
  /** Outside body and form, e.g. dialogs */
  overlay?: ReactNode;
  /**
   * Always the full screen height (the planner, so it keeps its size between
   * steps). Otherwise the panel is as tall as its content, up to the screen
   * height; beyond that only the body scrolls.
   */
  fullHeight?: boolean;
  /** A "zoom to" button left of the close button, e.g. { label: 'zoom to stop', onZoom } */
  zoomTo?: { label: string, onZoom: () => void };
}

/** Slide in and out over 200 ms; the exit falls back to this timeout when no transitionend comes */
const SLIDE_TIMEOUT_MS = 300;

/** What a closing panel keeps showing while it slides out */
type PanelContent = { title: string, children: ReactNode, footer?: ReactNode, zoomTo?: RightPanelProps['zoomTo'] };

const headerButton = 'flex size-8 shrink-0 items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-panel-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus';

/** 12 px from the top, right and bottom screen edges */
const PANEL_HEIGHT = {
  full: 'top-3 bottom-3',
  content: 'top-3 h-auto max-h-[calc(100vh-1.5rem)]',
} as const;

/**
 * The shell of every right-hand panel (stop, route, calendar and trip details,
 * station planner): position and size (12 px from the screen edges; as tall as
 * the content, or the full height with fullHeight), the whiter frosted glass,
 * the header with title and close button over a full-width divider (sized like
 * the left panel's "← project" header), a body that scrolls when the panel is
 * at its maximum height, and an optional footer that stays visible. The panels supply
 * only their content, so their look cannot drift apart.
 *
 * Closing slides it out the way it came in (reversed if it reopens meanwhile),
 * showing the content it had when it closed, since the panels clear their
 * selection at once; switching from one item to another just swaps the content.
 *
 * Its width is PANEL_WIDTH.right in services/mapFocus.ts; keep them in step.
 */
export default function RightPanel({
  isOpen, titleId, title, onClose, closeLabel, label, onSubmit, footer, children, overlay, fullHeight = false, zoomTo,
}: RightPanelProps) {
  const { phase, shown, onTransitionEnd } = usePresence(!!isOpen, SLIDE_TIMEOUT_MS);
  // Keep the last open content for the slide-out (updated during render while open;
  // dialogs in `overlay` stay live, so one closing with the panel isn't held open)
  const [kept, setKept] = useState<PanelContent>({ title, children, footer, zoomTo });
  if (isOpen && (kept.title !== title || kept.children !== children || kept.footer !== footer || kept.zoomTo !== zoomTo)) {
    setKept({ title, children, footer, zoomTo });
  }
  const view: PanelContent = isOpen ? { title, children, footer, zoomTo } : kept;

  // The full title shows in a tooltip only when it is cut off (measured on hover / focus)
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [titleCut, setTitleCut] = useState(false);
  const measureTitle = () => {
    const el = titleRef.current;
    setTitleCut(!!el && el.scrollWidth > el.clientWidth);
  };
  // While open, report the panel's bottom edge (it changes with its content and the window
  // height), so the bottom-right map controls move aside only when the panel reaches them
  const panelRef = useRef<HTMLElement>(null);
  // Dialogs opened inside cover only this panel (Modal `contained`)
  const [modalHost, setModalHost] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const panel = panelRef.current;
    if (!isOpen || !panel) return;
    const report = () => rightPanelBottom.set(Math.round(panel.getBoundingClientRect().bottom));
    const observer = new ResizeObserver(report);
    observer.observe(panel);
    window.addEventListener('resize', report);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', report);
      rightPanelBottom.set(null);
    };
  }, [isOpen]);

  const content = (
    <>
      {/* Starts at its content height (flex-auto); once the panel reaches its maximum height
          it shrinks (min-h-0) and scrolls, while header and footer keep their size */}
      <div className="min-h-0 flex-auto overflow-y-auto">{view.children}</div>
      {view.footer && <div className="shrink-0">{view.footer}</div>}
    </>
  );

  return (
    <ModalHost.Provider value={modalHost}>
    <aside
      ref={el => { panelRef.current = el; setModalHost(el); }}
      // While open: a selected stop under it is panned out (revealMarker.ts)
      data-covers-map={isOpen ? 'panel' : undefined}
      aria-labelledby={label ? undefined : titleId}
      aria-label={label}
      // Out of reach while sliding out; hidden only once it is out of view
      inert={phase === 'exit' || phase === 'hidden'}
      onTransitionEnd={onTransitionEnd}
      className={`fixed right-3 ${fullHeight ? PANEL_HEIGHT.full : PANEL_HEIGHT.content} z-50 flex w-[338px] flex-col transition-transform duration-200 ease-out motion-reduce:transition-none ${PANEL_FRAME} ${DETAIL_PANEL_FILL} ${shown ? 'translate-x-0' : 'translate-x-[calc(100%+0.75rem)]'} ${phase === 'hidden' ? 'invisible' : ''}`}
    >
      {/* Same size as the left panel's header (ProjectBackButton): its padding, plus the
          button's px-1.5 py-1 around 14 px semibold text; the 32 px close button's hit
          area overhangs by 2 px top and bottom so the header keeps that height */}
      <header className="flex shrink-0 items-center gap-1 border-b border-line px-2 pt-2 pb-1.5">
        <Tooltip id={`${titleId}-full`} text={view.title} show={titleCut} className="mr-auto min-w-0 max-w-full">
          {/* Focusable only when cut off, so keyboard users can reach the full title */}
          <h3
            id={titleId}
            ref={titleRef}
            tabIndex={titleCut ? 0 : undefined}
            onMouseEnter={measureTitle}
            onFocus={measureTitle}
            aria-describedby={titleCut ? `${titleId}-full` : undefined}
            className="min-w-0 truncate rounded-md px-1.5 py-1 text-sm font-semibold text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            {view.title}
          </h3>
        </Tooltip>
        {view.zoomTo && (
          <Tooltip id={`${titleId}-zoom`} text={view.zoomTo.label} placement="below-end" className="-my-0.5 shrink-0">
            <button type="button" onClick={view.zoomTo.onZoom} aria-label={view.zoomTo.label} className={headerButton}>
              {/* Phosphor "Crosshair" */}
              <svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" viewBox="0 0 256 256"><path d="M232,120h-8.34A96.14,96.14,0,0,0,136,32.34V24a8,8,0,0,0-16,0v8.34A96.14,96.14,0,0,0,32.34,120H24a8,8,0,0,0,0,16h8.34A96.14,96.14,0,0,0,120,223.66V232a8,8,0,0,0,16,0v-8.34A96.14,96.14,0,0,0,223.66,136H232a8,8,0,0,0,0-16Zm-96,87.6V200a8,8,0,0,0-16,0v7.6A80.15,80.15,0,0,1,48.4,136H56a8,8,0,0,0,0-16H48.4A80.15,80.15,0,0,1,120,48.4V56a8,8,0,0,0,16,0V48.4A80.15,80.15,0,0,1,207.6,120H200a8,8,0,0,0,0,16h7.6A80.15,80.15,0,0,1,136,207.6ZM128,88a40,40,0,1,0,40,40A40,40,0,0,0,128,88Zm0,64a24,24,0,1,1,24-24A24,24,0,0,1,128,152Z"></path></svg>
            </button>
          </Tooltip>
        )}
        <button
          type="button"
          onClick={onClose}
          aria-label={closeLabel}
          className={`-my-0.5 ${headerButton}`}
        >
          <svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" viewBox="0 0 256 256"><path d="M205.66,194.34a8,8,0,0,1-11.32,11.32L128,139.31,61.66,205.66a8,8,0,0,1-11.32-11.32L116.69,128,50.34,61.66A8,8,0,0,1,61.66,50.34L128,116.69l66.34-66.35a8,8,0,0,1,11.32,11.32L139.31,128Z"></path></svg>
        </button>
      </header>
      {onSubmit
        ? <form onSubmit={onSubmit} className="flex min-h-0 flex-auto flex-col">{content}</form>
        : content}
      {overlay}
    </aside>
    </ModalHost.Provider>
  );
}
