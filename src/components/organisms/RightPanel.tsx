import type { FormEventHandler, ReactNode } from 'react';
import { DETAIL_PANEL_FILL, PANEL_FRAME } from '../atoms/glass';

interface RightPanelProps {
  isOpen?: boolean;
  /** id of the title heading; it names the panel for assistive technology */
  titleId: string;
  title: ReactNode;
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
}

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
 * Its width is PANEL_WIDTH.right in services/mapFocus.ts; keep them in step.
 */
export default function RightPanel({
  isOpen, titleId, title, onClose, closeLabel, label, onSubmit, footer, children, overlay, fullHeight = false,
}: RightPanelProps) {
  const content = (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
      {footer && <div className="shrink-0">{footer}</div>}
    </>
  );

  return (
    <aside
      aria-labelledby={label ? undefined : titleId}
      aria-label={label}
      className={`fixed right-3 ${fullHeight ? PANEL_HEIGHT.full : PANEL_HEIGHT.content} z-50 flex w-[338px] flex-col transition-transform duration-200 ${PANEL_FRAME} ${DETAIL_PANEL_FILL} ${isOpen ? 'translate-x-0' : 'invisible translate-x-[calc(100%+0.75rem)]'}`}
    >
      {/* Same size as the left panel's header (ProjectBackButton): its padding, plus the
          button's px-1.5 py-1 around 14 px semibold text; the 32 px close button's hit
          area overhangs by 2 px top and bottom so the header keeps that height */}
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-glass-rule px-2 pt-2 pb-1.5">
        <h3 id={titleId} className="min-w-0 break-words px-1.5 py-1 text-sm font-semibold text-ink">{title}</h3>
        <button
          type="button"
          onClick={onClose}
          aria-label={closeLabel}
          className="-my-0.5 flex size-8 shrink-0 items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-panel-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-edge"
        >
          <svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" viewBox="0 0 256 256"><path d="M205.66,194.34a8,8,0,0,1-11.32,11.32L128,139.31,61.66,205.66a8,8,0,0,1-11.32-11.32L116.69,128,50.34,61.66A8,8,0,0,1,61.66,50.34L128,116.69l66.34-66.35a8,8,0,0,1,11.32,11.32L139.31,128Z"></path></svg>
        </button>
      </header>
      {onSubmit
        ? <form onSubmit={onSubmit} className="flex min-h-0 flex-1 flex-col">{content}</form>
        : content}
      {overlay}
    </aside>
  );
}
