import { useContext, useEffect, useId, useRef } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ModalHost } from './modalHost';

export type ModalProps = {
  isOpen: boolean;
  onClose: () => void;
  children: ReactNode;
  title?: string;
  /** Classes of the dialog box (default: the white card used by the project form) */
  panelClassName?: string;
  /** Classes of the title (default: large bold) */
  titleClassName?: string;
  /** The dialog's buttons, aligned right under one thin line */
  footer?: ReactNode;
  /** Opened from inside a right panel: covers only that panel (rounded like it), not the page */
  contained?: boolean;
  /** false: no × button (a question with its own way out, ConfirmDialog); Escape and the backdrop still close */
  closeButton?: boolean;
  /** Classes of the footer row (default: right-aligned under a thin line) */
  footerClassName?: string;
};

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * A modal dialog, rendered at the page root (a portal: an ancestor with a
 * transform or translate would otherwise trap a fixed overlay inside it), or,
 * `contained`, in the right panel it was opened from (ModalHost).
 * Escape closes it; focus moves into it (an element marked data-autofocus,
 * else the first focusable one), stays inside while it is open, and returns
 * to where it was when it closes.
 */
export default function Modal({
  isOpen, onClose, children, title, footer, contained = false, closeButton = true,
  footerClassName = 'flex justify-end gap-3 border-t border-line px-6 py-4',
  panelClassName = 'bg-white rounded-lg shadow-xl max-w-2xl',
  titleClassName = 'text-2xl font-bold',
}: ModalProps) {
  const titleId = useId();
  const panelHost = useContext(ModalHost);
  const host = contained && panelHost ? panelHost : document.body;
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const panel = panelRef.current;
    const target = panel?.querySelector<HTMLElement>('[data-autofocus]') ?? panel?.querySelector<HTMLElement>(FOCUSABLE);
    target?.focus();
    return () => previous?.focus();
  }, [isOpen]);

  if (!isOpen) return null;

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onClose();
      return;
    }
    if (e.key !== 'Tab') return;
    // Keep Tab / Shift+Tab inside the dialog
    const focusables = [...(panelRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])];
    if (focusables.length === 0) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  return createPortal(
    // In a panel: over its border too (-inset-px) and with its rounded corners
    <div className={`${host === document.body ? 'fixed inset-0 z-[2000]' : 'absolute -inset-px z-[100] rounded-[inherit]'} flex items-center justify-center`} onKeyDown={handleKeyDown}>
      {/* Backdrop */}
      <div className="absolute inset-0 rounded-[inherit] bg-black/30" aria-hidden="true" onClick={onClose} />

      {/* Dialog */}
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        className={`relative w-full mx-4 ${host === document.body ? 'max-h-[90vh]' : 'max-h-[calc(100%-2rem)]'} overflow-y-auto ${panelClassName}`}
      >
        {title && (
          <div className="flex items-center justify-between px-6 pt-5">
            <h2 id={titleId} className={titleClassName}>{title}</h2>
            {closeButton && <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="rounded p-1 text-ink-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" fill="currentColor" viewBox="0 0 256 256" aria-hidden="true"><path d="M205.66,194.34a8,8,0,0,1-11.32,11.32L128,139.31,61.66,205.66a8,8,0,0,1-11.32-11.32L116.69,128,50.34,61.66A8,8,0,0,1,61.66,50.34L128,116.69l66.34-66.35a8,8,0,0,1,11.32,11.32L139.31,128Z"></path></svg>
            </button>}
          </div>
        )}

        {/* Body */}
        <div className={title ? 'px-6 pt-3 pb-6' : 'p-6'}>
          {children}
        </div>

        {footer && <div className={footerClassName}>{footer}</div>}
      </div>
    </div>,
    host,
  );
}
