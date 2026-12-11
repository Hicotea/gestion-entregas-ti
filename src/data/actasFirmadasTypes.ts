export type EstadoActaEntrega = 'pendiente' | 'firmada';

export type FiltroEstadoActa = 'todas' | 'pendientes' | 'firmadas';

export interface RegistroActaFirmada {
  id: string;
  entregaId: string;
  empleadoNombre: string;
  placa?: string;
  correoUsuario?: string;
  nombreArchivo: string;
  tamanoBytes: number;
  tamanoLegible: string;
  fechaSubida: string;
  subidoPor: string;
  observaciones?: string;
  fileUrl?: string;
  /** Ruta server-relative en SharePoint (Actas_Firmadas) */
  actaFirmadaRuta?: string;
  /** Ruta de respaldo en SharePoint (RutaPdf) */
  rutaPdf?: string;
  base64Content?: string;
  version: number;
  activo: boolean;
}

export interface DatosSubidaActa {
  entregaId: string | number;
  empleadoNombre: string;
  placa?: string;
  correoUsuario?: string;
  archivo: File;
  subidoPor: string;
  observaciones?: string;
}

export interface ResumenEstadoActas {
  totalEntregas: number;
  totalFirmadas: number;
  totalPendientes: number;
  porcentajeFirmadas: number;
}
