import type { ReactNode } from 'react';
import { AlertTriangle, Inbox, Loader2, RotateCcw } from 'lucide-react';
import { Button } from './Button';

/* ==========================================================================
   1. SPINNER
   ========================================================================== */
export type SpinnerSize = 'xs' | 'sm' | 'md' | 'lg';

export interface SpinnerProps {
  size?: SpinnerSize;
  label?: string;
  className?: string;
}

const SPINNER_SIZES: Record<SpinnerSize, number> = {
  xs: 14,
  sm: 18,
  md: 24,
  lg: 32,
};

export function Spinner({ size = 'md', label, className = '' }: SpinnerProps) {
  return (
    <span
      role="status"
      aria-live="polite"
      className={`ui-spinner ${className}`.trim()}
    >
      <Loader2
        size={SPINNER_SIZES[size]}
        className="ui-spinner__svg"
        aria-hidden="true"
      />
      {label ? (
        <span style={{ fontSize: 'var(--text-small-size)', color: 'var(--text-secondary)' }}>
          {label}
        </span>
      ) : (
        <span className="sr-only">Cargando…</span>
      )}
    </span>
  );
}

/* ==========================================================================
   2. SKELETON & TABLE SKELETON
   ========================================================================== */
export interface SkeletonProps {
  variant?: 'text' | 'rect' | 'circle';
  width?: string | number;
  height?: string | number;
  className?: string;
}

export function Skeleton({
  variant = 'text',
  width = '100%',
  height,
  className = '',
}: SkeletonProps) {
  const resolvedHeight =
    height ??
    (variant === 'text'
      ? 'var(--space-4)'
      : variant === 'circle'
        ? 'var(--space-10)'
        : 'var(--space-12)');
  const resolvedWidth = variant === 'circle' && !width ? resolvedHeight : width;

  return (
    <span
      aria-hidden="true"
      className={`ui-skeleton ${variant === 'circle' ? 'ui-skeleton--circle' : ''} ${className}`.trim()}
      style={{
        width: typeof resolvedWidth === 'number' ? `${resolvedWidth}px` : resolvedWidth,
        height: typeof resolvedHeight === 'number' ? `${resolvedHeight}px` : resolvedHeight,
      }}
    />
  );
}

export interface TableSkeletonProps {
  rows?: number;
  columns?: number;
}

export function TableSkeleton({ rows = 5, columns = 5 }: TableSkeletonProps) {
  return (
    <div role="status" aria-label="Cargando registros de la tabla" style={{ padding: 'var(--space-4)' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
        {Array.from({ length: rows }).map((_, rIdx) => (
          <div
            key={rIdx}
            style={{
              display: 'grid',
              gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
              gap: 'var(--space-3)',
              alignItems: 'center',
            }}
          >
            {Array.from({ length: columns }).map((__, cIdx) => (
              <Skeleton
                key={cIdx}
                height="var(--space-5)"
                width={cIdx === 0 ? '85%' : cIdx === columns - 1 ? '60%' : '75%'}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

/* ==========================================================================
   3. EMPTY STATE
   ========================================================================== */
export interface EmptyStateProps {
  icon?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  secondaryAction?: ReactNode;
  compact?: boolean;
  className?: string;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  secondaryAction,
  compact = false,
  className = '',
}: EmptyStateProps) {
  return (
    <div className={`ui-empty ${compact ? 'ui-empty--compact' : ''} ${className}`.trim()}>
      <div className="ui-empty__icon" aria-hidden="true">
        {icon ?? <Inbox size={24} />}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-1)' }}>
        <h3 className="ui-empty__title">{title}</h3>
        {description && <p className="ui-empty__desc">{description}</p>}
      </div>
      {(action || secondaryAction) && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            justifyContent: 'center',
            gap: 'var(--space-2)',
            marginTop: 'var(--space-1)',
          }}
        >
          {action}
          {secondaryAction}
        </div>
      )}
    </div>
  );
}

/* ==========================================================================
   4. ERROR STATE
   ========================================================================== */
export interface ErrorStateProps {
  title?: ReactNode;
  description: ReactNode;
  errorCode?: string;
  onRetry?: () => void;
  retryLabel?: string;
  compact?: boolean;
  className?: string;
}

export function ErrorState({
  title = 'No se pudo completar la operación',
  description,
  errorCode,
  onRetry,
  retryLabel = 'Reintentar',
  compact = false,
  className = '',
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={`ui-error-state ${compact ? 'ui-error-state--compact' : ''} ${className}`.trim()}
    >
      <div className="ui-error-state__icon" aria-hidden="true">
        <AlertTriangle size={24} />
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-1)' }}>
        <h3 className="ui-error-state__title">{title}</h3>
        <p className="ui-error-state__desc">{description}</p>
        {errorCode && (
          <code
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: 'var(--text-mono-size)',
              color: 'var(--status-error-text)',
            }}
          >
            Código: {errorCode}
          </code>
        )}
      </div>
      {onRetry && (
        <Button
          variant="secondary"
          size="sm"
          leftIcon={<RotateCcw size={15} />}
          onClick={onRetry}
        >
          {retryLabel}
        </Button>
      )}
    </div>
  );
}
