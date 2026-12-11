/**
 * Constantes configurables, tipos y cláusulas del
 * "Acta de Habilitación de Puertos USB y/o Bluetooth y Aceptación de Responsabilidades"
 * (Política Corporativa de Seguridad de la Información · Contoso TIC).
 */

/**
 * Metadatos oficiales del encabezado del Acta de Habilitación Contoso TIC.
 */
export const FORMATO_ACTA_HABILITACION = {
  titulo:
    'ACTA DE HABILITACIÓN DE PUERTOS USB Y/O BLUETOOTH Y ACEPTACIÓN DE RESPONSABILIDADES',
  empresa: 'CONTOSO TIC S.A.',
  proceso: 'Dirección de Tecnologías de la Información y Comunicaciones (TIC)',
  referenciaPolitica:
    'Política SEG-TIC-01 — Políticas Específicas de Seguridad de la Información',
  prefijoConsecutivo: 'ACT-USB-',
  digitosConsecutivo: 6,
} as const;

/**
 * Datos fijos del Responsable TIC asignado al Acta de Habilitación.
 * Cambiar aquí para actualizar formulario, vista previa, PDF y nuevos registros en SharePoint.
 */
export const RESPONSABLE_TIC_ACTA_HABILITACION = {
  nombre: 'Sofía Mendoza',
  cargo: 'Dirección TIC',
  correo: 'responsable.tic@example.com',
} as const;

/** Tamaño máximo permitido al adjuntar el PDF del acta firmada (30 MB). */
export const MAX_BYTES_PDF_FIRMADO = 30 * 1024 * 1024;

export const PERMISO_USB_SOLO_LECTURA = 'USB – almacenamiento solo lectura';
export const PERMISO_USB_LECTURA_ESCRITURA =
  'USB – almacenamiento lectura y escritura';
export const PERMISO_BLUETOOTH = 'Bluetooth';
export const PERMISO_OTRO = 'Otro';

export const PERMISOS_HABILITACION_OPCIONES = [
  PERMISO_USB_SOLO_LECTURA,
  PERMISO_USB_LECTURA_ESCRITURA,
  PERMISO_BLUETOOTH,
  PERMISO_OTRO,
] as const;

export type PermisoHabilitacionBase =
  (typeof PERMISOS_HABILITACION_OPCIONES)[number];

export type TipoVigenciaHabilitacion =
  | 'Temporal'
  | 'Indefinida mientras ocupe el cargo';

export const TIPOS_VIGENCIA_HABILITACION: readonly TipoVigenciaHabilitacion[] = [
  'Temporal',
  'Indefinida mientras ocupe el cargo',
] as const;

export interface ClausulaResponsabilidad {
  literal: string;
  texto: string;
}

/**
 * Cláusulas fijas de responsabilidad que acepta el colaborador (editables en esta constante).
 */
export const CLAUSULAS_RESPONSABILIDAD_HABILITACION: readonly ClausulaResponsabilidad[] =
  [
    {
      literal: 'a)',
      texto:
        'Usaré los permisos habilitados exclusivamente para fines laborales.',
    },
    {
      literal: 'b)',
      texto:
        'No copiaré, extraeré ni divulgaré información confidencial o de uso interno de Contoso TIC a medios externos sin autorización expresa de mi jefe inmediato.',
    },
    {
      literal: 'c)',
      texto:
        'No almacenaré información de Contoso TIC en dispositivos que no pertenezcan a la empresa, salvo autorización expresa.',
    },
    {
      literal: 'd)',
      texto:
        'Analizaré con el antivirus corporativo todo dispositivo antes de abrir su contenido y no conectaré dispositivos de origen desconocido.',
    },
    {
      literal: 'e)',
      texto:
        'Solo vincularé por Bluetooth dispositivos de uso laboral o autorizados y lo mantendré desactivado cuando no lo use.',
    },
    {
      literal: 'f)',
      texto:
        'Reportaré de inmediato a la Mesa de Ayuda TIC la pérdida de un dispositivo, un comportamiento sospechoso o un incidente de seguridad.',
    },
    {
      literal: 'g)',
      texto:
        'Entiendo que el permiso es personal e intransferible, está asociado al equipo indicado y que la Dirección TIC puede auditar su uso y revocarlo en cualquier momento.',
    },
    {
      literal: 'h)',
      texto:
        'El permiso termina al vencer la vigencia, por cambio de cargo o equipo, o por retiro de la empresa.',
    },
    {
      literal: 'i)',
      texto:
        'Conozco las políticas de seguridad TIC (Política SEG-TIC-01) y acepto que su incumplimiento puede acarrear las acciones disciplinarias correspondientes.',
    },
  ] as const;

export interface AdjuntoActaHabilitacion {
  id: string;
  nombre: string;
  url?: string;
}

export interface ActaHabilitacion {
  /** ID numérico en la lista SharePoint ActasHabilitacion (string para consistencia UI). */
  id: string;
  /** Consecutivo secuencial (ej. ACT-USB-000001). */
  consecutivo: string;
  /** Fecha de creación del acta en formato ISO AAAA-MM-DD (zona America/Bogota). */
  fechaEmision: string;
  // Datos del colaborador
  colaborador: string;
  cedula: string;
  correoColaborador: string;
  cargo: string;
  area: string;
  sede: string;
  // Datos del equipo (opcionales: mapeo 1:1 con columnas SharePoint Equipo y Serial)
  equipo: string;
  serial: string;
  // Permisos y justificación
  permisos: string[];
  otroPermiso: string;
  justificacion: string;
  // Vigencia
  tipoVigencia: TipoVigenciaHabilitacion;
  fechaInicio: string;
  fechaFin: string;
  // Autorización y responsable TIC
  jefeNombre: string;
  jefeCargo: string;
  jefeCorreo: string;
  responsableTIC: string;
  /** Indica si el registro en SharePoint reporta adjuntos (PDF firmado opcional). */
  tieneAdjuntos?: boolean;
  /** Metadatos de adjuntos almacenados en el ítem de SharePoint (PDF firmado opcional). */
  adjuntos?: AdjuntoActaHabilitacion[];
}

export interface BorradorActaHabilitacion {
  id?: string;
  consecutivo?: string;
  fechaEmision?: string;
  colaborador: string;
  cedula: string;
  correoColaborador: string;
  cargo: string;
  area: string;
  sede: string;
  equipo: string;
  serial: string;
  permisos: string[];
  otroPermiso: string;
  justificacion: string;
  tipoVigencia: TipoVigenciaHabilitacion;
  fechaInicio: string;
  fechaFin: string;
  jefeNombre: string;
  jefeCargo: string;
  jefeCorreo: string;
  responsableTIC: string;
}

/**
 * Obtiene el cargo a mostrar para el responsable TIC del acta.
 * Si coincide con la constante vigente (o está vacío), retorna su cargo oficial;
 * si el acta histórica tiene otro responsable guardado, conserva etiqueta genérica.
 */
export function obtenerCargoResponsableTic(responsableTIC: string): string {
  const limpio = responsableTIC.trim();
  if (
    !limpio ||
    limpio.toLowerCase() ===
      RESPONSABLE_TIC_ACTA_HABILITACION.nombre.toLowerCase()
  ) {
    return RESPONSABLE_TIC_ACTA_HABILITACION.cargo;
  }
  return 'Dirección TIC';
}
