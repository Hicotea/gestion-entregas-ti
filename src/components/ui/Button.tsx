import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Loader2 } from 'lucide-react';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'danger-outline';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Variante semántica del botón */
  variant?: ButtonVariant;
  /** Tamaño del botón */
  size?: ButtonSize;
  /** Muestra spinner de carga y deshabilita interacciones */
  loading?: boolean;
  /** Texto opcional mientras `loading` es true */
  loadingText?: string;
  /** Ícono a la izquierda del texto */
  leftIcon?: ReactNode;
  /** Ícono a la derecha del texto */
  rightIcon?: ReactNode;
  /** Renderiza un botón cuadrado solo con ícono (requiere `aria-label`) */
  iconOnly?: boolean;
  /** Ocupa el 100% del ancho contenedor */
  fullWidth?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = 'primary',
    size = 'md',
    loading = false,
    loadingText,
    leftIcon,
    rightIcon,
    iconOnly = false,
    fullWidth = false,
    disabled,
    type = 'button',
    className = '',
    children,
    ...rest
  },
  ref
) {
  const isDisabled = Boolean(disabled || loading);

  const classes = [
    'ui-btn',
    `ui-btn--${variant}`,
    `ui-btn--${size}`,
    iconOnly ? 'ui-btn--icon' : '',
    fullWidth ? 'ui-btn--full' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <button
      ref={ref}
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      className={classes}
      {...rest}
    >
      {loading ? (
        <Loader2 className="ui-spinner__svg" size={size === 'sm' ? 14 : 16} aria-hidden="true" />
      ) : (
        leftIcon && <span className="inline-flex items-center shrink-0" aria-hidden="true">{leftIcon}</span>
      )}
      {iconOnly ? (
        !loading && children
      ) : (
        <span>{loading && loadingText ? loadingText : children}</span>
      )}
      {!loading && !iconOnly && rightIcon && (
        <span className="inline-flex items-center shrink-0" aria-hidden="true">{rightIcon}</span>
      )}
    </button>
  );
});
