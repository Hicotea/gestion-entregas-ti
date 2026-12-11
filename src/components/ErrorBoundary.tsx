import { Component, useState, type ErrorInfo, type ReactNode } from 'react';
import {
  extraerDetalleErrorConector,
  type DetalleErrorConector,
} from '../services/errorConector';

interface VerDetallesErrorProps {
  detalle: DetalleErrorConector;
  alineacion?: 'izquierda' | 'derecha';
}

/**
 * Botón desplegable "Ver detalles" que muestra código HTTP, tipo de error y hora,
 * sin correos electrónicos, datos sensibles ni JSON crudo.
 */
export function VerDetallesError({
  detalle,
  alineacion = 'izquierda',
}: VerDetallesErrorProps) {
  const [abierto, setAbierto] = useState(false);

  return (
    <div
      className={`flex flex-col ${
        alineacion === 'derecha' ? 'items-end text-right' : 'items-start text-left'
      }`}
    >
      <button
        type="button"
        onClick={() => setAbierto((prev) => !prev)}
        aria-expanded={abierto}
        className="inline-flex items-center gap-1 text-[11px] font-semibold underline text-error hover:opacity-80 cursor-pointer focus:outline-none"
      >
        <span>{abierto ? 'Ocultar detalles' : 'Ver detalles'}</span>
        <span className="material-symbols-outlined text-[14px]">
          {abierto ? 'expand_less' : 'expand_more'}
        </span>
      </button>

      {abierto && (
        <div
          role="region"
          aria-label="Detalles técnicos del error"
          className="mt-1.5 rounded-lg border border-error/30 bg-surface-container-lowest px-2.5 py-2 text-[11px] text-on-surface shadow-xs max-w-xs text-left"
        >
          <div className="flex items-center justify-between gap-3">
            <span className="text-outline font-medium">Código HTTP:</span>
            <span className="font-code-mono font-bold text-brand-black">
              {detalle.codigoHttp}
            </span>
          </div>
          <div className="mt-1">
            <span className="text-outline font-medium block">Tipo de error:</span>
            <span className="font-semibold text-on-surface block leading-snug">
              {detalle.tipoError}
            </span>
          </div>
          <div className="mt-1 flex items-center justify-between gap-3 border-t border-outline-variant/20 pt-1">
            <span className="text-outline font-medium">Hora:</span>
            <span className="font-code-mono text-on-surface-variant">
              {detalle.hora}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

interface ErrorBoundaryProps {
  children: ReactNode;
  modulo?: string;
  onReset?: () => void;
}

interface ErrorBoundaryState {
  tieneError: boolean;
  detalle: DetalleErrorConector | null;
}

/**
 * Error Boundary para evitar pantallas en blanco ante errores de renderizado o de ejecución.
 * Muestra "No pudimos completar la acción" y botón "Reintentar", con "Ver detalles" sanitizado.
 */
export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  public state: ErrorBoundaryState = {
    tieneError: false,
    detalle: null,
  };

  public static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      tieneError: true,
      detalle: extraerDetalleErrorConector(
        error,
        'No pudimos completar la acción.'
      ),
    };
  }

  public componentDidCatch(_error: Error, _errorInfo: ErrorInfo): void {
    // Error capturado de forma segura sin volcar datos de usuarios ni de archivos en consola.
    void _error;
    void _errorInfo;
  }

  private handleReintentar = (): void => {
    this.setState({ tieneError: false, detalle: null });
    this.props.onReset?.();
  };

  public render(): ReactNode {
    if (this.state.tieneError) {
      return (
        <div
          role="alert"
          className="my-6 mx-auto max-w-xl rounded-2xl border border-error/30 bg-surface-container-lowest p-6 shadow-sm"
        >
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-error-container flex items-center justify-center text-error shrink-0">
              <span className="material-symbols-outlined text-[24px]">
                error
              </span>
            </div>
            <div className="flex-1 min-w-0">
              <h2 className="font-title-sm text-base font-bold text-brand-black">
                No pudimos completar la acción
              </h2>
              <p className="font-body-sm text-body-sm text-on-surface-variant mt-1">
                {this.props.modulo
                  ? `Se presentó un inconveniente inesperado en ${this.props.modulo}. La aplicación sigue activa y puede reintentar la operación.`
                  : 'Se presentó un inconveniente inesperado. Puede reintentar la operación sin perder su sesión.'}
              </p>

              {this.state.detalle && (
                <div className="mt-2.5">
                  <VerDetallesError detalle={this.state.detalle} />
                </div>
              )}

              <div className="mt-4 flex items-center gap-3">
                <button
                  type="button"
                  onClick={this.handleReintentar}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand-green text-brand-black hover:bg-brand-green-dark border border-brand-green-dark/30 font-title-sm text-title-sm font-bold transition-colors cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[18px]">
                    refresh
                  </span>
                  <span>Reintentar</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
