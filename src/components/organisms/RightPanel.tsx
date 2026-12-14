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
}

/**
 * The shell of every right-hand panel (stop, route, calendar and trip details,
 * station planner): position and size (12 px from the screen edges), the whiter
 * frosted glass, the header with title and close button over a full-width
 * divider, a scrolling body and an optional fixed footer. The panels supply
 * only their content, so their look cannot drift apart.
 *
 * Its width is PANEL_WIDTH.right in services/mapFocus.ts; keep them in step.
 */
export default function RightPanel({
  isOpen, titleId, title, onClose, closeLabel, label, onSubmit, footer, children, overlay,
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
      className={`fixed right-3 top-3 bottom-3 z-50 flex w-[338px] flex-col transition-transform duration-200 ${PANEL_FRAME} ${DETAIL_PANEL_FILL} ${isOpen ? 'translate-x-0' : 'invisible translate-x-[calc(100%+0.75rem)]'}`}
    >
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-glass-rule p-4">
        <h3 id={titleId} className="min-w-0 break-words text-xl font-semibold">{title}</h3>
        <button
          type="button"
          onClick={onClose}
          aria-label={closeLabel}
          className="shrink-0 rounded text-ink-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700"
        >
          <svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" width="20" height="20" fill="currentColor" viewBox="0 0 256 256"><path d="M205.66,194.34a8,8,0,0,1-11.32,11.32L128,139.31,61.66,205.66a8,8,0,0,1-11.32-11.32L116.69,128,50.34,61.66A8,8,0,0,1,61.66,50.34L128,116.69l66.34-66.35a8,8,0,0,1,11.32,11.32L139.31,128Z"></path></svg>
        </button>
      </header>
      {onSubmit
        ? <form onSubmit={onSubmit} className="flex min-h-0 flex-1 flex-col">{content}</form>
        : content}
      {overlay}
    </aside>
  );
}
