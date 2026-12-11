import {
  useEffect,
  useId,
  useRef,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Trash2, X } from 'lucide-react';
import { Button } from './Button';

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

function useOverlayAccessibility(open: boolean, onClose: () => void) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;

    previousFocusRef.current = document.activeElement as HTMLElement | null;

    const timer = window.setTimeout(() => {
      const container = containerRef.current;
      if (!container) return;
      const focusables = container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
      if (focusables.length > 0) {
        focusables[0].focus();
      } else {
        container.focus();
      }
    }, 10);

    return () => {
      window.clearTimeout(timer);
      previousFocusRef.current?.focus?.();
    };
  }, [open]);

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      onClose();
      return;
    }

    if (event.key === 'Tab') {
      const container = containerRef.current;
      if (!container) return;
      const focusables = Array.from(
        container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
      );
      if (focusables.length === 0) {
        event.preventDefault();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement as HTMLElement | null;

      if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    }
  };

  return { containerRef, handleKeyDown };
}

/* ==========================================================================
   1. MODAL
   ========================================================================== */
export type ModalSize = 'sm' | 'md' | 'lg' | 'xl' | 'full';

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  icon?: ReactNode;
  size?: ModalSize;
  footer?: ReactNode;
  closeOnOverlayClick?: boolean;
  children: ReactNode;
}

export function Modal({
  open,
  onClose,
  title,
  description,
  icon,
  size = 'md',
  footer,
  closeOnOverlayClick = true,
  children,
}: ModalProps) {
  const titleId = useId();
  const descId = useId();
  const { containerRef, handleKeyDown } = useOverlayAccessibility(open, onClose);

  if (!open) return null;
  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="ui-overlay"
      onMouseDown={(e) => {
        if (closeOnOverlayClick && e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={containerRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        tabIndex={-1}
        onKeyDown={handleKeyDown}
        className={`ui-modal ui-modal--${size}`}
      >
        <div className="ui-modal__header">
          <div className="ui-modal__header-left">
            {icon && (
              <span className="ui-modal__icon" aria-hidden="true">
                {icon}
              </span>
            )}
            <div>
              <h2 id={titleId} className="ui-modal__title">
                {title}
              </h2>
              {description && (
                <p id={descId} className="ui-modal__desc">
                  {description}
                </p>
              )}
            </div>
          </div>
          <Button
            variant="ghost"
            size="sm"
            iconOnly
            aria-label="Cerrar ventana"
            onClick={onClose}
          >
            <X size={18} aria-hidden="true" />
          </Button>
        </div>

        <div className="ui-modal__body">{children}</div>

        {footer && <div className="ui-modal__footer">{footer}</div>}
      </div>
    </div>,
    document.body
  );
}

/* ==========================================================================
   2. DRAWER
   ========================================================================== */
export type DrawerSize = 'sm' | 'md' | 'lg';

export interface DrawerProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  icon?: ReactNode;
  side?: 'right' | 'left';
  size?: DrawerSize;
  footer?: ReactNode;
  closeOnOverlayClick?: boolean;
  children: ReactNode;
}

export function Drawer({
  open,
  onClose,
  title,
  description,
  icon,
  side = 'right',
  size = 'md',
  footer,
  closeOnOverlayClick = true,
  children,
}: DrawerProps) {
  const titleId = useId();
  const descId = useId();
  const { containerRef, handleKeyDown } = useOverlayAccessibility(open, onClose);

  if (!open) return null;
  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className={`ui-overlay ui-overlay--drawer-${side}`}
      onMouseDown={(e) => {
        if (closeOnOverlayClick && e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={containerRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        tabIndex={-1}
        onKeyDown={handleKeyDown}
        className={`ui-drawer ui-drawer--${size} ${side === 'left' ? 'ui-drawer--left' : ''}`.trim()}
      >
        <div className="ui-modal__header">
          <div className="ui-modal__header-left">
            {icon && (
              <span className="ui-modal__icon" aria-hidden="true">
                {icon}
              </span>
            )}
            <div>
              <h2 id={titleId} className="ui-modal__title">
                {title}
              </h2>
              {description && (
                <p id={descId} className="ui-modal__desc">
                  {description}
                </p>
              )}
            </div>
          </div>
          <Button
            variant="ghost"
            size="sm"
            iconOnly
            aria-label="Cerrar panel lateral"
            onClick={onClose}
          >
            <X size={18} aria-hidden="true" />
          </Button>
        </div>

        <div className="ui-modal__body">{children}</div>

        {footer && <div className="ui-modal__footer">{footer}</div>}
      </div>
    </div>,
    document.body
  );
}

/* ==========================================================================
   3. CONFIRM DIALOG (Acciones destructivas / críticas)
   ========================================================================== */
export interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: ReactNode;
  description: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'warning';
  loading?: boolean;
  children?: ReactNode;
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = 'Confirmar eliminación',
  cancelLabel = 'Cancelar',
  tone = 'danger',
  loading = false,
  children,
}: ConfirmDialogProps) {
  return (
    <Modal
      open={open}
      onClose={loading ? () => undefined : onClose}
      size="sm"
      title={title}
      icon={
        tone === 'danger' ? (
          <Trash2 size={18} style={{ color: 'var(--status-error-dot)' }} />
        ) : (
          <AlertTriangle size={18} style={{ color: 'var(--status-warning-dot)' }} />
        )
      }
      footer={
        <>
          <Button variant="secondary" size="md" disabled={loading} onClick={onClose}>
            {cancelLabel}
          </Button>
          <Button
            variant={tone === 'danger' ? 'danger' : 'primary'}
            size="md"
            loading={loading}
            onClick={onConfirm}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
        <p
          style={{
            margin: 0,
            fontSize: 'var(--text-body-size)',
            lineHeight: 'var(--text-body-line)',
            color: 'var(--text-secondary)',
          }}
        >
          {description}
        </p>
        {children}
      </div>
    </Modal>
  );
}
