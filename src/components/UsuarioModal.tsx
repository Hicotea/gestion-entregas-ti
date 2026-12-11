import { useState } from 'react';
import { createPortal } from 'react-dom';
import type { FormEvent } from 'react';
import type { NuevoUsuario } from '../data/usuarios';

interface UsuarioModalProps {
  onClose: () => void;
  /** Devuelve un mensaje de error para mostrar en el modal, o null si se guardó. */
  onSubmit: (datos: NuevoUsuario) => Promise<string | null>;
}

const CLASE_INPUT =
  'w-full h-10 px-3.5 bg-surface-container-lowest rounded-lg font-body-base text-body-base text-on-surface placeholder:text-outline border border-surface-container-highest focus:border-brand-green-dark focus:ring-2 focus:ring-brand-green/30 focus:outline-none transition-all shadow-sm';
const CLASE_ETIQUETA =
  'font-label-caps text-label-caps text-on-surface-variant uppercase font-semibold';

/** Se monta solo mientras está abierto, así cada apertura empieza con el formulario vacío. */
export function UsuarioModal({ onClose, onSubmit }: UsuarioModalProps) {
  const [nombre, setNombre] = useState('');
  const [usuario, setUsuario] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (guardando) return;
    setGuardando(true);
    setError(null);
    const mensaje = await onSubmit({ nombre, usuario });
    if (mensaje) {
      setError(mensaje);
      setGuardando(false);
    } else {
      onClose();
    }
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="ui-modal-portal"
      onMouseDown={(e) => {
        if (!guardando && e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="ui-modal-portal__backdrop" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="titulo-nuevo-usuario"
        className="ui-modal-card max-w-md"
      >
        <div className="px-6 py-4 bg-surface-container-low border-b border-surface-container flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-brand-green-50 text-brand-green-action border border-brand-green-dark/20 flex items-center justify-center">
              <span className="material-symbols-outlined text-[20px]">person_add</span>
            </div>
            <h3 id="titulo-nuevo-usuario" className="font-headline-sm text-headline-sm text-brand-black font-bold">
              Nuevo usuario
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-outline hover:bg-surface-container cursor-pointer"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 sm:p-6 flex flex-col gap-4 flex-1 overflow-y-auto min-h-0" autoComplete="off">
          {error && (
            <div
              className="p-3 bg-error-container text-on-error-container rounded-lg flex items-center gap-2"
              role="alert"
            >
              <span className="material-symbols-outlined text-[18px] shrink-0">error</span>
              <span className="font-body-sm text-body-sm font-medium">{error}</span>
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <label htmlFor="nuevo-nombre" className={CLASE_ETIQUETA}>
              Nombre completo <span className="text-error">*</span>
            </label>
            <input
              id="nuevo-nombre"
              type="text"
              required
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              placeholder="Ej: Rodrigo Fernández"
              className={CLASE_INPUT}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="nuevo-usuario" className={CLASE_ETIQUETA}>
              Cuenta Microsoft (UPN) <span className="text-error">*</span>
            </label>
            <input
              id="nuevo-usuario"
              type="email"
              required
              value={usuario}
              onChange={(e) => setUsuario(e.target.value)}
              placeholder="usuario@example.com"
              autoCapitalize="none"
              spellCheck={false}
              className={CLASE_INPUT}
            />
            <span className="text-[11px] text-on-surface-variant">
              Dirección de correo corporativo de Microsoft 365 / Entra ID.
            </span>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-surface-container shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="h-10 px-4 rounded-lg bg-surface-container text-brand-black hover:bg-surface-container-high border border-outline-variant/30 font-title-sm text-title-sm transition-colors focus:outline-none focus:ring-2 focus:ring-brand-green-dark cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={guardando}
              className="h-10 px-5 rounded-lg bg-brand-green text-brand-black hover:bg-brand-green-dark border border-brand-green-dark/30 font-title-sm text-title-sm font-bold shadow-sm transition-all focus:outline-none focus:ring-2 focus:ring-brand-green-dark focus:ring-offset-2 inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
            >
              <span className="material-symbols-outlined text-[18px]">
                {guardando ? 'progress_activity' : 'check'}
              </span>
              {guardando ? 'Guardando…' : 'Crear usuario'}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
