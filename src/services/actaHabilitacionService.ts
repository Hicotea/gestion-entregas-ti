/**
 * Servicio SharePoint para "Acta de Habilitación de Dispositivos" (lista ActasHabilitacion).
 *
 * - Usa exclusivamente la fuente de datos registrada ActasHabilitacionService y el conector
 *   existente SharePointService.
 * - Guarda siempre Title = Consecutivo (campo obligatorio en SharePoint).
 * - Serializa columnas Choice (TipoVigencia) como { Value } y MultiChoice (Permisos)
 *   como [{ Value }] (con soporte de valores manuales "Otro: ...").
 * - Respeta zona horaria de Colombia (America/Bogota, UTC-5) para FechaInicio / FechaFin / Created.
 * - Protege el consecutivo secuencial ACT-USB-000001 frente a colisiones concurrentes.
 * - La firma y envío por correo se realizan fuera de la app: permite adjuntar y recuperar de forma
 *   opcional el PDF firmado (máx. 30 MB) usando SharePointService.
 * - Expone el mensaje real de SharePoint (columna y motivo) si un guardado es rechazado.
 */
import { ActasHabilitacionService } from '../generated/services/ActasHabilitacionService';
import type {
  ActasHabilitacionRead,
  ActasHabilitacionWrite,
} from '../generated/models/ActasHabilitacionModel';
import { Office365UsersService } from '../generated/services/Office365UsersService';
import { SharePointService } from '../generated/services/SharePointService';
import type { SPListItemAttachment } from '../generated/models/SharePointModel';
import {
  FORMATO_ACTA_HABILITACION,
  MAX_BYTES_PDF_FIRMADO,
  PERMISO_OTRO,
  RESPONSABLE_TIC_ACTA_HABILITACION,
  TIPOS_VIGENCIA_HABILITACION,
  type ActaHabilitacion,
  type AdjuntoActaHabilitacion,
  type BorradorActaHabilitacion,
  type TipoVigenciaHabilitacion,
} from '../data/actaHabilitacionConstantes';
import {
  ErrorConector,
  extraerDetalleErrorConector,
} from './errorConector';

export const SHAREPOINT_SITE_URL =
  'https://contoso.sharepoint.example.com/sites/ContosoTIC';
export const ACTAS_HABILITACION_LIST = 'ActasHabilitacion';
/** Identificador lógico de la lista ActasHabilitacion (reemplazar por GUID real tras `pac code` si aplica). */
export const ACTAS_HABILITACION_LIST_GUID = 'ActasHabilitacion';

export const ZONA_HORARIA_COLOMBIA = 'America/Bogota';
const MAX_REINTENTOS_CONSECUTIVO = 3;

const NOMBRE_ADJUNTO_PDF_FIRMADO = (consecutivo: string) =>
  `${consecutivo}_firmada.pdf`;

type ListenerActasHabilitacion = () => void;
const listeners = new Set<ListenerActasHabilitacion>();

export function suscribirCambiosActasHabilitacion(
  listener: ListenerActasHabilitacion
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function notificarCambiosActasHabilitacion(): void {
  listeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // Ignorar errores en listeners individuales
    }
  });
}

/**
 * Devuelve la fecha calendario actual en Colombia (America/Bogota, UTC-5) con formato AAAA-MM-DD.
 * Evita que después de las 7:00 PM hora Colombia avance al día siguiente por usar UTC.
 */
export function hoyIsoColombia(referencia: Date = new Date()): string {
  try {
    const partes = new Intl.DateTimeFormat('en-CA', {
      timeZone: ZONA_HORARIA_COLOMBIA,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(referencia);
    const y = partes.find((p) => p.type === 'year')?.value;
    const m = partes.find((p) => p.type === 'month')?.value;
    const d = partes.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // Fallback manual UTC-5
  }
  const col = new Date(referencia.getTime() - 5 * 60 * 60 * 1000);
  return col.toISOString().slice(0, 10);
}

/**
 * Normaliza un valor de fecha "solo fecha" (FechaInicio, FechaFin, Created) a AAAA-MM-DD
 * sin desplazar el día por diferencia horaria (UTC-5).
 */
export function extraerFechaSoloIsoColombia(val: unknown): string {
  const txt = leerString(val);
  if (!txt) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(txt)) {
    return txt;
  }
  const matchMedianoche = txt.match(
    /^(\d{4}-\d{2}-\d{2})T00:00:00(?:\.0+)?(?:Z|[+-]00:00)?$/i
  );
  if (matchMedianoche) {
    return matchMedianoche[1];
  }
  const d = new Date(txt);
  if (Number.isNaN(d.getTime())) {
    const prefijo = txt.match(/^(\d{4}-\d{2}-\d{2})/);
    return prefijo ? prefijo[1] : '';
  }
  return hoyIsoColombia(d);
}

/**
 * Formatea la fecha de creación del encabezado del acta en formato dd/mm/aaaa.
 * Si el acta aún no está guardada o la fecha viene vacía/inválida, usa la fecha
 * de hoy en Colombia (America/Bogota).
 */
export function formatearFechaCreacionActa(
  fechaEmision?: string,
  referencia: Date = new Date()
): string {
  const iso =
    extraerFechaSoloIsoColombia(fechaEmision) || hoyIsoColombia(referencia);
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  const hoy = hoyIsoColombia(referencia);
  const mh = hoy.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return mh ? `${mh[3]}/${mh[2]}/${mh[1]}` : hoy;
}

function leerString(val: unknown): string {
  if (typeof val === 'string') return val.trim();
  if (typeof val === 'number' && Number.isFinite(val)) return String(val);
  return '';
}

function leerChoice(val: unknown): string {
  if (typeof val === 'string') return val.trim();
  if (val && typeof val === 'object' && 'Value' in val) {
    const v = (val as { Value?: unknown }).Value;
    return typeof v === 'string' ? v.trim() : '';
  }
  return '';
}

function leerMultiChoice(val: unknown): string[] {
  if (Array.isArray(val)) {
    return val.map((item) => leerChoice(item)).filter((s) => s.length > 0);
  }
  if (val && typeof val === 'object' && 'results' in val) {
    const results = (val as { results?: unknown }).results;
    if (Array.isArray(results)) {
      return results
        .map((item) => leerChoice(item))
        .filter((s) => s.length > 0);
    }
  }
  if (val && typeof val === 'object' && 'Value' in val) {
    const unico = leerChoice(val);
    return unico ? [unico] : [];
  }
  if (typeof val === 'string' && val.trim()) {
    return val
      .split(/[;,]/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

function normalizarTipoVigencia(raw: string): TipoVigenciaHabilitacion {
  const limpio = raw.trim().toLowerCase();
  const encontrado = TIPOS_VIGENCIA_HABILITACION.find(
    (t) => t.toLowerCase() === limpio
  );
  if (encontrado) return encontrado;
  return limpio.startsWith('indefinida')
    ? 'Indefinida mientras ocupe el cargo'
    : 'Temporal';
}

/**
 * Construye la lista final de valores para la columna MultiChoice `Permisos`.
 * Si está marcado "Otro" y hay detalle, lo guarda como "Otro: <detalle>".
 */
export function construirPermisosSharePoint(
  permisos: string[],
  otroPermiso: string
): string[] {
  const salida: string[] = [];
  for (const p of permisos) {
    const limpio = p.trim();
    if (!limpio) continue;
    if (limpio === PERMISO_OTRO) {
      const detalle = otroPermiso.trim();
      salida.push(detalle ? `${PERMISO_OTRO}: ${detalle}` : PERMISO_OTRO);
    } else if (!salida.includes(limpio)) {
      salida.push(limpio);
    }
  }
  return salida;
}

function extraerPermisosYOtro(rawPermisos: string[]): {
  permisos: string[];
  otroPermiso: string;
} {
  const permisos: string[] = [];
  let otroPermiso = '';
  for (const p of rawPermisos) {
    if (p.startsWith(`${PERMISO_OTRO}:`)) {
      if (!permisos.includes(PERMISO_OTRO)) permisos.push(PERMISO_OTRO);
      otroPermiso = p.slice(PERMISO_OTRO.length + 1).trim();
    } else if (!permisos.includes(p)) {
      permisos.push(p);
    }
  }
  return { permisos, otroPermiso };
}

/**
 * Calcula días restantes hasta FechaFin usando la fecha calendario de Colombia (UTC-5).
 * 0 = vence hoy, <0 = fecha fin cumplida, null = vigencia indefinida o sin FechaFin.
 */
export function calcularDiasRestantesVigencia(
  acta: Pick<ActaHabilitacion, 'tipoVigencia' | 'fechaFin'>,
  referencia: Date = new Date()
): number | null {
  if (acta.tipoVigencia !== 'Temporal' || !acta.fechaFin) return null;
  const matchFin = acta.fechaFin.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!matchFin) return null;

  const hoyCol = hoyIsoColombia(referencia);
  const matchHoy = hoyCol.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!matchHoy) return null;

  const finUtc = Date.UTC(
    Number(matchFin[1]),
    Number(matchFin[2]) - 1,
    Number(matchFin[3])
  );
  const hoyUtc = Date.UTC(
    Number(matchHoy[1]),
    Number(matchHoy[2]) - 1,
    Number(matchHoy[3])
  );
  return Math.round((finUtc - hoyUtc) / (1000 * 60 * 60 * 24));
}

/**
 * Indica si un acta temporal tiene FechaFin dentro de los próximos `diasUmbral` días (por defecto 7).
 * Las vigencias "Indefinida mientras ocupe el cargo" nunca aparecen como próximas a vencer.
 */
export function esActaProximaAVencer(
  acta: Pick<ActaHabilitacion, 'tipoVigencia' | 'fechaFin'>,
  diasUmbral = 7,
  referencia: Date = new Date()
): boolean {
  if (acta.tipoVigencia !== 'Temporal') return false;
  const dias = calcularDiasRestantesVigencia(acta, referencia);
  if (dias === null) return false;
  return dias >= 0 && dias <= diasUmbral;
}

/**
 * Calcula el siguiente consecutivo secuencial ACT-USB-000001.
 */
export function calcularSiguienteConsecutivo(
  actasExistentes: ReadonlyArray<Pick<ActaHabilitacion, 'consecutivo'>>
): string {
  const prefijo = FORMATO_ACTA_HABILITACION.prefijoConsecutivo;
  const digitos = FORMATO_ACTA_HABILITACION.digitosConsecutivo;
  let maxNumero = 0;

  for (const acta of actasExistentes) {
    const match = (acta.consecutivo ?? '')
      .trim()
      .toUpperCase()
      .match(/^ACT-USB-(\d+)$/);
    if (match) {
      const n = Number.parseInt(match[1], 10);
      if (Number.isFinite(n) && n > maxNumero) {
        maxNumero = n;
      }
    }
  }

  return `${prefijo}${String(maxNumero + 1).padStart(digitos, '0')}`;
}

/**
 * Indica si el acta tiene un PDF firmado adjunto en SharePoint.
 */
export function tienePdfFirmadoAdjunto(
  adjuntos?: ReadonlyArray<AdjuntoActaHabilitacion>,
  tieneAdjuntosSp?: boolean
): boolean {
  if (adjuntos && adjuntos.length > 0) {
    return adjuntos.some((a) => a.nombre.toLowerCase().endsWith('.pdf'));
  }
  return Boolean(tieneAdjuntosSp);
}

/**
 * Valida un archivo PDF seleccionado para adjuntar como acta firmada (extensión/MIME y máx. 30 MB).
 */
export function validarArchivoPdfFirmado(archivo: File): string | null {
  const nombre = (archivo.name || '').toLowerCase();
  const tipo = (archivo.type || '').toLowerCase();
  const esPdf = nombre.endsWith('.pdf') || tipo === 'application/pdf';
  if (!esPdf) {
    return 'Solo se permiten archivos en formato PDF (.pdf).';
  }
  if (archivo.size === 0) {
    return 'El archivo PDF seleccionado está vacío.';
  }
  if (archivo.size > MAX_BYTES_PDF_FIRMADO) {
    const mb = (archivo.size / (1024 * 1024)).toFixed(1);
    return `El archivo supera el límite permitido de 30 MB (seleccionado: ${mb} MB).`;
  }
  return null;
}

/**
 * Elimina cualquier clave `#Id` o `#Claims` antes de enviar a SharePoint.
 */
function sanitizarPayload(
  payload: Record<string, unknown>
): Omit<ActasHabilitacionWrite, 'ID'> {
  const limpio: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(payload)) {
    if (k.endsWith('#Id') || k.endsWith('#Claims')) continue;
    if (v !== undefined) {
      limpio[k] = v;
    }
  }
  return limpio as Omit<ActasHabilitacionWrite, 'ID'>;
}

function mapRegistroSharePointAActa(
  record: ActasHabilitacionRead
): ActaHabilitacion {
  const raw = record as unknown as Record<string, unknown>;
  const id = leerString(record.ID ?? raw.Id ?? raw.id);
  const consecutivo =
    leerString(record.Consecutivo) ||
    leerString(record.Title) ||
    `ACT-USB-${id.padStart(6, '0')}`;

  const { permisos, otroPermiso } = extraerPermisosYOtro(
    leerMultiChoice(record.Permisos)
  );

  const hasAttachmentsFlag =
    record['{HasAttachments}'] === true ||
    raw.HasAttachments === true ||
    raw.Attachments === true ||
    raw.HasAttachments === 'true';

  const rawAttachments = Array.isArray(record['{Attachments}'])
    ? record['{Attachments}']
    : Array.isArray(raw.Attachments)
      ? (raw.Attachments as Array<{
          Id?: string;
          DisplayName?: string;
          AbsoluteUri?: string;
        }>)
      : [];

  const adjuntos: AdjuntoActaHabilitacion[] | undefined =
    rawAttachments.length > 0
      ? rawAttachments.map((a) => ({
          id: a.Id ?? a.DisplayName ?? '',
          nombre: a.DisplayName ?? '',
          url: a.AbsoluteUri,
        }))
      : undefined;

  return {
    id,
    consecutivo,
    fechaEmision:
      extraerFechaSoloIsoColombia(record.Created) || hoyIsoColombia(),
    colaborador: leerString(record.Colaborador),
    cedula: leerString(record.Cedula),
    correoColaborador: leerString(record.CorreoColaborador),
    cargo: leerString(record.Cargo),
    area: leerString(record.Area),
    sede: leerString(record.Sede),
    equipo: leerString(record.Equipo),
    serial: leerString(record.Serial),
    permisos,
    otroPermiso,
    justificacion: leerString(record.Justificacion),
    tipoVigencia: normalizarTipoVigencia(leerChoice(record.TipoVigencia)),
    fechaInicio: extraerFechaSoloIsoColombia(record.FechaInicio),
    fechaFin: extraerFechaSoloIsoColombia(record.FechaFin),
    jefeNombre: leerString(record.JefeNombre),
    jefeCargo: leerString(raw.JefeCargo),
    jefeCorreo: leerString(record.JefeCorreo),
    responsableTIC: leerString(record.ResponsableTIC),
    tieneAdjuntos: Boolean(hasAttachmentsFlag) || Boolean(adjuntos?.length),
    adjuntos,
  };
}

function construirPayloadSharePoint(
  borrador: BorradorActaHabilitacion,
  consecutivo: string
): Omit<ActasHabilitacionWrite, 'ID'> {
  const permisosValores = construirPermisosSharePoint(
    borrador.permisos,
    borrador.otroPermiso
  );

  const payload: Record<string, unknown> = {
    // Campo obligatorio en SharePoint: siempre Title = Consecutivo
    Title: consecutivo,
    Consecutivo: consecutivo,
    Colaborador: borrador.colaborador.trim(),
    Cedula: borrador.cedula.trim(),
    CorreoColaborador: borrador.correoColaborador.trim(),
    Cargo: borrador.cargo.trim(),
    Area: borrador.area.trim(),
    Sede: borrador.sede.trim(),
    Equipo: borrador.equipo.trim(),
    Serial: borrador.serial.trim(),
    // MultiChoice en el formato esperado por el conector SharePoint Online: [{ Value }]
    Permisos: permisosValores.map((v) => ({ Value: v })),
    Justificacion: borrador.justificacion.trim(),
    // Elección simple en el formato esperado por el conector SharePoint Online: { Value }
    TipoVigencia: { Value: normalizarTipoVigencia(borrador.tipoVigencia) },
    JefeNombre: borrador.jefeNombre.trim(),
    JefeCorreo: borrador.jefeCorreo.trim(),
    ResponsableTIC:
      borrador.responsableTIC.trim() ||
      RESPONSABLE_TIC_ACTA_HABILITACION.nombre,
  };

  // Solo fecha (AAAA-MM-DD, sin desplazamiento horario UTC-5)
  if (borrador.tipoVigencia === 'Temporal') {
    const inicio = extraerFechaSoloIsoColombia(borrador.fechaInicio);
    const fin = extraerFechaSoloIsoColombia(borrador.fechaFin);
    if (inicio) payload.FechaInicio = inicio;
    if (fin) payload.FechaFin = fin;
  }

  return sanitizarPayload(payload);
}

/**
 * Extrae el motivo real devuelto por SharePoint (incluyendo nombre de columna y razón)
 * a partir de errores anidados o JSON devuelto por el conector de Power Apps.
 */
function extraerTextoMensajeSharePoint(valor: unknown, profundidad = 0): string {
  if (profundidad > 5 || valor === null || valor === undefined) return '';

  if (typeof valor === 'string') {
    const limpio = valor.trim();
    if (!limpio) return '';
    const idxLlave = limpio.indexOf('{');
    if (idxLlave >= 0) {
      try {
        const parsed: unknown = JSON.parse(limpio.slice(idxLlave));
        const extraido = extraerTextoMensajeSharePoint(parsed, profundidad + 1);
        if (extraido) return extraido;
      } catch {
        // No es JSON válido; continuar con el texto
      }
    }
    return limpio;
  }

  if (valor instanceof ErrorConector) {
    return valor.detalle.mensajeUsuario;
  }

  if (valor instanceof Error) {
    return extraerTextoMensajeSharePoint(valor.message, profundidad + 1);
  }

  if (typeof valor === 'object') {
    const obj = valor as Record<string, unknown>;
    const odataErr = obj['odata.error'];
    if (odataErr) {
      const m = extraerTextoMensajeSharePoint(odataErr, profundidad + 1);
      if (m) return m;
    }
    for (const clave of ['error', 'innerError', 'response', 'data', 'body']) {
      if (obj[clave] !== undefined) {
        const m = extraerTextoMensajeSharePoint(obj[clave], profundidad + 1);
        if (m) return m;
      }
    }
    for (const clave of ['message', 'Message', 'value', 'error_description']) {
      if (obj[clave] !== undefined) {
        const m = extraerTextoMensajeSharePoint(obj[clave], profundidad + 1);
        if (m) return m;
      }
    }
  }

  return '';
}

function limpiarMotivoSharePointParaUsuario(texto: string): string {
  if (!texto) return '';
  return texto
    .replace(/clientRequestId:\s*[a-zA-Z0-9-]+/gi, '')
    .replace(/serviceRequestId:\s*[a-zA-Z0-9-]+/gi, '')
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, '[token]')
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[correo]')
    .replace(/\s+/g, ' ')
    .trim();
}

function lanzarErrorRealSharePoint(error: unknown, fallback: string): never {
  if (error instanceof ErrorConector) {
    throw error;
  }
  const base = extraerDetalleErrorConector(error, fallback, 'SharePoint');
  const motivoReal = limpiarMotivoSharePointParaUsuario(
    extraerTextoMensajeSharePoint(error)
  );
  const mensajeUsuario = motivoReal
    ? `${fallback} Motivo de SharePoint: ${motivoReal}`
    : base.mensajeUsuario;

  throw new ErrorConector({
    ...base,
    mensajeUsuario,
  });
}

function esErrorColisionConsecutivo(error: unknown): boolean {
  const texto = extraerTextoMensajeSharePoint(error).toLowerCase();
  return (
    texto.includes('duplicate') ||
    texto.includes('duplicad') ||
    texto.includes('already exists') ||
    texto.includes('unique') ||
    texto.includes('único') ||
    texto.includes('409')
  );
}

function extraerBase64Puro(dataUrlOBase64: string): string {
  const idx = dataUrlOBase64.indexOf(',');
  return idx >= 0 ? dataUrlOBase64.slice(idx + 1) : dataUrlOBase64;
}

function convertirUint8ArrayABase64(bytes: Uint8Array): string {
  let binario = '';
  const paso = 0x8000;
  for (let i = 0; i < bytes.length; i += paso) {
    const bloque = bytes.subarray(i, i + paso);
    binario += String.fromCharCode(...bloque);
  }
  return btoa(binario);
}

function base64AUint8Array(b64: string): Uint8Array {
  const limpio = extraerBase64Puro(b64).replace(/\s+/g, '');
  const bin = atob(limpio);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

/**
 * Interpreta la respuesta binaria/base64 de SharePointService.GetAttachmentContent.
 */
async function convertirContenidoAdjuntoABytes(
  contenido: unknown
): Promise<Uint8Array | null> {
  if (!contenido) return null;
  if (contenido instanceof Uint8Array) return contenido;
  if (contenido instanceof ArrayBuffer) return new Uint8Array(contenido);
  if (ArrayBuffer.isView(contenido)) {
    return new Uint8Array(
      contenido.buffer,
      contenido.byteOffset,
      contenido.byteLength
    );
  }
  if (typeof Blob !== 'undefined' && contenido instanceof Blob) {
    return new Uint8Array(await contenido.arrayBuffer());
  }
  if (typeof contenido === 'object') {
    const obj = contenido as Record<string, unknown>;
    if (obj.data !== undefined) {
      return convertirContenidoAdjuntoABytes(obj.data);
    }
    for (const k of ['$content', 'content', 'body']) {
      if (obj[k] !== undefined) {
        return convertirContenidoAdjuntoABytes(obj[k]);
      }
    }
    return null;
  }
  if (typeof contenido === 'string') {
    const str = contenido.trim();
    if (!str) return null;
    if (str.startsWith('{') && str.endsWith('}')) {
      try {
        return await convertirContenidoAdjuntoABytes(JSON.parse(str));
      } catch {
        // Continuar como base64/binario
      }
    }
    try {
      return base64AUint8Array(str);
    } catch {
      const bytes = new Uint8Array(str.length);
      for (let i = 0; i < str.length; i++) {
        bytes[i] = str.charCodeAt(i) & 0xff;
      }
      return bytes;
    }
  }
  return null;
}

async function obtenerAdjuntosListaSp(
  itemId: string
): Promise<{ tablaUsada: string; adjuntos: SPListItemAttachment[] }> {
  const candidatos = [ACTAS_HABILITACION_LIST, ACTAS_HABILITACION_LIST_GUID];
  for (const tabla of candidatos) {
    const res = await SharePointService.GetItemAttachments(
      SHAREPOINT_SITE_URL,
      tabla,
      itemId
    );
    if (res.success && Array.isArray(res.data)) {
      return { tablaUsada: tabla, adjuntos: res.data };
    }
  }
  return { tablaUsada: ACTAS_HABILITACION_LIST, adjuntos: [] };
}

async function reemplazarAdjuntoPdf(
  itemId: number,
  displayName: string,
  base64Contenido: string
): Promise<void> {
  const { tablaUsada, adjuntos } = await obtenerAdjuntosListaSp(String(itemId));
  const pdfsPrevios = adjuntos.filter((a) =>
    (a.DisplayName ?? '').toLowerCase().endsWith('.pdf')
  );
  for (const previo of pdfsPrevios) {
    await SharePointService.DeleteAttachment(
      SHAREPOINT_SITE_URL,
      tablaUsada,
      itemId,
      previo.Id || previo.DisplayName || displayName
    );
  }

  let createRes = await SharePointService.CreateAttachment(
    SHAREPOINT_SITE_URL,
    tablaUsada,
    itemId,
    displayName,
    base64Contenido
  );
  if (!createRes.success && tablaUsada !== ACTAS_HABILITACION_LIST_GUID) {
    createRes = await SharePointService.CreateAttachment(
      SHAREPOINT_SITE_URL,
      ACTAS_HABILITACION_LIST_GUID,
      itemId,
      displayName,
      base64Contenido
    );
  }
  if (!createRes.success) {
    lanzarErrorRealSharePoint(
      createRes.error,
      `No se pudo adjuntar "${displayName}" al acta en SharePoint.`
    );
  }
}

/**
 * Lista todas las actas de habilitación registradas en SharePoint mediante ActasHabilitacionService.
 */
export async function listarActasHabilitacion(): Promise<ActaHabilitacion[]> {
  try {
    const res = await ActasHabilitacionService.getAll({
      orderBy: ['ID desc'],
      top: 500,
    });
    if (!res.success) {
      lanzarErrorRealSharePoint(
        res.error,
        'No se pudieron consultar las actas de habilitación en SharePoint.'
      );
    }
    const items = Array.isArray(res.data) ? res.data : [];
    return items.map((item) => mapRegistroSharePointAActa(item));
  } catch (err) {
    lanzarErrorRealSharePoint(
      err,
      'No se pudieron consultar las actas de habilitación en SharePoint.'
    );
  }
}

/**
 * Carga la lista de adjuntos del ítem en SharePoint (PDF firmado opcional).
 */
export async function cargarAdjuntosActa(
  actaId: string
): Promise<AdjuntoActaHabilitacion[]> {
  if (!actaId || !/^\d+$/.test(actaId)) {
    return [];
  }
  try {
    const { adjuntos: listaSp } = await obtenerAdjuntosListaSp(actaId);
    return listaSp.map((a) => ({
      id: a.Id ?? a.DisplayName ?? '',
      nombre: a.DisplayName ?? '',
      url: a.AbsoluteUri,
    }));
  } catch {
    return [];
  }
}

/**
 * Crea un ítem nuevo asignando el siguiente consecutivo ACT-USB-NNNNNN desde SharePoint
 * y verificando colisiones concurrentes (reintentando hasta MAX_REINTENTOS_CONSECUTIVO veces).
 */
async function crearActaConConsecutivoSeguro(
  borrador: BorradorActaHabilitacion
): Promise<ActasHabilitacionRead> {
  let creado: ActasHabilitacionRead | null = null;
  let consecutivoAsignado = '';

  for (let intento = 1; intento <= MAX_REINTENTOS_CONSECUTIVO; intento++) {
    const existentes = await listarActasHabilitacion();
    consecutivoAsignado = calcularSiguienteConsecutivo(existentes);
    const payload = construirPayloadSharePoint(borrador, consecutivoAsignado);

    const createRes = await ActasHabilitacionService.create(payload);
    if (createRes.success && createRes.data) {
      creado = createRes.data;
      break;
    }

    if (
      esErrorColisionConsecutivo(createRes.error) &&
      intento < MAX_REINTENTOS_CONSECUTIVO
    ) {
      continue;
    }

    lanzarErrorRealSharePoint(
      createRes.error,
      'No se pudo crear el acta de habilitación en SharePoint.'
    );
  }

  if (!creado) {
    throw new Error(
      'No se pudo asignar un consecutivo único debido a múltiples creaciones simultáneas. Intenta guardar nuevamente.'
    );
  }

  // Verificación post-creación por si dos usuarios crearon con el mismo consecutivo a la vez
  const idCreado = Number(creado.ID);
  if (Number.isFinite(idCreado) && idCreado > 0) {
    for (let reintento = 1; reintento <= MAX_REINTENTOS_CONSECUTIVO; reintento++) {
      const dupRes = await ActasHabilitacionService.getAll({
        filter: `Consecutivo eq '${consecutivoAsignado.replace(/'/g, "''")}'`,
        orderBy: ['ID asc'],
        top: 10,
      });
      const duplicados =
        dupRes.success && Array.isArray(dupRes.data) ? dupRes.data : [];
      if (duplicados.length <= 1) {
        break;
      }

      const menorId = Math.min(
        ...duplicados
          .map((d) => Number(d.ID))
          .filter((n) => Number.isFinite(n) && n > 0)
      );
      if (idCreado <= menorId) {
        break;
      }

      const actuales = await listarActasHabilitacion();
      const nuevoConsecutivo = calcularSiguienteConsecutivo(actuales);
      const updRes = await ActasHabilitacionService.update(String(idCreado), {
        Title: nuevoConsecutivo,
        Consecutivo: nuevoConsecutivo,
      });
      if (!updRes.success || !updRes.data) {
        lanzarErrorRealSharePoint(
          updRes.error,
          `Se detectó colisión en el consecutivo ${consecutivoAsignado} y no se pudo reasignar uno nuevo.`
        );
      }
      creado = updRes.data;
      consecutivoAsignado = nuevoConsecutivo;
    }
  }

  return creado;
}

/**
 * Crea o actualiza un acta de habilitación en SharePoint (sin enviar ni leer columnas de seguimiento ni fechas de firma).
 */
export async function guardarActaHabilitacion(
  borrador: BorradorActaHabilitacion,
  opciones?: {
    actasExistentes?: ReadonlyArray<Pick<ActaHabilitacion, 'consecutivo'>>;
  }
): Promise<ActaHabilitacion> {
  try {
    let registroGuardado: ActasHabilitacionRead;

    if (borrador.id && /^\d+$/.test(borrador.id)) {
      const consecutivo =
        borrador.consecutivo?.trim() ||
        calcularSiguienteConsecutivo(opciones?.actasExistentes ?? []);
      const payload = construirPayloadSharePoint(borrador, consecutivo);
      const res = await ActasHabilitacionService.update(borrador.id, payload);
      if (!res.success || !res.data) {
        lanzarErrorRealSharePoint(
          res.error,
          'No se pudo actualizar el acta de habilitación en SharePoint.'
        );
      }
      registroGuardado = res.data;
    } else {
      registroGuardado = await crearActaConConsecutivoSeguro(borrador);
    }

    const acta = mapRegistroSharePointAActa(registroGuardado);
    acta.jefeCargo = borrador.jefeCargo.trim();

    if (acta.id && /^\d+$/.test(acta.id)) {
      const adjuntos = await cargarAdjuntosActa(acta.id);
      acta.adjuntos = adjuntos;
      acta.tieneAdjuntos = adjuntos.length > 0;
    }

    notificarCambiosActasHabilitacion();
    return acta;
  } catch (err) {
    lanzarErrorRealSharePoint(
      err,
      'No se pudo guardar el acta de habilitación en SharePoint.'
    );
  }
}

/**
 * Adjunta el PDF firmado (opcional, máx. 30 MB) al ítem del acta en SharePoint.
 */
export async function adjuntarPdfFirmadoActa(
  actaId: string,
  consecutivo: string,
  archivo: File
): Promise<AdjuntoActaHabilitacion[]> {
  const errorArchivo = validarArchivoPdfFirmado(archivo);
  if (errorArchivo) {
    throw new Error(errorArchivo);
  }

  const itemIdNum = Number(actaId);
  if (!Number.isFinite(itemIdNum) || itemIdNum <= 0) {
    throw new Error(
      'Guarda primero el acta en SharePoint antes de adjuntar el PDF firmado.'
    );
  }

  try {
    const buffer = await archivo.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    const nombreSeguro = NOMBRE_ADJUNTO_PDF_FIRMADO(consecutivo);

    await reemplazarAdjuntoPdf(
      itemIdNum,
      nombreSeguro,
      convertirUint8ArrayABase64(bytes)
    );

    const adjuntos = await cargarAdjuntosActa(actaId);
    notificarCambiosActasHabilitacion();
    return adjuntos;
  } catch (err) {
    lanzarErrorRealSharePoint(
      err,
      'No se pudo adjuntar el PDF del acta firmada en SharePoint.'
    );
  }
}

/**
 * Recupera el PDF firmado adjunto de un acta desde SharePoint si existe.
 */
export async function obtenerPdfAdjuntoActa(
  acta: Pick<ActaHabilitacion, 'id' | 'consecutivo'>
): Promise<{ nombre: string; bytes: Uint8Array } | null> {
  const itemIdNum = Number(acta.id);
  if (!Number.isFinite(itemIdNum) || itemIdNum <= 0) return null;

  const { tablaUsada, adjuntos } = await obtenerAdjuntosListaSp(acta.id);
  const pdfAdj = adjuntos.find((a) =>
    (a.DisplayName ?? '').toLowerCase().endsWith('.pdf')
  );
  if (!pdfAdj) return null;

  const attId = pdfAdj.Id || pdfAdj.DisplayName || '';
  if (!attId) return null;

  const contentRes = await SharePointService.GetAttachmentContent(
    SHAREPOINT_SITE_URL,
    tablaUsada,
    itemIdNum,
    attId
  );
  if (!contentRes.success || !contentRes.data) return null;

  const bytes = await convertirContenidoAdjuntoABytes(contentRes.data);
  if (!bytes || bytes.length === 0) return null;

  return {
    nombre: pdfAdj.DisplayName || NOMBRE_ADJUNTO_PDF_FIRMADO(acta.consecutivo),
    bytes,
  };
}

function extraerJobTitleUsuario(data: unknown): string {
  if (!data || typeof data !== 'object') return '';
  const rec = data as Record<string, unknown>;
  const valor = rec.jobTitle ?? rec.JobTitle;
  return typeof valor === 'string' ? valor.trim() : '';
}

/**
 * Consulta en Office 365 Users (Manager_V2, con respaldo en UserProfile_V2) el cargo (jobTitle)
 * del jefe directo del colaborador seleccionado. Si no existe o no responde, retorna ''.
 */
export async function consultarCargoJefeEnDirectorio(opciones: {
  colaboradorIdOUrn: string;
  jefeIdOUrn?: string;
}): Promise<string> {
  const colaborador = opciones.colaboradorIdOUrn.trim();
  const jefe = (opciones.jefeIdOUrn ?? '').trim();
  if (!colaborador && !jefe) return '';

  if (colaborador) {
    try {
      const resManager = await Office365UsersService.Manager_V2(
        colaborador,
        'id,displayName,mail,userPrincipalName,jobTitle'
      );
      if (resManager.success && resManager.data) {
        const cargo = extraerJobTitleUsuario(resManager.data);
        if (cargo) return cargo;
      }
    } catch {
      // Si el colaborador no tiene jefe en el directorio o falla el conector, intentar respaldo por jefe.
    }
  }

  if (jefe) {
    try {
      const resPerfil = await Office365UsersService.UserProfile_V2(
        jefe,
        'id,jobTitle'
      );
      if (resPerfil.success && resPerfil.data) {
        const cargo = extraerJobTitleUsuario(resPerfil.data);
        if (cargo) return cargo;
      }
    } catch {
      // Si el directorio no devuelve cargo, dejar vacío sin bloquear el formulario.
    }
  }

  return '';
}
