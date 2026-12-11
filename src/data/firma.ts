import type { EntregaEquipo, EstadoEntrega, EstadoFirma } from './types';

export const ESTADOS_FIRMA: readonly EstadoFirma[] = [
  'Borrador',
  'Pendiente',
  'Enviado',
  'Firmado',
  'Rechazado',
];

const ESTADOS_FIRMA_BLOQUEADOS: readonly EstadoFirma[] = [
  'Pendiente',
  'Enviado',
  'Firmado',
];

/** Normaliza el valor de SharePoint a un estado conocido. Los registros antiguos quedan en Borrador. */
export function normalizarEstadoFirma(
  valor: string | null | undefined
): EstadoFirma {
  const texto = (valor ?? '').trim();
  return (ESTADOS_FIRMA as readonly string[]).includes(texto)
    ? (texto as EstadoFirma)
    : 'Borrador';
}

/** Indica si el acta ya no puede editarse porque fue enviada o firmada. */
export function estadoFirmaBloqueado(
  estado: EstadoFirma | string | null | undefined
): boolean {
  return ESTADOS_FIRMA_BLOQUEADOS.includes(
    normalizarEstadoFirma(typeof estado === 'string' ? estado : '')
  );
}

/**
 * Indica si los DATOS de la entrega (colaborador, equipo, periféricos y acta de entrega firmada)
 * están bloqueados contra edición o reemplazo.
 * Importante: este bloqueo NUNCA impide registrar devoluciones ni generar/subir el acta de devolución.
 */
export function datosEntregaBloqueados(
  entrega:
    | Pick<
        EntregaEquipo,
        'estadoFirma' | 'tieneActaFirmada' | 'actaFirmadaRuta' | 'adjuntos'
      >
    | null
    | undefined
): boolean {
  if (!entrega) return false;
  if (estadoFirmaBloqueado(entrega.estadoFirma)) return true;
  if (entrega.tieneActaFirmada) return true;
  if (entrega.actaFirmadaRuta && entrega.actaFirmadaRuta.trim() !== '') {
    return true;
  }
  if (Array.isArray(entrega.adjuntos) && entrega.adjuntos.length > 0) {
    return true;
  }
  return false;
}

/**
 * Indica si una entrega admite operaciones de devolución (o anulación).
 * Solo se deshabilita cuando EstadoEntrega es "Devuelta" (todo devuelto) o "Anulada",
 * nunca por tener el acta de entrega firmada.
 */
export function operacionDevolucionPermitida(
  entrega:
    | Pick<EntregaEquipo, 'estadoEntrega' | 'estadoFirma' | 'tieneActaFirmada'>
    | null
    | undefined
): boolean {
  if (!entrega) return false;
  const estado: EstadoEntrega = entrega.estadoEntrega || 'Activa';
  return estado !== 'Devuelta' && estado !== 'Anulada';
}

export function etiquetaEstadoFirma(estado: EstadoFirma): string {
  switch (estado) {
    case 'Pendiente':
      return 'Pendiente de firma';
    case 'Enviado':
      return 'Enviado a firma';
    case 'Firmado':
      return 'Firmado';
    case 'Rechazado':
      return 'Rechazado';
    default:
      return 'Borrador';
  }
}

const REGEX_CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function correoValido(correo: string | null | undefined): boolean {
  return REGEX_CORREO.test((correo ?? '').trim());
}

/** Formatea una fecha ISO de SharePoint para mostrarla en la interfaz. */
export function formatearFechaFirma(
  valor: string | null | undefined
): string {
  const texto = (valor ?? '').trim();
  if (!texto) return '';
  const fecha = new Date(texto);
  if (Number.isNaN(fecha.getTime())) return texto;
  return fecha.toLocaleString('es-CO', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
