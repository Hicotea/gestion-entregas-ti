import {
  etiquetaEstadoFirma,
  normalizarEstadoFirma,
} from '../data/firma';
import type { EstadoFirma } from '../data/types';

const ESTILOS: Record<EstadoFirma, { clases: string; icono: string }> = {
  Borrador: {
    clases:
      'border-outline-variant bg-surface-container text-on-surface-variant',
    icono: 'edit_note',
  },
  Pendiente: {
    clases: 'border-amber-200 bg-amber-100 text-amber-800',
    icono: 'pending_actions',
  },
  Enviado: {
    clases: 'border-amber-200 bg-amber-100 text-amber-800',
    icono: 'send',
  },
  Firmado: {
    clases: 'border-emerald-200 bg-emerald-100 text-emerald-800',
    icono: 'verified',
  },
  Rechazado: {
    clases: 'border-error/30 bg-error-container/70 text-on-error-container',
    icono: 'cancel',
  },
};

interface EstadoFirmaBadgeProps {
  estado: EstadoFirma | string | null | undefined;
  className?: string;
}

export function EstadoFirmaBadge({
  estado,
  className = '',
}: EstadoFirmaBadgeProps) {
  const normalizado = normalizarEstadoFirma(
    typeof estado === 'string' ? estado : ''
  );
  const estilo = ESTILOS[normalizado];
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${estilo.clases} ${className}`}
      title={`Estado de firma: ${etiquetaEstadoFirma(normalizado)}`}
    >
      <span className="material-symbols-outlined text-[13px]">
        {estilo.icono}
      </span>
      <span>{etiquetaEstadoFirma(normalizado)}</span>
    </span>
  );
}
