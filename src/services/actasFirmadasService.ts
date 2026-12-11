import { Actas_FirmadasService } from '../generated/services/Actas_FirmadasService';
import { Relacion_EntregasService } from '../generated/services/Relacion_EntregasService';
import { SharePointService } from '../generated/services/SharePointService';
import type {
  DatosSubidaActa,
  RegistroActaFirmada,
  ResumenEstadoActas,
} from '../data/actasFirmadasTypes';
import type { EntregaEquipo } from '../data/types';

const SHAREPOINT_SITE_URL =
  'https://contoso.sharepoint.example.com/sites/ContosoTIC';
const SITE_RELATIVE_PREFIX = '/sites/ContosoTIC';
const ACTAS_FIRMADAS_LIBRARY = 'Actas_Firmadas';
const SHAREPOINT_RELACION_ENTREGAS_TABLE = 'Relacion-Entregas';
const MIME_PDF = 'application/pdf';

const STORAGE_META_KEY = 'contoso_actas_firmadas_metadata_v1';
const DB_NAME = 'contoso_actas_firmadas_db';
const DB_STORE = 'archivos_pdf';
const DB_VERSION = 1;

/**
 * Suscriptores a cambios en actas firmadas para reactividad inmediata.
 */
type ListenerActas = () => void;
const listeners = new Set<ListenerActas>();

export function suscribirCambiosActas(listener: ListenerActas): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notificarCambios(): void {
  listeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // Ignorar errores en suscriptores individuales
    }
  });
}

/**
 * Convierte un número de bytes a una cadena legible (KB, MB).
 */
export function formatearTamanoBytes(bytes: number | undefined): string {
  if (
    bytes === undefined ||
    bytes === null ||
    bytes < 0 ||
    Number.isNaN(bytes)
  ) {
    return '0 KB';
  }
  if (bytes === 0) return '0 KB';
  const k = 1024;
  const dm = 1;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(dm))} ${sizes[i] || 'KB'}`;
}

/**
 * Convierte un archivo a Base64 puro (sin prefijo data URI).
 */
export function toBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => {
      const result = reader.result as string;
      const commaIndex = result.indexOf(',');
      resolve(commaIndex >= 0 ? result.slice(commaIndex + 1) : result);
    };
    reader.onerror = (error) => reject(error);
  });
}

/**
 * Convierte Base64 a Blob para descarga directa o visualización.
 */
export function base64ToBlob(
  base64Data: string,
  mimeType = MIME_PDF
): Blob {
  const clean = base64Data.includes(',')
    ? (base64Data.split(',')[1] ?? base64Data)
    : base64Data;
  const binaryString = atob(clean.trim().replace(/\s+/g, ''));
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

/**
 * Convierte cualquier respuesta binaria devuelta por el conector de SharePoint
 * a un Blob con tipo application/pdf.
 */
export function convertirContenidoABlobPdf(respuesta: unknown): Blob {
  if (respuesta instanceof Blob) {
    return respuesta.type === MIME_PDF
      ? respuesta
      : new Blob([respuesta], { type: MIME_PDF });
  }
  if (respuesta instanceof Uint8Array || respuesta instanceof ArrayBuffer) {
    return new Blob([respuesta as BlobPart], { type: MIME_PDF });
  }
  if (ArrayBuffer.isView(respuesta)) {
    return new Blob([respuesta.buffer as BlobPart], { type: MIME_PDF });
  }
  if (typeof respuesta === 'object' && respuesta !== null) {
    const obj = respuesta as Record<string, unknown>;
    if (obj.data instanceof Uint8Array || obj.data instanceof ArrayBuffer) {
      return new Blob([obj.data as BlobPart], { type: MIME_PDF });
    }
    if (typeof obj.$content === 'string') {
      const limpia = obj.$content
        .replace(/^data:[^;]+;base64,/, '')
        .replace(/\s+/g, '');
      return base64ToBlob(limpia, MIME_PDF);
    }
    if (typeof obj.body === 'string') {
      return convertirContenidoABlobPdf(obj.body);
    }
    if (typeof obj.content === 'string') {
      return convertirContenidoABlobPdf(obj.content);
    }
  }
  if (typeof respuesta === 'string') {
    const str = respuesta.trim();
    if (str.startsWith('{') && str.endsWith('}')) {
      try {
        const parsed = JSON.parse(str) as unknown;
        return convertirContenidoABlobPdf(parsed);
      } catch {
        // Continuar si no es JSON válido
      }
    }
    if (str.startsWith('%PDF')) {
      const len = str.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) {
        bytes[i] = str.charCodeAt(i) & 0xff;
      }
      return new Blob([bytes], { type: MIME_PDF });
    }
    try {
      const limpia = str
        .replace(/^data:[^;]+;base64,/, '')
        .replace(/\s+/g, '');
      return base64ToBlob(limpia, MIME_PDF);
    } catch {
      const len = str.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) {
        bytes[i] = str.charCodeAt(i) & 0xff;
      }
      return new Blob([bytes], { type: MIME_PDF });
    }
  }
  throw new Error('Formato de archivo PDF no válido.');
}

/**
 * Descarga programáticamente un Blob en el navegador usando <a download="...">.
 */
export function descargarBlob(blob: Blob, nombreArchivo: string): void {
  const url = URL.createObjectURL(blob);
  try {
    const enlace = document.createElement('a');
    enlace.href = url;
    enlace.download = nombreArchivo;
    enlace.style.display = 'none';
    document.body.appendChild(enlace);
    enlace.click();
    document.body.removeChild(enlace);
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 15000);
  }
}

/**
 * Limpia y normaliza el identificador de placa para el nombre de archivo ACTA-placa-R1.pdf.
 */
function normalizarPlacaParaArchivo(
  placa?: string,
  entregaId?: string | number
): string {
  const candidato = (placa || '').trim() || String(entregaId || 'SINCODIGO').trim();
  const limpio = candidato
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return limpio || 'SINCODIGO';
}

/**
 * Genera el nombre de archivo estandarizado de Contoso TIC para el acta firmada: ACTA-placa-R1.pdf.
 */
export function generarNombreArchivoActa(
  placa?: string,
  entregaId?: string | number
): string {
  const placaLimpia = normalizarPlacaParaArchivo(placa, entregaId);
  return `ACTA-${placaLimpia}-R1.pdf`;
}

/**
 * Construye la ruta server-relative en SharePoint para un archivo dentro de Actas_Firmadas.
 */
export function construirRutaServerRelativeActaFirmada(
  nombreArchivo: string
): string {
  const limpio = nombreArchivo.replace(/^\/+/, '');
  return `${SITE_RELATIVE_PREFIX}/${ACTAS_FIRMADAS_LIBRARY}/${limpio}`;
}

/**
 * Genera las variantes de ruta (relativa al sitio y server-relative) para consultar
 * el archivo con SharePointService.GetFileContentByPath sin usar una URL directa.
 */
function generarCandidatosRutaSharePoint(rutaOriginal: string): string[] {
  const limpia = rutaOriginal.trim();
  if (!limpia) return [];

  // Si por error llegara con dominio completo, extraer únicamente el pathname
  let pathname = limpia;
  if (/^https?:\/\//i.test(pathname)) {
    try {
      pathname = decodeURIComponent(new URL(pathname).pathname);
    } catch {
      // Conservar original
    }
  }

  const conSlash = pathname.startsWith('/') ? pathname : `/${pathname}`;
  const prefixLower = SITE_RELATIVE_PREFIX.toLowerCase();
  const relativaAlSitio = conSlash.toLowerCase().startsWith(prefixLower + '/')
    ? conSlash.slice(SITE_RELATIVE_PREFIX.length)
    : conSlash;
  const sinSlashInicial = relativaAlSitio.replace(/^\/+/, '');
  const serverRelative = conSlash.toLowerCase().startsWith(prefixLower + '/')
    ? conSlash
    : `${SITE_RELATIVE_PREFIX}${relativaAlSitio}`;

  return Array.from(
    new Set([relativaAlSitio, sinSlashInicial, serverRelative].filter(Boolean))
  );
}

/**
 * Traduce errores del conector de SharePoint a un mensaje breve y claro para el usuario.
 */
function clasificarErrorSharePoint(err: unknown): string {
  const raw =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : JSON.stringify(err ?? '');
  const lower = raw.toLowerCase();

  if (
    lower.includes('404') ||
    lower.includes('not found') ||
    lower.includes('no existe') ||
    lower.includes('file not found') ||
    lower.includes('item does not exist')
  ) {
    return 'El archivo no existe en SharePoint.';
  }
  if (
    lower.includes('401') ||
    lower.includes('403') ||
    lower.includes('unauthorized') ||
    lower.includes('forbidden') ||
    lower.includes('access denied') ||
    lower.includes('acceso denegado') ||
    lower.includes('permiso')
  ) {
    return 'No tienes permiso para acceder a este archivo.';
  }
  return 'No se pudo obtener el archivo desde SharePoint.';
}

// ----------------------------------------------------------------------
// GESTOR DE BASE DE DATOS INDEXEDDB PARA CACHÉ LOCAL DE APOYO
// ----------------------------------------------------------------------
function abrirIndexedDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      reject(new Error('IndexedDB no está disponible en este entorno.'));
      return;
    }
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(DB_STORE)) {
        db.createObjectStore(DB_STORE, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function guardarArchivoEnIDB(id: string, base64: string): Promise<void> {
  try {
    const db = await abrirIndexedDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(DB_STORE, 'readwrite');
      const store = tx.objectStore(DB_STORE);
      const req = store.put({ id, base64 });
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn('No se pudo guardar archivo binario en IndexedDB:', err);
  }
}

async function eliminarArchivoDeIDB(id: string): Promise<void> {
  try {
    const db = await abrirIndexedDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(DB_STORE, 'readwrite');
      const store = tx.objectStore(DB_STORE);
      const req = store.delete(id);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // Silencioso
  }
}

// ----------------------------------------------------------------------
// GESTIÓN DE METADATOS EN LOCALSTORAGE
// ----------------------------------------------------------------------
function leerMetadatosDeStorage(): RegistroActaFirmada[] {
  try {
    const raw = localStorage.getItem(STORAGE_META_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function guardarMetadatosEnStorage(items: RegistroActaFirmada[]): void {
  try {
    localStorage.setItem(STORAGE_META_KEY, JSON.stringify(items));
    notificarCambios();
  } catch (err) {
    console.error('Error al persistir metadatos de actas firmadas:', err);
  }
}

// ----------------------------------------------------------------------
// SERVICIOS PÚBLICOS DE ACTAS FIRMADAS
// ----------------------------------------------------------------------

// Caché en memoria de actas detectadas desde SharePoint
let cacheActasSharePoint: Record<string, RegistroActaFirmada> = {};

/**
 * Extrae el nombre de archivo desde una ruta si está disponible, o genera ACTA-placa-R1.pdf.
 */
function extraerNombreDesdeRuta(
  ruta: string | undefined,
  placa: string | undefined,
  entregaId: string | number
): string {
  if (ruta && ruta.trim()) {
    const segmentos = ruta.trim().split('/').filter(Boolean);
    const ultimo = segmentos[segmentos.length - 1];
    if (ultimo && ultimo.toLowerCase().endsWith('.pdf')) {
      return ultimo;
    }
  }
  return generarNombreArchivoActa(placa, entregaId);
}

/**
 * Registra o sincroniza las actas detectadas desde la lista de entregas de SharePoint.
 * Usa ActaFirmadaRuta como fuente principal y RutaPdf como respaldo.
 */
export function sincronizarActasDesdeEntregas(
  entregas: EntregaEquipo[]
): Record<string, RegistroActaFirmada> {
  const nuevoMapa: Record<string, RegistroActaFirmada> = {};
  for (const e of entregas) {
    if (!e.id) continue;
    const actaFirmadaRuta = e.actaFirmadaRuta?.trim() || '';
    const rutaPdfRespaldo = e.rutaPdf?.trim() || '';
    const tieneFirmada =
      Boolean(actaFirmadaRuta) ||
      Boolean(e.tieneActaFirmada) ||
      Boolean(e.adjuntos && e.adjuntos.length > 0) ||
      (e.estadoFirma === 'Firmado' && Boolean(rutaPdfRespaldo));

    if (tieneFirmada) {
      const rutaEfectiva = actaFirmadaRuta || rutaPdfRespaldo;
      const nombreArchivo = extraerNombreDesdeRuta(
        actaFirmadaRuta,
        e.placaActivo,
        e.id
      );
      nuevoMapa[String(e.id)] = {
        id: `sp-acta-${e.id}`,
        entregaId: String(e.id),
        empleadoNombre: e.responsable,
        placa: e.placaActivo,
        correoUsuario: e.correoColaborador || e.correo,
        nombreArchivo,
        tamanoBytes: 0,
        tamanoLegible: 'PDF en SharePoint',
        fechaSubida: e.fechaFirma || e.fechaEntrega || new Date().toISOString(),
        subidoPor: e.firmadoPor || 'SharePoint',
        actaFirmadaRuta: actaFirmadaRuta || undefined,
        rutaPdf: rutaPdfRespaldo || undefined,
        fileUrl: rutaEfectiva || undefined,
        version: 1,
        activo: true,
      };
    }
  }
  cacheActasSharePoint = nuevoMapa;
  return nuevoMapa;
}

/**
 * Consulta todas las versiones de actas firmadas asociadas a una entrega específica.
 * En una sesión nueva, reconstruye el registro desde Relacion-Entregas (ActaFirmadaRuta / RutaPdf)
 * y/o desde la biblioteca Actas_Firmadas en SharePoint.
 */
export async function listarActasPorEntrega(
  entregaId: string | number
): Promise<RegistroActaFirmada[]> {
  const strId = String(entregaId);
  const enCache = cacheActasSharePoint[strId];

  const todasLocales = leerMetadatosDeStorage();
  const locales = todasLocales
    .filter((a) => a.entregaId === strId)
    .sort((a, b) => b.version - a.version)
    .map((a) => ({
      ...a,
      placa: a.placa || enCache?.placa,
      correoUsuario: a.correoUsuario || enCache?.correoUsuario,
      actaFirmadaRuta: a.actaFirmadaRuta || enCache?.actaFirmadaRuta,
      rutaPdf: a.rutaPdf || enCache?.rutaPdf,
    }));

  if (locales.length > 0) {
    return locales;
  }

  // En una sesión nueva: consultar el registro actualizado en Relacion-Entregas si es ID numérico
  if (Number.isInteger(Number(strId)) && Number(strId) > 0) {
    try {
      const itemRes = await Relacion_EntregasService.get(strId);
      if (itemRes.success && itemRes.data) {
        const rec = itemRes.data;
        const actaFirmadaRuta = (rec.ActaFirmadaRuta ?? '').trim();
        const rutaPdf = (rec.RutaPDF ?? '').trim();
        const placa = (rec.PLACA ?? '').trim();
        const responsable = (rec.RESPONSABLE ?? '').trim() || 'Empleado';
        const correo = (
          rec.CorreoColaborador ??
          rec.CORREO ??
          ''
        ).trim();
        const tieneAdjuntos = Boolean(rec['{HasAttachments}']);
        const estadoFirmaVal =
          typeof rec.EstadoFirma === 'object' && rec.EstadoFirma !== null
            ? (rec.EstadoFirma as { Value?: string }).Value ?? ''
            : '';

        if (
          actaFirmadaRuta ||
          tieneAdjuntos ||
          (estadoFirmaVal === 'Firmado' && rutaPdf)
        ) {
          const nombreArchivo = extraerNombreDesdeRuta(
            actaFirmadaRuta,
            placa,
            strId
          );
          const registroRemoto: RegistroActaFirmada = {
            id: `sp-acta-${strId}`,
            entregaId: strId,
            empleadoNombre: responsable,
            placa: placa || undefined,
            correoUsuario: correo || undefined,
            nombreArchivo,
            tamanoBytes: 0,
            tamanoLegible: 'PDF en SharePoint',
            fechaSubida:
              rec.FechaFirma ||
              rec.Modified ||
              rec.FECHA_ENTREGA ||
              new Date().toISOString(),
            subidoPor: rec.FirmadoPor || 'SharePoint',
            actaFirmadaRuta: actaFirmadaRuta || undefined,
            rutaPdf: rutaPdf || undefined,
            version: 1,
            activo: true,
          };
          cacheActasSharePoint[strId] = registroRemoto;
          return [registroRemoto];
        }
      }
    } catch {
      // Continuar con caché o respaldo
    }
  }

  if (enCache) {
    return [enCache];
  }

  return [];
}

/**
 * Obtiene el acta firmada activa (la versión más reciente) de una entrega.
 */
export async function obtenerUltimaActaFirmada(
  entregaId: string | number
): Promise<RegistroActaFirmada | null> {
  const lista = await listarActasPorEntrega(entregaId);
  return lista.find((a) => a.activo) || lista[0] || null;
}

/**
 * Devuelve un mapa indexado por entregaId con su última acta firmada (para consultas en lote o tablas).
 */
export function obtenerMapaEstadoActas(
  entregas?: EntregaEquipo[]
): Record<string, RegistroActaFirmada> {
  if (entregas && entregas.length > 0) {
    sincronizarActasDesdeEntregas(entregas);
  }

  const mapa: Record<string, RegistroActaFirmada> = { ...cacheActasSharePoint };

  const todas = leerMetadatosDeStorage();
  for (const acta of todas) {
    const actual = mapa[acta.entregaId];
    if (
      !actual ||
      (acta.activo && !actual.activo) ||
      acta.version >= actual.version
    ) {
      mapa[acta.entregaId] = {
        ...acta,
        placa: acta.placa || actual?.placa,
        correoUsuario: acta.correoUsuario || actual?.correoUsuario,
        actaFirmadaRuta: acta.actaFirmadaRuta || actual?.actaFirmadaRuta,
        rutaPdf: acta.rutaPdf || actual?.rutaPdf,
      };
    }
  }

  return mapa;
}

/**
 * Calcula el resumen global de actas para KPIs y trazabilidad general.
 */
export function calcularResumenActas(
  totalEntregas: number,
  entregas?: EntregaEquipo[]
): ResumenEstadoActas {
  const mapa = obtenerMapaEstadoActas(entregas);
  const totalFirmadas = Object.keys(mapa).length;
  const totalPendientes = Math.max(0, totalEntregas - totalFirmadas);
  const porcentaje =
    totalEntregas > 0 ? Math.round((totalFirmadas / totalEntregas) * 100) : 0;

  return {
    totalEntregas,
    totalFirmadas,
    totalPendientes,
    porcentajeFirmadas: porcentaje,
  };
}

/**
 * Elimina cualquier archivo previo con el mismo nombre en la biblioteca Actas_Firmadas
 * antes de crear el nuevo PDF para evitar duplicados.
 */
async function eliminarArchivoExistenteEnActasFirmadas(
  nombreArchivo: string
): Promise<void> {
  const candidatos = [
    `/${ACTAS_FIRMADAS_LIBRARY}/${nombreArchivo}`,
    `${ACTAS_FIRMADAS_LIBRARY}/${nombreArchivo}`,
    `${SITE_RELATIVE_PREFIX}/${ACTAS_FIRMADAS_LIBRARY}/${nombreArchivo}`,
  ];

  for (const ruta of candidatos) {
    try {
      const metaRes = await SharePointService.GetFileMetadataByPath(
        SHAREPOINT_SITE_URL,
        ruta
      );
      if (metaRes.success && metaRes.data?.Id) {
        await SharePointService.DeleteFile(
          SHAREPOINT_SITE_URL,
          metaRes.data.Id
        );
        break;
      }
    } catch {
      // Si el archivo no existe aún, continuar silenciosamente
    }
  }

  // Verificación adicional mediante Actas_FirmadasService por nombre de archivo
  try {
    const listaRes = await Actas_FirmadasService.getAll({ top: 500 });
    if (listaRes.success && Array.isArray(listaRes.data)) {
      const nombreLower = nombreArchivo.toLowerCase();
      const sinExtensionLower = nombreLower.replace(/\.pdf$/i, '');
      const duplicados = listaRes.data.filter((item) => {
        const fileExt = (item['{FilenameWithExtension}'] ?? '').toLowerCase();
        const nameOnly = (item['{Name}'] ?? '').toLowerCase();
        const title = (item.Title ?? '').toLowerCase();
        return (
          fileExt === nombreLower ||
          nameOnly === sinExtensionLower ||
          title === nombreLower
        );
      });
      for (const dup of duplicados) {
        if (dup['{Identifier}']) {
          try {
            await SharePointService.DeleteFile(
              SHAREPOINT_SITE_URL,
              dup['{Identifier}']
            );
            continue;
          } catch {
            // Intentar con delete de lista
          }
        }
        if (dup.ID !== undefined) {
          try {
            await Actas_FirmadasService.delete(String(dup.ID));
          } catch {
            // Ignorar si ya fue eliminado por DeleteFile
          }
        }
      }
    }
  } catch {
    // Ignorar si la consulta general no está disponible
  }
}

/**
 * Sube manualmente un acta de entrega firmada en formato PDF:
 * a) Elimina antes cualquier archivo con el mismo nombre en Actas_Firmadas para evitar duplicados.
 * b) Crea el archivo ACTA-placa-R1.pdf en Actas_Firmadas y llena sus columnas.
 * c) Agrega el mismo PDF como archivo adjunto del elemento en Relacion-Entregas.
 * d) Guarda en ActaFirmadaRuta la ruta server-relative del archivo.
 */
export async function cargarActaFirmada({
  entregaId,
  empleadoNombre,
  placa,
  correoUsuario,
  archivo,
  subidoPor,
  observaciones,
}: DatosSubidaActa): Promise<RegistroActaFirmada> {
  if (!archivo) {
    throw new Error('Debe seleccionar un archivo PDF para continuar.');
  }

  if (
    archivo.type !== MIME_PDF &&
    !archivo.name.toLowerCase().endsWith('.pdf')
  ) {
    throw new Error('Solo se permiten archivos en formato PDF.');
  }

  const tamanoBytes = archivo.size;
  if (tamanoBytes > 30 * 1024 * 1024) {
    throw new Error('El archivo excede el tamaño máximo permitido de 30 MB.');
  }

  const strEntregaId = String(entregaId);
  const itemIdNumerico = Number(strEntregaId);
  const esIdValido =
    Number.isSafeInteger(itemIdNumerico) && itemIdNumerico > 0;

  let placaFinal = (placa ?? '').trim();
  let usuarioFinal = (empleadoNombre ?? '').trim();
  let correoFinal = (correoUsuario ?? '').trim();
  let rutaPdfExistente = '';

  // Completar datos desde Relacion-Entregas si falta alguno
  if (esIdValido && (!placaFinal || !correoFinal || !usuarioFinal)) {
    try {
      const entregaRes = await Relacion_EntregasService.get(strEntregaId);
      if (entregaRes.success && entregaRes.data) {
        placaFinal = placaFinal || (entregaRes.data.PLACA ?? '').trim();
        usuarioFinal =
          usuarioFinal || (entregaRes.data.RESPONSABLE ?? '').trim();
        correoFinal =
          correoFinal ||
          (
            entregaRes.data.CorreoColaborador ??
            entregaRes.data.CORREO ??
            ''
          ).trim();
        rutaPdfExistente = (entregaRes.data.RutaPDF ?? '').trim();
      }
    } catch {
      // Continuar con los datos recibidos por parámetro
    }
  }

  const nombreArchivo = generarNombreArchivoActa(placaFinal, strEntregaId);
  const actaFirmadaRuta =
    construirRutaServerRelativeActaFirmada(nombreArchivo);
  const fechaFirmaIso = new Date().toISOString();
  const base64File = await toBase64(archivo);

  // a. Eliminar antes cualquier archivo con el mismo nombre en Actas_Firmadas para evitar duplicados
  await eliminarArchivoExistenteEnActasFirmadas(nombreArchivo);

  // b. Crear el archivo ACTA-placa-R1.pdf en Actas_Firmadas y llenar sus columnas
  let fileItemId: number | undefined;
  let subidoABiblioteca = false;
  let errorCreacion: unknown = null;

  for (const folderPath of [
    ACTAS_FIRMADAS_LIBRARY,
    `/${ACTAS_FIRMADAS_LIBRARY}`,
  ]) {
    try {
      const creacionRes = await SharePointService.CreateFile(
        SHAREPOINT_SITE_URL,
        folderPath,
        nombreArchivo,
        base64File
      );
      if (creacionRes.success) {
        subidoABiblioteca = true;
        fileItemId = creacionRes.data?.ItemId;
        break;
      }
      errorCreacion = creacionRes.error;
    } catch (err) {
      errorCreacion = err;
    }
  }

  // Si aún existía el archivo y CreateFile devolvió conflicto, sobrescribir con UpdateFile
  if (!subidoABiblioteca) {
    for (const ruta of [
      `/${ACTAS_FIRMADAS_LIBRARY}/${nombreArchivo}`,
      `${ACTAS_FIRMADAS_LIBRARY}/${nombreArchivo}`,
    ]) {
      try {
        const existente = await SharePointService.GetFileMetadataByPath(
          SHAREPOINT_SITE_URL,
          ruta
        );
        if (existente.success && existente.data?.Id) {
          const upd = await SharePointService.UpdateFile(
            SHAREPOINT_SITE_URL,
            existente.data.Id,
            base64File
          );
          if (upd.success) {
            subidoABiblioteca = true;
            fileItemId = existente.data.ItemId;
            break;
          }
          errorCreacion = upd.error;
        }
      } catch (err) {
        errorCreacion = err;
      }
    }
  }

  if (!subidoABiblioteca) {
    const detalle =
      errorCreacion instanceof Error
        ? errorCreacion.message
        : typeof errorCreacion === 'object' &&
            errorCreacion !== null &&
            'message' in errorCreacion &&
            typeof (errorCreacion as { message?: unknown }).message === 'string'
          ? (errorCreacion as { message: string }).message
          : '';
    throw new Error(
      detalle
        ? `No se pudo crear el archivo PDF en la biblioteca Actas_Firmadas de SharePoint (${detalle}).`
        : 'No se pudo crear el archivo PDF en la biblioteca Actas_Firmadas de SharePoint. Verifica que la biblioteca Actas_Firmadas ya esté creada en SharePoint y que hayas abierto la app desde el enlace de Power Apps.'
    );
  }

  if (!fileItemId) {
    for (const ruta of [
      `/${ACTAS_FIRMADAS_LIBRARY}/${nombreArchivo}`,
      `${ACTAS_FIRMADAS_LIBRARY}/${nombreArchivo}`,
    ]) {
      try {
        const meta = await SharePointService.GetFileMetadataByPath(
          SHAREPOINT_SITE_URL,
          ruta
        );
        if (meta.success && meta.data?.ItemId) {
          fileItemId = meta.data.ItemId;
          break;
        }
      } catch {
        // Continuar
      }
    }
  }

  if (fileItemId) {
    const metadatosBiblioteca = {
      Title: nombreArchivo,
      Placa: placaFinal || normalizarPlacaParaArchivo(placaFinal, strEntregaId),
      RelacionEntregaID: esIdValido ? itemIdNumerico : undefined,
      Usuario: usuarioFinal || 'Colaborador',
      CorreoUsuario: correoFinal,
      FechaFirma: fechaFirmaIso,
      Estado: {
        Value: 'Firmado',
        '@odata.type':
          '#Microsoft.Azure.Connectors.SharePoint.SPListExpandedReference',
      },
    };

    try {
      const updateLibRes = await Actas_FirmadasService.update(
        String(fileItemId),
        metadatosBiblioteca
      );
      if (!updateLibRes.success) {
        await SharePointService.PatchFileItem(
          SHAREPOINT_SITE_URL,
          ACTAS_FIRMADAS_LIBRARY,
          fileItemId,
          metadatosBiblioteca
        );
      }
    } catch {
      try {
        await SharePointService.PatchFileItem(
          SHAREPOINT_SITE_URL,
          ACTAS_FIRMADAS_LIBRARY,
          fileItemId,
          metadatosBiblioteca
        );
      } catch (errPatch) {
        console.warn(
          'Aviso: no se pudieron actualizar todas las columnas de Actas_Firmadas:',
          errPatch
        );
      }
    }
  }

  // c. Agregar el mismo PDF como archivo adjunto del elemento en Relacion-Entregas
  if (esIdValido) {
    try {
      const adjuntosActuales = await SharePointService.GetItemAttachments(
        SHAREPOINT_SITE_URL,
        SHAREPOINT_RELACION_ENTREGAS_TABLE,
        strEntregaId
      );
      if (adjuntosActuales.success && Array.isArray(adjuntosActuales.data)) {
        const existente = adjuntosActuales.data.find(
          (att) =>
            (att.DisplayName ?? '').toLowerCase() ===
              nombreArchivo.toLowerCase() ||
            (att.Id ?? '').toLowerCase() === nombreArchivo.toLowerCase()
        );
        if (existente) {
          await SharePointService.DeleteAttachment(
            SHAREPOINT_SITE_URL,
            SHAREPOINT_RELACION_ENTREGAS_TABLE,
            itemIdNumerico,
            existente.Id || existente.DisplayName || nombreArchivo
          );
        }
      }
    } catch {
      // Continuar con CreateAttachment
    }

    try {
      await SharePointService.CreateAttachment(
        SHAREPOINT_SITE_URL,
        SHAREPOINT_RELACION_ENTREGAS_TABLE,
        itemIdNumerico,
        nombreArchivo,
        base64File
      );
    } catch (errAttach) {
      console.warn(
        'Aviso: no se pudo adjuntar el PDF al elemento de Relacion-Entregas:',
        errAttach
      );
    }

    // d. Guardar en ActaFirmadaRuta la ruta server-relative del archivo
    const updateEntregaRes = await Relacion_EntregasService.update(
      strEntregaId,
      {
        ActaFirmadaRuta: actaFirmadaRuta,
      }
    );
    if (!updateEntregaRes.success) {
      throw new Error(
        'El archivo se subió a Actas_Firmadas, pero no se pudo guardar ActaFirmadaRuta en Relacion-Entregas.'
      );
    }
  }

  const actasExistentes = await listarActasPorEntrega(strEntregaId);
  const versionSiguiente =
    actasExistentes.length > 0
      ? Math.max(...actasExistentes.map((a) => a.version)) + 1
      : 1;

  const recordId = `acta-${strEntregaId}-v${versionSiguiente}-${Date.now()}`;
  await guardarArchivoEnIDB(recordId, base64File);

  const nuevoRegistro: RegistroActaFirmada = {
    id: recordId,
    entregaId: strEntregaId,
    empleadoNombre: usuarioFinal,
    placa: placaFinal || undefined,
    correoUsuario: correoFinal || undefined,
    nombreArchivo,
    tamanoBytes,
    tamanoLegible: formatearTamanoBytes(tamanoBytes),
    fechaSubida: fechaFirmaIso,
    subidoPor: subidoPor || 'Personal TIC',
    observaciones: observaciones?.trim() || undefined,
    actaFirmadaRuta,
    rutaPdf: rutaPdfExistente || undefined,
    version: versionSiguiente,
    activo: true,
  };

  cacheActasSharePoint[strEntregaId] = nuevoRegistro;

  const todas = leerMetadatosDeStorage();
  const actualizadas = todas.map((item) =>
    item.entregaId === strEntregaId ? { ...item, activo: false } : item
  );
  actualizadas.unshift(nuevoRegistro);
  guardarMetadatosEnStorage(actualizadas);

  return nuevoRegistro;
}

/**
 * Resuelve la ruta del archivo en SharePoint priorizando ActaFirmadaRuta
 * y usando RutaPdf como respaldo si el registro no tiene ActaFirmadaRuta.
 */
async function resolverRutaActaEnSharePoint(
  acta: RegistroActaFirmada,
  entrega?: EntregaEquipo
): Promise<{
  rutaPrincipal: string;
  rutaRespaldo: string;
  nombreArchivo: string;
}> {
  let actaFirmadaRuta = (
    acta.actaFirmadaRuta ||
    entrega?.actaFirmadaRuta ||
    ''
  ).trim();
  let rutaPdf = (acta.rutaPdf || entrega?.rutaPdf || '').trim();
  let placa = (acta.placa || entrega?.placaActivo || '').trim();

  const strEntregaId = String(acta.entregaId || entrega?.id || '');
  const itemIdNumerico = Number(strEntregaId);

  if (
    !actaFirmadaRuta &&
    Number.isSafeInteger(itemIdNumerico) &&
    itemIdNumerico > 0
  ) {
    try {
      const itemRes = await Relacion_EntregasService.get(strEntregaId);
      if (itemRes.success && itemRes.data) {
        actaFirmadaRuta = (itemRes.data.ActaFirmadaRuta ?? '').trim();
        rutaPdf = rutaPdf || (itemRes.data.RutaPDF ?? '').trim();
        placa = placa || (itemRes.data.PLACA ?? '').trim();
      }
    } catch {
      // Continuar con los datos en memoria
    }
  }

  const nombreArchivo = generarNombreArchivoActa(placa, strEntregaId);

  return {
    rutaPrincipal: actaFirmadaRuta,
    rutaRespaldo: rutaPdf,
    nombreArchivo,
  };
}

/**
 * Obtiene el contenido binario del acta firmada usando el servicio de SharePoint generado
 * (SharePointService.GetFileContentByPath) a partir de ActaFirmadaRuta (o RutaPdf como respaldo),
 * y lo convierte a Blob (application/pdf) sin usar URLs directas de SharePoint.
 */
export async function obtenerBlobActaFirmada(
  acta: RegistroActaFirmada,
  entrega?: EntregaEquipo
): Promise<{ blob: Blob; nombreArchivo: string }> {
  const { rutaPrincipal, rutaRespaldo, nombreArchivo } =
    await resolverRutaActaEnSharePoint(acta, entrega);

  // Lista ordenada de rutas a consultar: primero ActaFirmadaRuta y luego RutaPdf como respaldo
  const rutasAConsultar = [rutaPrincipal, rutaRespaldo].filter(Boolean);

  if (rutasAConsultar.length === 0) {
    throw new Error('El archivo no existe en SharePoint.');
  }

  let ultimoError: unknown = null;

  for (const rutaBase of rutasAConsultar) {
    const candidatos = generarCandidatosRutaSharePoint(rutaBase);
    for (const rutaCandidata of candidatos) {
      try {
        const res = await SharePointService.GetFileContentByPath(
          SHAREPOINT_SITE_URL,
          rutaCandidata,
          false
        );
        if (res.success && res.data !== undefined && res.data !== null) {
          const blob = convertirContenidoABlobPdf(res.data);
          return { blob, nombreArchivo };
        }
        if (res.error) {
          ultimoError = res.error;
        }
      } catch (err) {
        ultimoError = err;
      }
    }
  }

  throw new Error(clasificarErrorSharePoint(ultimoError));
}

/**
 * Descarga el archivo del acta firmada obteniendo su Blob mediante el servicio de SharePoint
 * (ActaFirmadaRuta o RutaPdf como respaldo) y disparando <a download="ACTA-placa-R1.pdf">.
 */
export async function descargarActaFirmada(
  acta: RegistroActaFirmada,
  entrega?: EntregaEquipo
): Promise<void> {
  const { blob, nombreArchivo } = await obtenerBlobActaFirmada(acta, entrega);
  descargarBlob(blob, nombreArchivo);
}

/**
 * Elimina una versión de acta firmada local o la marca como inactiva.
 */
export async function eliminarActaFirmada(
  actaId: string,
  entregaId: string | number
): Promise<void> {
  const strEntregaId = String(entregaId);
  await eliminarArchivoDeIDB(actaId);

  const todas = leerMetadatosDeStorage();
  const restantes = todas.filter((a) => a.id !== actaId);

  const deEstaEntrega = restantes.filter((a) => a.entregaId === strEntregaId);
  if (deEstaEntrega.length > 0) {
    const masReciente = deEstaEntrega.reduce((prev, curr) =>
      curr.version > prev.version ? curr : prev
    );
    masReciente.activo = true;
  }

  guardarMetadatosEnStorage(restantes);
}
