import type { ReactNode } from 'react';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import type { BadgeTone } from './StatusBadge';

export interface KpiTrend {
  value: string;
  direction: 'up' | 'down' | 'neutral';
  label?: string;
}

export interface KpiCardProps {
  /** Etiqueta descriptiva superior */
  label: string;
  /** Valor numérico o texto principal (usa tabular-nums) */
  value: ReactNode;
  /** Ícono de `lucide-react` */
  icon?: ReactNode;
  /** Tono semántico para el contenedor del ícono */
  tone?: BadgeTone;
  /** Indicador de tendencia opcional */
  trend?: KpiTrend;
  /** Subtítulo o metadato inferior */
  subtitle?: ReactNode;
  /** Porcentaje de progreso (0 a 100) para barra inferior opcional */
  progress?: number;
  /** Estado activo cuando la tarjeta funciona como filtro interactivo */
  active?: boolean;
  /** Callback al hacer clic cuando funciona como filtro */
  onClick?: () => void;
  className?: string;
}

export function KpiCard({
  label,
  value,
  icon,
  tone = 'brand',
  trend,
  subtitle,
  progress,
  active = false,
  onClick,
  className = '',
}: KpiCardProps) {
  const isClickable = Boolean(onClick);
  const classes = [
    'ui-kpi',
    isClickable ? 'ui-kpi--clickable' : '',
    active ? 'ui-kpi--active' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  const content = (
    <>
      <div className="ui-kpi__top">
        <span className="ui-kpi__label">{label}</span>
        {icon && (
          <span
            className={`ui-kpi__icon ui-kpi__icon--${tone}`}
            aria-hidden="true"
          >
            {icon}
          </span>
        )}
      </div>

      <div className="ui-kpi__value-row">
        <span className="ui-kpi__value">{value}</span>
        {trend && (
          <span
            className={`ui-badge ui-badge--sm ui-badge--${
              trend.direction === 'up'
                ? 'success'
                : trend.direction === 'down'
                  ? 'danger'
                  : 'neutral'
            }`}
          >
            {trend.direction === 'up' && <ArrowUpRight size={12} aria-hidden="true" />}
            {trend.direction === 'down' && <ArrowDownRight size={12} aria-hidden="true" />}
            {trend.direction === 'neutral' && <Minus size={12} aria-hidden="true" />}
            <span>{trend.value}</span>
          </span>
        )}
      </div>

      {typeof progress === 'number' && (
        <div
          className="ui-kpi__progress"
          role="progressbar"
          aria-valuenow={Math.round(progress)}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={label}
        >
          <div
            className="ui-kpi__progress-bar"
            style={{ width: `${Math.min(100, Math.max(0, progress))}%` }}
          />
        </div>
      )}

      {(subtitle || trend?.label) && (
        <div className="ui-kpi__footer">
          <span>{subtitle ?? trend?.label}</span>
        </div>
      )}
    </>
  );

  if (isClickable) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-pressed={active}
        className={classes}
      >
        {content}
      </button>
    );
  }

  return <div className={classes}>{content}</div>;
}
