import {
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';
import { Button } from './Button';

/* ==========================================================================
   1. TABS
   ========================================================================== */
export interface TabItem {
  id: string;
  label: ReactNode;
  icon?: ReactNode;
  count?: number;
  disabled?: boolean;
}

export interface TabsProps {
  tabs: TabItem[];
  activeId: string;
  onChange: (id: string) => void;
  variant?: 'underline' | 'segmented';
  ariaLabel?: string;
  className?: string;
}

export function Tabs({
  tabs,
  activeId,
  onChange,
  variant = 'underline',
  ariaLabel = 'Secciones',
  className = '',
}: TabsProps) {
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const enabledIndices = tabs
      .map((t, i) => (!t.disabled ? i : -1))
      .filter((i) => i >= 0);
    if (enabledIndices.length === 0) return;

    const currentPos = enabledIndices.indexOf(index);
    let nextIndex: number | null = null;

    if (event.key === 'ArrowRight') {
      event.preventDefault();
      nextIndex = enabledIndices[(currentPos + 1) % enabledIndices.length];
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      nextIndex =
        enabledIndices[(currentPos - 1 + enabledIndices.length) % enabledIndices.length];
    } else if (event.key === 'Home') {
      event.preventDefault();
      nextIndex = enabledIndices[0];
    } else if (event.key === 'End') {
      event.preventDefault();
      nextIndex = enabledIndices[enabledIndices.length - 1];
    }

    if (nextIndex !== null) {
      const targetTab = tabs[nextIndex];
      if (targetTab) {
        onChange(targetTab.id);
        tabRefs.current[nextIndex]?.focus();
      }
    }
  };

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`ui-tabs--${variant} ${className}`.trim()}
    >
      {tabs.map((tab, idx) => {
        const isSelected = tab.id === activeId;
        return (
          <button
            key={tab.id}
            ref={(el) => {
              tabRefs.current[idx] = el;
            }}
            type="button"
            role="tab"
            aria-selected={isSelected}
            disabled={tab.disabled}
            tabIndex={isSelected ? 0 : -1}
            onClick={() => !tab.disabled && onChange(tab.id)}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            className={`ui-tab--${variant}`}
          >
            {tab.icon && <span aria-hidden="true">{tab.icon}</span>}
            <span>{tab.label}</span>
            {typeof tab.count === 'number' && (
              <span className="ui-tab__count">{tab.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/* ==========================================================================
   2. TOOLTIP
   ========================================================================== */
export interface TooltipProps {
  content: ReactNode;
  position?: 'top' | 'bottom';
  children: ReactNode;
}

export function Tooltip({ content, position = 'top', children }: TooltipProps) {
  const [visible, setVisible] = useState(false);
  const tooltipId = useId();

  return (
    <span
      className="ui-tooltip-wrap"
      onMouseEnter={() => setVisible(true)}
      onMouseLeave={() => setVisible(false)}
      onFocus={() => setVisible(true)}
      onBlur={() => setVisible(false)}
      aria-describedby={visible ? tooltipId : undefined}
    >
      {children}
      {visible && content && (
        <span
          id={tooltipId}
          role="tooltip"
          className={`ui-tooltip ui-tooltip--${position}`}
        >
          {content}
        </span>
      )}
    </span>
  );
}

/* ==========================================================================
   3. AVATAR (Iniciales deterministas — R3c)
   ========================================================================== */
export type AvatarSize = 'xs' | 'sm' | 'md' | 'lg';
export type AvatarTone = 'brand' | 'tint' | 'charcoal' | 'neutral';

export interface AvatarProps {
  /** Nombre completo o correo UPN para calcular las iniciales */
  name: string;
  /** Iniciales explícitas opcionales (máx. 2 caracteres) */
  initials?: string;
  size?: AvatarSize;
  tone?: AvatarTone;
  title?: string;
  className?: string;
}

function obtenerIniciales(nombre: string): string {
  const limpio = (nombre || '').trim();
  if (!limpio) return 'ED';
  const base = limpio.includes('@') ? limpio.split('@')[0].replace(/[._-]+/g, ' ') : limpio;
  const partes = base.split(/\s+/).filter(Boolean);
  if (partes.length === 1) {
    return partes[0].slice(0, 2).toUpperCase();
  }
  return `${partes[0][0] ?? ''}${partes[partes.length - 1][0] ?? ''}`.toUpperCase();
}

export function Avatar({
  name,
  initials,
  size = 'md',
  tone = 'tint',
  title,
  className = '',
}: AvatarProps) {
  const text = (initials ?? obtenerIniciales(name)).slice(0, 2);

  return (
    <span
      role="img"
      aria-label={title ?? name}
      title={title ?? name}
      className={`ui-avatar ui-avatar--${size} ui-avatar--${tone} ${className}`.trim()}
    >
      {text}
    </span>
  );
}

/* ==========================================================================
   4. BREADCRUMB
   ========================================================================== */
export interface BreadcrumbItem {
  label: ReactNode;
  onClick?: () => void;
  current?: boolean;
}

export interface BreadcrumbProps {
  items: BreadcrumbItem[];
  ariaLabel?: string;
  className?: string;
}

export function Breadcrumb({
  items,
  ariaLabel = 'Ruta de navegación',
  className = '',
}: BreadcrumbProps) {
  return (
    <nav aria-label={ariaLabel} className={className}>
      <ol className="ui-breadcrumb">
        {items.map((item, idx) => {
          const isLast = idx === items.length - 1 || Boolean(item.current);
          return (
            <li key={idx} className="ui-breadcrumb__item">
              {idx > 0 && (
                <ChevronRight
                  size={13}
                  aria-hidden="true"
                  style={{ color: 'var(--text-muted)' }}
                />
              )}
              {isLast || !item.onClick ? (
                <span
                  aria-current={isLast ? 'page' : undefined}
                  className={isLast ? 'ui-breadcrumb__current' : undefined}
                >
                  {item.label}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={item.onClick}
                  className="ui-breadcrumb__link"
                >
                  {item.label}
                </button>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/* ==========================================================================
   5. PAGINATION
   ========================================================================== */
export interface PaginationProps {
  page: number;
  pageSize: number;
  totalItems: number;
  pageSizeOptions?: number[];
  onPageChange: (page: number) => void;
  onPageSizeChange?: (pageSize: number) => void;
  className?: string;
}

export function Pagination({
  page,
  pageSize,
  totalItems,
  pageSizeOptions = [10, 25, 50, 100],
  onPageChange,
  onPageSizeChange,
  className = '',
}: PaginationProps) {
  const totalPages = Math.max(1, Math.ceil(totalItems / Math.max(1, pageSize)));
  const currentPage = Math.min(Math.max(1, page), totalPages);
  const startItem = totalItems === 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const endItem = Math.min(totalItems, currentPage * pageSize);

  return (
    <div
      role="navigation"
      aria-label="Paginación de registros"
      className={`ui-pagination ${className}`.trim()}
    >
      <div className="flex items-center gap-3 flex-wrap">
        <span>
          Mostrando{' '}
          <strong style={{ color: 'var(--text-primary)', fontFamily: 'var(--font-mono)' }}>
            {startItem}–{endItem}
          </strong>{' '}
          de{' '}
          <strong style={{ color: 'var(--text-primary)', fontFamily: 'var(--font-mono)' }}>
            {totalItems}
          </strong>
        </span>

        {onPageSizeChange && (
          <label className="inline-flex items-center gap-1.5">
            <span>Filas:</span>
            <select
              aria-label="Filas por página"
              value={pageSize}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
              className="ui-select ui-select--sm"
              style={{ width: 'auto', paddingRight: 'var(--space-6)' }}
            >
              {pageSizeOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      <div className="ui-pagination__controls">
        <Button
          variant="secondary"
          size="sm"
          iconOnly
          aria-label="Primera página"
          disabled={currentPage <= 1}
          onClick={() => onPageChange(1)}
        >
          <ChevronsLeft size={15} aria-hidden="true" />
        </Button>
        <Button
          variant="secondary"
          size="sm"
          iconOnly
          aria-label="Página anterior"
          disabled={currentPage <= 1}
          onClick={() => onPageChange(currentPage - 1)}
        >
          <ChevronLeft size={15} aria-hidden="true" />
        </Button>
        <span
          style={{
            padding: '0 var(--space-2-5)',
            fontFamily: 'var(--font-mono)',
            fontSize: 'var(--text-mono-size)',
            color: 'var(--text-primary)',
          }}
        >
          {currentPage} / {totalPages}
        </span>
        <Button
          variant="secondary"
          size="sm"
          iconOnly
          aria-label="Página siguiente"
          disabled={currentPage >= totalPages}
          onClick={() => onPageChange(currentPage + 1)}
        >
          <ChevronRight size={15} aria-hidden="true" />
        </Button>
        <Button
          variant="secondary"
          size="sm"
          iconOnly
          aria-label="Última página"
          disabled={currentPage >= totalPages}
          onClick={() => onPageChange(totalPages)}
        >
          <ChevronsRight size={15} aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}
