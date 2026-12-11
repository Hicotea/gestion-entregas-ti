import type { ToastMessage } from '../data/types';
import { ToastQueue, type ToastVariant } from './ui/Toast';

interface ToastProps {
  toast: ToastMessage | null;
  onDismiss: () => void;
}

function resolveToastVariant(icon?: string): ToastVariant {
  switch (icon) {
    case 'error':
    case 'lock':
      return 'danger';
    case 'warning':
      return 'warning';
    case 'send':
    case 'picture_as_pdf':
    case 'info':
      return 'info';
    case 'delete':
      return 'neutral';
    case 'check_circle':
    default:
      return 'success';
  }
}

export function Toast({ toast, onDismiss }: ToastProps) {
  if (!toast) return null;

  return (
    <ToastQueue
      items={[
        {
          id: toast.id,
          title: toast.title || 'Acción realizada',
          description: toast.description || undefined,
          variant: resolveToastVariant(toast.icon),
          durationMs: 0,
          actionLabel: toast.actionLabel,
          onAction: toast.onAction,
        },
      ]}
      onDismiss={() => onDismiss()}
    />
  );
}

