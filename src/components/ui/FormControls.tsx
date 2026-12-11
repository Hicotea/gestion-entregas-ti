import {
  forwardRef,
  useEffect,
  useId,
  useRef,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { Calendar, Check, ChevronDown, Minus, X } from 'lucide-react';

export type ControlSize = 'sm' | 'md' | 'lg';

/* ==========================================================================
   1. INPUT
   ========================================================================== */
export interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> {
  size?: ControlSize;
  leftIcon?: ReactNode;
  rightAdornment?: ReactNode;
  /** Usa fuente monoespaciada JetBrains Mono (placas, series, códigos) */
  mono?: boolean;
  /** Estado de validación con error */
  invalid?: boolean;
  /** Muestra botón para limpiar el valor cuando no está vacío */
  clearable?: boolean;
  onClear?: () => void;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  {
    size = 'md',
    leftIcon,
    rightAdornment,
    mono = false,
    invalid = false,
    clearable = false,
    onClear,
    className = '',
    value,
    disabled,
    ...rest
  },
  ref
) {
  const showClear = Boolean(clearable && value && String(value).length > 0 && !disabled);
  const hasRightSlot = Boolean(rightAdornment || showClear);

  const classes = [
    'ui-input',
    `ui-input--${size}`,
    mono ? 'ui-input--mono' : '',
    invalid ? 'ui-input--invalid' : '',
    leftIcon ? 'ui-input--with-left-icon' : '',
    hasRightSlot ? 'ui-input--with-right-slot' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className="ui-control-wrap">
      {leftIcon && (
        <span className="ui-control-icon-left" aria-hidden="true">
          {leftIcon}
        </span>
      )}
      <input
        ref={ref}
        value={value}
        disabled={disabled}
        aria-invalid={invalid || rest['aria-invalid'] || undefined}
        className={classes}
        {...rest}
      />
      {hasRightSlot && (
        <span className="ui-control-slot-right">
          {showClear && (
            <button
              type="button"
              onClick={onClear}
              aria-label="Limpiar campo"
              className="ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm"
              style={{ width: 'var(--space-6)', height: 'var(--space-6)' }}
            >
              <X size={14} aria-hidden="true" />
            </button>
          )}
          {rightAdornment}
        </span>
      )}
    </div>
  );
});

/* ==========================================================================
   2. TEXTAREA
   ========================================================================== */
export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  mono?: boolean;
  invalid?: boolean;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { mono = false, invalid = false, rows = 3, className = '', ...rest },
  ref
) {
  const classes = [
    'ui-textarea',
    mono ? 'ui-textarea--mono' : '',
    invalid ? 'ui-textarea--invalid' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <textarea
      ref={ref}
      rows={rows}
      aria-invalid={invalid || rest['aria-invalid'] || undefined}
      className={classes}
      {...rest}
    />
  );
});

/* ==========================================================================
   3. SELECT
   ========================================================================== */
export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'size'> {
  size?: ControlSize;
  options?: SelectOption[];
  placeholder?: string;
  invalid?: boolean;
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  {
    size = 'md',
    options,
    placeholder,
    invalid = false,
    className = '',
    children,
    ...rest
  },
  ref
) {
  const classes = [
    'ui-select',
    `ui-select--${size}`,
    invalid ? 'ui-select--invalid' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className="ui-control-wrap">
      <select
        ref={ref}
        aria-invalid={invalid || rest['aria-invalid'] || undefined}
        className={classes}
        {...rest}
      >
        {placeholder && (
          <option value="" disabled={rest.required}>
            {placeholder}
          </option>
        )}
        {options
          ? options.map((opt) => (
              <option key={opt.value} value={opt.value} disabled={opt.disabled}>
                {opt.label}
              </option>
            ))
          : children}
      </select>
      <span className="ui-control-slot-right" style={{ pointerEvents: 'none' }} aria-hidden="true">
        <ChevronDown size={16} />
      </span>
    </div>
  );
});

/* ==========================================================================
   4. CHECKBOX
   ========================================================================== */
export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label?: ReactNode;
  description?: ReactNode;
  indeterminate?: boolean;
}

export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(function Checkbox(
  { label, description, indeterminate = false, disabled, checked, className = '', id, ...rest },
  forwardedRef
) {
  const autoId = useId();
  const inputId = id ?? `chk-${autoId}`;
  const internalRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (internalRef.current) {
      internalRef.current.indeterminate = indeterminate;
    }
  }, [indeterminate]);

  return (
    <label
      htmlFor={inputId}
      className={`ui-choice ${disabled ? 'ui-choice--disabled' : ''} ${className}`.trim()}
    >
      <span className="relative inline-flex items-center justify-center">
        <input
          ref={(node) => {
            internalRef.current = node;
            if (typeof forwardedRef === 'function') forwardedRef(node);
            else if (forwardedRef) forwardedRef.current = node;
          }}
          id={inputId}
          type="checkbox"
          checked={checked}
          disabled={disabled}
          aria-checked={indeterminate ? 'mixed' : checked}
          className="ui-choice__input ui-choice__input--checkbox"
          {...rest}
        />
        {(checked || indeterminate) && (
          <span
            className="pointer-events-none absolute inset-0 inline-flex items-center justify-center"
            style={{ color: 'var(--text-on-brand)', marginTop: '2px' }}
            aria-hidden="true"
          >
            {indeterminate ? <Minus size={12} strokeWidth={3} /> : <Check size={12} strokeWidth={3} />}
          </span>
        )}
      </span>
      {(label || description) && (
        <span className="ui-choice__text">
          {label && <span className="ui-choice__label">{label}</span>}
          {description && <span className="ui-choice__desc">{description}</span>}
        </span>
      )}
    </label>
  );
});

/* ==========================================================================
   5. RADIO & RADIO GROUP
   ========================================================================== */
export interface RadioOption {
  value: string;
  label: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
}

export interface RadioProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label?: ReactNode;
  description?: ReactNode;
}

export const Radio = forwardRef<HTMLInputElement, RadioProps>(function Radio(
  { label, description, disabled, checked, className = '', id, ...rest },
  ref
) {
  const autoId = useId();
  const inputId = id ?? `rad-${autoId}`;

  return (
    <label
      htmlFor={inputId}
      className={`ui-choice ${disabled ? 'ui-choice--disabled' : ''} ${className}`.trim()}
    >
      <span className="relative inline-flex items-center justify-center">
        <input
          ref={ref}
          id={inputId}
          type="radio"
          checked={checked}
          disabled={disabled}
          className="ui-choice__input ui-choice__input--radio"
          {...rest}
        />
        {checked && (
          <span
            className="pointer-events-none absolute rounded-full"
            style={{
              width: '6px',
              height: '6px',
              backgroundColor: 'var(--text-on-brand)',
              marginTop: '2px',
            }}
            aria-hidden="true"
          />
        )}
      </span>
      {(label || description) && (
        <span className="ui-choice__text">
          {label && <span className="ui-choice__label">{label}</span>}
          {description && <span className="ui-choice__desc">{description}</span>}
        </span>
      )}
    </label>
  );
});

export interface RadioGroupProps {
  name: string;
  value: string;
  onChange: (value: string) => void;
  options: RadioOption[];
  direction?: 'vertical' | 'horizontal';
  ariaLabel?: string;
}

export function RadioGroup({
  name,
  value,
  onChange,
  options,
  direction = 'vertical',
  ariaLabel,
}: RadioGroupProps) {
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={`ui-radio-group ${direction === 'horizontal' ? 'ui-radio-group--horizontal' : ''}`.trim()}
    >
      {options.map((opt) => (
        <Radio
          key={opt.value}
          name={name}
          value={opt.value}
          checked={value === opt.value}
          disabled={opt.disabled}
          label={opt.label}
          description={opt.description}
          onChange={() => onChange(opt.value)}
        />
      ))}
    </div>
  );
}

/* ==========================================================================
   6. SWITCH
   ========================================================================== */
export interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
  id?: string;
  ariaLabel?: string;
}

export function Switch({
  checked,
  onChange,
  label,
  description,
  disabled = false,
  id,
  ariaLabel,
}: SwitchProps) {
  const autoId = useId();
  const switchId = id ?? `sw-${autoId}`;

  return (
    <div className={`ui-choice ${disabled ? 'ui-choice--disabled' : ''}`.trim()}>
      <button
        id={switchId}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => !disabled && onChange(!checked)}
        className="ui-switch"
      >
        <span className="ui-switch__thumb" aria-hidden="true" />
      </button>
      {(label || description) && (
        <label htmlFor={switchId} className="ui-choice__text" style={{ cursor: disabled ? 'not-allowed' : 'pointer' }}>
          {label && <span className="ui-choice__label">{label}</span>}
          {description && <span className="ui-choice__desc">{description}</span>}
        </label>
      )}
    </div>
  );
}

/* ==========================================================================
   7. DATE PICKER SIMPLE
   ========================================================================== */
export interface DatePickerProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'size'> {
  size?: ControlSize;
  invalid?: boolean;
}

export const DatePicker = forwardRef<HTMLInputElement, DatePickerProps>(function DatePicker(
  { size = 'md', invalid = false, className = '', ...rest },
  ref
) {
  return (
    <Input
      ref={ref}
      type="date"
      size={size}
      invalid={invalid}
      mono
      leftIcon={<Calendar size={16} />}
      className={className}
      {...rest}
    />
  );
});
