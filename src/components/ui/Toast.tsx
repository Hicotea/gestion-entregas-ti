import { useEffect, useState, type ReactNode } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  X,
} from 'lucide-react';
import { Button } from './Button';

export type ToastVariant = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

export interface ToastQueueItem {
  id: string | number;
  title: string;
  description?: string;
  variant?: ToastVariant;
  durationMs?: number;
  actionLabel?: string;
  onAction?: () => void;
}

const VARIANT_ICON: Record<ToastVariant, ReactNode> = {
  success: (
    <CheckCircle2
      size={18}
      style={{ color: 'var(--status-success-dot)' }}
      aria-hidden="true"
    />
  ),
  warning: (
    <AlertTriangle
      size={18}
      style={{ color: 'var(--status-warning-dot)' }}
      aria-hidden="true"
    />
  ),
  danger: (
    <AlertCircle
      size={18}
      style={{ color: 'var(--status-error-dot)' }}
      aria-hidden="true"
    />
  ),
  info: (
    <Info
      size={18}
      style={{ color: 'var(--status-info-dot)' }}
      aria-hidden="true"
    />
  ),
  neutral: (
    <Info
      size={18}
      style={{ color: 'var(--text-secondary)' }}
      aria-hidden="true"
    />
  ),
};

export interface ToastNotificationProps {
  item: ToastQueueItem;
  onDismiss: (id: string | number) => void;
}

export function ToastNotification({ item, onDismiss }: ToastNotificationProps) {
  const [paused, setPaused] = useState(false);
  const variant = item.variant ?? 'success';
  const duration = item.durationMs ?? (item.actionLabel ? 9000 : 4200);

  useEffect(() => {
    if (paused || duration <= 0) return;
    const timer = window.setTimeout(() => {
      onDismiss(item.id);
    }, duration);
    return () => window.clearTimeout(timer);
  }, [duration, item.id, onDismiss, paused]);

  return (
    <div
      role={variant === 'danger' ? 'alert' : 'status'}
      aria-live={variant === 'danger' ? 'assertive' : 'polite'}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className="ui-toast"
    >
      <span className="ui-toast__icon">{VARIANT_ICON[variant]}</span>
      <div className="ui-toast__content">
        <p className="ui-toast__title">{item.title}</p>
        {item.description && <p className="ui-toast__desc">{item.description}</p>}
        {item.actionLabel && item.onAction && (
          <div className="ui-toast__actions">
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                item.onAction?.();
                onDismiss(item.id);
              }}
            >
              {item.actionLabel}
            </Button>
          </div>
        )}
      </div>
      <button
        type="button"
        aria-label="Cerrar notificación"
        onClick={() => onDismiss(item.id)}
        className="ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm"
      >
        <X size={15} aria-hidden="true" />
      </button>
    </div>
  );
}

export interface ToastQueueProps {
  items: ToastQueueItem[];
  onDismiss: (id: string | number) => void;
}

export function ToastQueue({ items, onDismiss }: ToastQueueProps) {
  if (items.length === 0) return null;

  return (
    <div className="ui-toast-stack" aria-label="Notificaciones del sistema">
      {items.map((item) => (
        <ToastNotification key={item.id} item={item} onDismiss={onDismiss} />
      ))}
    </div>
  );
}
