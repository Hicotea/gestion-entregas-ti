import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { Check, ChevronDown, Plus, Search, X } from 'lucide-react';

export interface ComboboxOption {
  value: string;
  label: string;
  /** Metadato secundario (ej. serial, placa, correo UPN o stock disponible) */
  meta?: string;
  /** Subtítulo opcional (ej. cargo, marca o centro operativo) */
  subtitle?: string;
  disabled?: boolean;
}

export interface ComboboxProps {
  /** Valor seleccionado actualmente */
  value: string;
  /** Callback al seleccionar una opción */
  onChange: (value: string, option?: ComboboxOption) => void;
  /** Lista de opciones disponibles */
  options: ComboboxOption[];
  placeholder?: string;
  disabled?: boolean;
  invalid?: boolean;
  /** Usa fuente monoespaciada en el input (útil para buscar seriales) */
  mono?: boolean;
  /** Permite crear un valor nuevo cuando no existe coincidencia exacta */
  creatable?: boolean;
  onCreateOption?: (inputValue: string) => void;
  createLabel?: (inputValue: string) => string;
  emptyMessage?: string;
  id?: string;
  ariaLabel?: string;
  ariaDescribedBy?: string;
  leftIcon?: ReactNode;
}

export function Combobox({
  value,
  onChange,
  options,
  placeholder = 'Buscar o seleccionar…',
  disabled = false,
  invalid = false,
  mono = false,
  creatable = false,
  onCreateOption,
  createLabel = (val) => `Crear "${val}"`,
  emptyMessage = 'Sin resultados coincidentes',
  id,
  ariaLabel,
  ariaDescribedBy,
  leftIcon,
}: ComboboxProps) {
  const autoId = useId();
  const inputId = id ?? `cbx-${autoId}`;
  const listboxId = `${inputId}-listbox`;

  const selectedOption = useMemo(
    () => options.find((o) => o.value === value),
    [options, value]
  );

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        opt.value.toLowerCase().includes(q) ||
        (opt.meta && opt.meta.toLowerCase().includes(q)) ||
        (opt.subtitle && opt.subtitle.toLowerCase().includes(q))
    );
  }, [options, query]);

  const canCreate = useMemo(() => {
    if (!creatable || !onCreateOption) return false;
    const trimmed = query.trim();
    if (!trimmed) return false;
    return !options.some(
      (o) =>
        o.label.toLowerCase() === trimmed.toLowerCase() ||
        o.value.toLowerCase() === trimmed.toLowerCase()
    );
  }, [creatable, onCreateOption, options, query]);

  useEffect(() => {
    const handleOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
        setQuery('');
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const handleSelect = (opt: ComboboxOption) => {
    if (opt.disabled) return;
    onChange(opt.value, opt);
    setOpen(false);
    setQuery('');
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (disabled) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (!open) {
        setOpen(true);
        setActiveIndex(0);
      } else if (filtered.length > 0) {
        setActiveIndex((prev) => (prev + 1) % filtered.length);
      }
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) {
        setOpen(true);
        setActiveIndex(Math.max(0, filtered.length - 1));
      } else if (filtered.length > 0) {
        setActiveIndex((prev) => (prev - 1 + filtered.length) % filtered.length);
      }
    } else if (event.key === 'Home' && open && filtered.length > 0) {
      event.preventDefault();
      setActiveIndex(0);
    } else if (event.key === 'End' && open && filtered.length > 0) {
      event.preventDefault();
      setActiveIndex(filtered.length - 1);
    } else if (event.key === 'Enter' && open) {
      event.preventDefault();
      const current = filtered[activeIndex];
      if (current && !current.disabled) {
        handleSelect(current);
      } else if (canCreate && onCreateOption) {
        const trimmed = query.trim();
        onCreateOption(trimmed);
        setOpen(false);
        setQuery('');
      }
    } else if (event.key === 'Escape' && open) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      setQuery('');
    }
  };

  const displayValue = open ? query : selectedOption?.label ?? value;
  const activeOptionId =
    open && filtered[activeIndex] ? `${listboxId}-opt-${activeIndex}` : undefined;

  return (
    <div ref={containerRef} className="ui-combobox">
      <div className="ui-control-wrap">
        <span className="ui-control-icon-left" aria-hidden="true">
          {leftIcon ?? <Search size={15} />}
        </span>
        <input
          ref={inputRef}
          id={inputId}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-activedescendant={activeOptionId}
          aria-invalid={invalid || undefined}
          aria-label={ariaLabel}
          aria-describedby={ariaDescribedBy}
          disabled={disabled}
          placeholder={placeholder}
          value={displayValue}
          onFocus={() => {
            if (!disabled) {
              setOpen(true);
              setActiveIndex(0);
            }
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
            setActiveIndex(0);
          }}
          onKeyDown={handleKeyDown}
          className={[
            'ui-input',
            'ui-input--md',
            'ui-input--with-left-icon',
            'ui-input--with-right-slot',
            mono ? 'ui-input--mono' : '',
            invalid ? 'ui-input--invalid' : '',
          ]
            .filter(Boolean)
            .join(' ')}
        />
        <span className="ui-control-slot-right">
          {value && !disabled && (
            <button
              type="button"
              aria-label="Limpiar selección"
              onClick={() => {
                onChange('');
                setQuery('');
                inputRef.current?.focus();
              }}
              className="ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm"
              style={{ width: 'var(--space-6)', height: 'var(--space-6)' }}
            >
              <X size={13} aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            tabIndex={-1}
            aria-label={open ? 'Cerrar opciones' : 'Abrir opciones'}
            disabled={disabled}
            onClick={() => {
              if (!disabled) {
                setOpen((prev) => !prev);
                inputRef.current?.focus();
              }
            }}
            className="ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm"
            style={{ width: 'var(--space-6)', height: 'var(--space-6)' }}
          >
            <ChevronDown size={15} aria-hidden="true" />
          </button>
        </span>
      </div>

      {open && (
        <ul id={listboxId} role="listbox" className="ui-combobox__listbox">
          {filtered.length === 0 ? (
            <li role="presentation" className="ui-combobox__empty">
              {emptyMessage}
            </li>
          ) : (
            filtered.map((opt, idx) => {
              const isSelected = opt.value === value;
              const isActive = idx === activeIndex;
              return (
                <li
                  key={opt.value}
                  id={`${listboxId}-opt-${idx}`}
                  role="option"
                  aria-selected={isSelected}
                  aria-disabled={opt.disabled || undefined}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    handleSelect(opt);
                  }}
                  className={[
                    'ui-combobox__option',
                    isActive ? 'ui-combobox__option--active' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate">{opt.label}</div>
                    {opt.subtitle && (
                      <div
                        className="truncate"
                        style={{
                          fontSize: 'var(--text-small-size)',
                          color: 'var(--text-muted)',
                        }}
                      >
                        {opt.subtitle}
                      </div>
                    )}
                  </div>
                  <div className="inline-flex items-center gap-2 shrink-0">
                    {opt.meta && (
                      <span className="ui-combobox__option-meta">{opt.meta}</span>
                    )}
                    {isSelected && (
                      <Check
                        size={15}
                        style={{ color: 'var(--text-brand)' }}
                        aria-hidden="true"
                      />
                    )}
                  </div>
                </li>
              );
            })
          )}
          {canCreate && onCreateOption && (
            <li role="presentation">
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  onCreateOption(query.trim());
                  setOpen(false);
                  setQuery('');
                }}
                className="ui-combobox__create"
              >
                <Plus size={14} aria-hidden="true" />
                <span>{createLabel(query.trim())}</span>
              </button>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
