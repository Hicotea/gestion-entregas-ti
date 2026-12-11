import { useState } from 'react';
import { createPortal } from 'react-dom';
import type { EntregaEquipo } from '../data/types';

interface EliminarEntregaModalProps {
  entrega: EntregaEquipo;
  procesando: boolean;
  onCancelar: () => void;
  onConfirmar: (devolverAlStock: boolean) => void;
}

/** Confirmación de eliminación: pregunta si los periféricos se devuelven al stock (por defecto sí). */
export function EliminarEntregaModal({
  entrega,
  procesando,
  onCancelar,
  onConfirmar,
}: EliminarEntregaModalProps) {
  const [devolver, setDevolver] = useState(true);
  const hayPerifericos = entrega.perifericos.length > 0;

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="ui-modal-portal"
      onMouseDown={(e) => {
        if (!procesando && e.target === e.currentTarget) {
          onCancelar();
        }
      }}
    >
      <button
        type="button"
        className="ui-modal-portal__backdrop"
        onClick={procesando ? undefined : onCancelar}
        aria-label="Cerrar confirmación"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Eliminar entrega"
        className="ui-modal-card max-w-md p-6 gap-4"
      >
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-error-container text-on-error-container">
            <span className="material-symbols-outlined text-[22px]">delete</span>
          </div>
          <div className="flex flex-col">
            <h2 className="font-headline-sm text-headline-sm font-bold text-on-surface">
              Eliminar entrega
            </h2>
            <p className="font-body-sm text-body-sm text-on-surface-variant">
              ¿Eliminar la entrega de {entrega.responsable} ({entrega.placaActivo})?
              Esta acción no se puede deshacer.
            </p>
          </div>
        </div>

        {hayPerifericos && (
          <label className="flex cursor-pointer items-start gap-2 rounded-lg bg-surface-container-low p-3 font-body-sm text-body-sm text-on-surface">
            <input
              type="checkbox"
              checked={devolver}
              disabled={procesando}
              onChange={(e) => setDevolver(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-primary"
            />
            <span>
              Devolver los periféricos al stock
              <span className="block text-on-surface-variant">
                Se registra una devolución por cada periférico, con la misma
                serie.
              </span>
            </span>
          </label>
        )}

        <div className="flex items-center justify-end gap-3">
          <button
            type="button"
            disabled={procesando}
            onClick={onCancelar}
            className="rounded-lg bg-surface-container px-4 py-2 font-title-sm text-title-sm text-on-surface-variant shadow-sm transition-colors hover:bg-surface-container-high hover:text-on-surface disabled:opacity-60"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={procesando}
            onClick={() => onConfirmar(hayPerifericos && devolver)}
            className="inline-flex items-center gap-2 rounded-lg bg-error px-4 py-2 font-title-sm text-title-sm text-on-error shadow-sm transition-colors hover:opacity-90 disabled:opacity-60"
          >
            <span
              className={`material-symbols-outlined text-[18px] ${
                procesando ? 'animate-spin' : ''
              }`}
            >
              {procesando ? 'sync' : 'delete'}
            </span>
            <span>{procesando ? 'Eliminando...' : 'Eliminar'}</span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
