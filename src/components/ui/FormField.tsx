import { useId, type ReactNode } from 'react';
import { AlertCircle } from 'lucide-react';

export interface FormFieldProps {
  /** Etiqueta visible del campo */
  label: ReactNode;
  /** ID del control asociado (si se omite se genera uno accesible) */
  htmlFor?: string;
  /** Marca visual de campo obligatorio */
  required?: boolean;
  /** Texto de ayuda descriptivo debajo del control */
  hint?: ReactNode;
  /** Mensaje de validación / error (activa `role="alert"`) */
  error?: ReactNode;
  /** Acción secundaria alineada a la derecha del label (ej. botón "Generar clave") */
  action?: ReactNode;
  /** Clase CSS adicional para el contenedor */
  className?: string;
  /** Hijos: elemento de control o render prop con IDs accesibles */
  children:
    | ReactNode
    | ((a11yProps: {
        id: string;
        'aria-describedby'?: string;
        'aria-invalid'?: boolean;
        'aria-required'?: boolean;
      }) => ReactNode);
}

export function FormField({
  label,
  htmlFor,
  required = false,
  hint,
  error,
  action,
  className = '',
  children,
}: FormFieldProps) {
  const autoId = useId();
  const controlId = htmlFor ?? `field-${autoId}`;
  const hintId = `${controlId}-hint`;
  const errorId = `${controlId}-error`;

  const describedBy = [error ? errorId : null, hint ? hintId : null]
    .filter(Boolean)
    .join(' ') || undefined;

  return (
    <div className={`ui-field ${className}`.trim()}>
      <div className="ui-field__header">
        <label htmlFor={controlId} className="ui-field__label">
          <span>{label}</span>
          {required && (
            <span className="ui-field__required" aria-hidden="true">
              *
            </span>
          )}
        </label>
        {action && <div>{action}</div>}
      </div>

      {typeof children === 'function'
        ? children({
            id: controlId,
            'aria-describedby': describedBy,
            'aria-invalid': Boolean(error) || undefined,
            'aria-required': required || undefined,
          })
        : children}

      {error ? (
        <p id={errorId} role="alert" className="ui-field__error">
          <AlertCircle size={14} aria-hidden="true" className="shrink-0" />
          <span>{error}</span>
        </p>
      ) : (
        hint && (
          <p id={hintId} className="ui-field__hint">
            {hint}
          </p>
        )
      )}
    </div>
  );
}
