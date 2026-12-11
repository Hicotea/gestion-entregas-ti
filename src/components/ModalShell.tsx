import { type FormEvent, type ReactNode, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { registerActiveModal } from './modalManager';

export interface ModalShellProps {
  titleId: string;
  icon: string;
  title: string;
  subtitle?: string;
  onClose: () => void;
  disableClose?: boolean;
  onSubmit?: (event: FormEvent<HTMLFormElement>) => void;
  bodyClassName?: string;
  footer?: ReactNode;
  children: ReactNode;
}

export const MODAL_PRIMARY_BUTTON_CLASS =
  'h-10 px-5 rounded-lg bg-brand-green text-brand-black hover:bg-brand-green-dark border border-brand-green-dark/30 font-title-sm text-title-sm font-bold shadow-sm transition-all focus:outline-none focus:ring-2 focus:ring-brand-green-dark focus:ring-offset-2 disabled:opacity-60';

export const MODAL_SECONDARY_BUTTON_CLASS =
  'h-10 px-4 rounded-lg bg-surface-container text-brand-black hover:bg-surface-container-high border border-outline-variant/30 font-title-sm text-title-sm transition-colors focus:outline-none focus:ring-2 focus:ring-brand-green-dark';

export function ModalShell({
  titleId,
  icon,
  title,
  subtitle,
  onClose,
  disableClose = false,
  onSubmit,
  bodyClassName = 'p-4 sm:p-6 flex flex-col gap-5 flex-1 overflow-y-auto min-h-0',
  footer,
  children,
}: ModalShellProps) {
  useEffect(() => {
    return registerActiveModal(titleId, onClose, 50, !disableClose);
  }, [titleId, onClose, disableClose]);

  if (typeof document === 'undefined') return null;

  const content = (
    <>
      <div className={bodyClassName}>{children}</div>
      {footer && (
        <div className="px-6 py-4 bg-surface-container-low border-t border-surface-container flex items-center justify-end gap-2 shrink-0">
          {footer}
        </div>
      )}
    </>
  );

  return createPortal(
    <div
      className="ui-modal-portal"
      onMouseDown={(e) => {
        if (!disableClose && e.target === e.currentTarget) {
          onClose();
        }
      }}
      onClick={(e) => {
        if (!disableClose && e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className="ui-modal-portal__backdrop"
        onClick={(e) => {
          if (!disableClose && e.target === e.currentTarget) {
            onClose();
          }
        }}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="ui-modal-card max-w-3xl"
        onClick={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 bg-surface-container-low border-b border-surface-container flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-brand-green-50 text-brand-green-action border border-brand-green-dark/20 flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[20px]">
                {icon}
              </span>
            </div>
            <div className="min-w-0">
              <h3
                id={titleId}
                className="font-headline-sm text-headline-sm text-brand-black font-bold truncate"
              >
                {title}
              </h3>
              {subtitle && (
                <p className="font-body-sm text-body-sm text-on-surface-variant truncate">
                  {subtitle}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            disabled={disableClose}
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-outline hover:bg-surface-container shrink-0"
            aria-label="Cerrar"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        {onSubmit ? (
          <form
            onSubmit={onSubmit}
            className="flex flex-col flex-1 min-h-0 overflow-hidden"
          >
            {content}
          </form>
        ) : (
          <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
            {content}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
