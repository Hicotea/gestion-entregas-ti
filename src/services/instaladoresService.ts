import { SharePointService } from '../generated/services/SharePointService';
import type { BlobMetadata } from '../generated/models/SharePointModel';
import {
  ErrorConector,
  extraerCodigoHttp,
  extraerDetalleErrorConector,
} from './errorConector';

export const SHAREPOINT_SITE_URL =
  'https://contoso.sharepoint.example.com/sites/ContosoTIC';

export const SHAREPOINT_CARPETA_DEFAULT = '/TIC/Instaladores';

/**
 * Ruta de servidor completa para la carpeta de instaladores en SharePoint.
 */
export const SHAREPOINT_SERVER_FOLDER =
  '/sites/ContosoTIC/Documentos compartidos/TIC/Instaladores';

/**
 * Límite máximo para descargar a través del conector de la Code App y convertir a Blob (50 MB).
 * Excepción explícita y documentada a la regla "no abrir pestañas":
 * Aplica SOLO a archivos grandes (> MAX_BLOB_BYTES o rechazados por tamaño por el conector),
 * los cuales se abren mediante un enlace real <a href=".../_layouts/15/download.aspx?SourceUrl=..." target="_blank" rel="noopener noreferrer">
 * renderizado en el DOM con clic directo del usuario.
 */
export const MAX_BLOB_BYTES = 50 * 1024 * 1024; // 50 MB

export type ExtensionFiltro = 'todos' | '.exe' | '.msi' | '.zip';

export const EXTENSIONES_PERMITIDAS: ReadonlySet<string> = new Set([
  '.exe',
  '.msi',
  '.zip',
]);

export interface InstaladorArchivo {
  id: string;
  nombre: string;
  extension: string;
  tamanoBytes: number;
  tamanoLegible: string;
  fechaModificacion: string;
  fechaModificacionRaw?: string;
  path: string;
  esGrande: boolean;
  urlDescargaDirecta: string;
}

export interface ResultadoDescargaInstalador {
  modo: 'blob' | 'grande' | 'reclasificado_grande';
  urlDescargaDirecta: string;
  tamanoBlob?: number;
  mimeType?: string;
}

export const MAPA_MIME: Record<string, string> = {
  '.exe': 'application/vnd.microsoft.portable-executable',
  '.msi': 'application/x-msi',
  '.zip': 'application/zip',
};

export const MIME_OCTET_STREAM = 'application/octet-stream';

/**
 * Obtiene la extensión en minúsculas incluyendo el punto (ej: ".exe", ".zip").
 */
export function obtenerExtension(nombreArchivo: string): string {
  const ultimoPunto = nombreArchivo.lastIndexOf('.');
  if (ultimoPunto === -1) return '';
  return nombreArchivo.slice(ultimoPunto).toLowerCase();
}

/**
 * Comprueba si la extensión del archivo está entre las permitidas corporativamente (.exe, .msi, .zip).
 */
export function esExtensionPermitida(extension: string): boolean {
  return EXTENSIONES_PERMITIDAS.has(extension.toLowerCase());
}

/**
 * Determina si el archivo supera el umbral para descarga por conector (50 MB).
 */
export function esArchivoGrande(tamanoBytes: number | undefined): boolean {
  if (typeof tamanoBytes !== 'number' || Number.isNaN(tamanoBytes)) return false;
  return tamanoBytes > MAX_BLOB_BYTES;
}

/**
 * Devuelve el MIME type correspondiente según la extensión del archivo:
 * - .exe -> application/vnd.microsoft.portable-executable
 * - .msi -> application/x-msi
 * - .zip -> application/zip
 * - otros -> application/octet-stream
 */
export function obtenerMimeType(nombreArchivo: string): string {
  const ext = obtenerExtension(nombreArchivo);
  return MAPA_MIME[ext] ?? MIME_OCTET_STREAM;
}

/**
 * Formatea una cantidad de bytes a una cadena legible (B, KB, MB, GB).
 */
export function formatearTamanoBytes(bytes: number | undefined): string {
  if (bytes === undefined || bytes === null || bytes < 0 || Number.isNaN(bytes)) {
    return '—';
  }
  if (bytes === 0) return '0 B';
  const unidades = ['B', 'KB', 'MB', 'GB', 'TB'];
  const indice = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    unidades.length - 1
  );
  const valor = bytes / Math.pow(1024, indice);
  return `${valor.toFixed(indice === 0 ? 0 : 1)} ${unidades[indice]}`;
}

/**
 * Formatea una fecha ISO a dd/MM/yyyy HH:mm (hora local).
 */
export function formatearFechaModificacion(fechaStr: string | undefined): string {
  if (!fechaStr) return '—';
  const fecha = new Date(fechaStr);
  if (Number.isNaN(fecha.getTime())) return fechaStr;
  const dd = String(fecha.getDate()).padStart(2, '0');
  const mm = String(fecha.getMonth() + 1).padStart(2, '0');
  const yyyy = fecha.getFullYear();
  const hh = String(fecha.getHours()).padStart(2, '0');
  const min = String(fecha.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
}

/**
 * Convierte una cadena base64 en un Blob con el tipo MIME especificado.
 */
export function base64ToBlob(base64Data: string, mimeType: string): Blob {
  const base64Limpia = base64Data.includes(',')
    ? base64Data.split(',')[1] ?? base64Data
    : base64Data;
  const binaryString = atob(base64Limpia.trim());
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

/**
 * Convierte la respuesta del conector (Uint8Array, ArrayBuffer, Blob, base64 o wrapper de Power Platform) a Blob.
 */
export function respuestaABlob(respuesta: unknown, mimeType: string): Blob {
  if (respuesta instanceof Blob) {
    return respuesta.type === mimeType
      ? respuesta
      : new Blob([respuesta], { type: mimeType });
  }
  if (respuesta instanceof Uint8Array || respuesta instanceof ArrayBuffer) {
    return new Blob([respuesta as BlobPart], { type: mimeType });
  }
  if (typeof respuesta === 'string') {
    try {
      return base64ToBlob(respuesta, mimeType);
    } catch {
      const len = respuesta.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) {
        bytes[i] = respuesta.charCodeAt(i) & 0xff;
      }
      return new Blob([bytes], { type: mimeType });
    }
  }
  if (typeof respuesta === 'object' && respuesta !== null) {
    const obj = respuesta as Record<string, unknown>;
    if (typeof obj.$content === 'string') {
      return base64ToBlob(obj.$content, mimeType);
    }
  }
  throw new Error('Formato de contenido de archivo no reconocido por el conector.');
}

/**
 * Convierte la respuesta del conector de SharePoint a Blob forzando siempre el MIME según la extensión.
 */
export function toBlob(res: unknown, fileName: string): Blob {
  const mimeType = obtenerMimeType(fileName);

  if (res instanceof Blob) {
    return res.type === mimeType
      ? res
      : new Blob([res], { type: mimeType });
  }

  if (res instanceof ArrayBuffer || ArrayBuffer.isView(res)) {
    return new Blob([res as BlobPart], { type: mimeType });
  }

  if (typeof res === 'string') {
    if (res.startsWith('data:')) {
      const separador = res.indexOf(',');
      if (separador === -1) {
        throw new Error('El contenido del archivo tiene un data URI inválido.');
      }
      return base64ToBlob(res.slice(separador + 1), mimeType);
    }

    const base64 = res.replace(/\s+/g, '');
    try {
      return base64ToBlob(base64, mimeType);
    } catch {
      const len = res.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) {
        bytes[i] = res.charCodeAt(i) & 0xff;
      }
      return new Blob([bytes], { type: mimeType });
    }
  }

  if (typeof res === 'object' && res !== null) {
    const obj = res as Record<string, unknown>;

    if (obj.$content !== undefined) {
      return toBlob(obj.$content, fileName);
    }
    if (obj.content !== undefined) {
      return toBlob(obj.content, fileName);
    }
    if (typeof obj.body === 'object' && obj.body !== null && '$content' in obj.body) {
      return toBlob((obj.body as Record<string, unknown>).$content, fileName);
    }
  }

  throw new Error('Formato de contenido de archivo no reconocido por el conector.');
}

/**
 * Descarga programáticamente un Blob en el navegador mediante <a download> y libera la memoria con URL.revokeObjectURL.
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
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

/**
 * Construye la URL oficial de descarga de SharePoint (_layouts/15/download.aspx?SourceUrl=...),
 * codificando la ruta de servidor completa con encodeURIComponent (incluyendo espacios y paréntesis).
 * Uso exclusivo en enlaces <a target="_blank" rel="noopener noreferrer"> para archivos grandes.
 */
export function construirUrlDescargaDirecta(
  nombreArchivo: string,
  serverFolder: string = SHAREPOINT_SERVER_FOLDER,
  siteUrl: string = SHAREPOINT_SITE_URL
): string {
  const carpetaLimpia = serverFolder.endsWith('/')
    ? serverFolder.slice(0, -1)
    : serverFolder;
  const nombreLimpio = nombreArchivo.startsWith('/')
    ? nombreArchivo.slice(1)
    : nombreArchivo;
  const rutaServidor = `${carpetaLimpia}/${nombreLimpio}`;
  const rutaCodificada = encodeURIComponent(rutaServidor)
    .replace(/\(/g, '%28')
    .replace(/\)/g, '%29');
  return `${siteUrl}/_layouts/15/download.aspx?SourceUrl=${rutaCodificada}`;
}

/**
 * Detecta si el conector rechazó la descarga del archivo debido a restricciones de tamaño (HTTP 413 / PayloadTooLarge).
 */
export function esErrorTamanoConector(error: unknown): boolean {
  const codigo = extraerCodigoHttp(error);
  if (codigo === '413') return true;

  let texto = '';
  if (error instanceof Error) {
    texto = error.message;
  } else if (typeof error === 'string') {
    texto = error;
  } else if (typeof error === 'object' && error !== null) {
    const obj = error as Record<string, unknown>;
    texto = [obj.message, obj.code, obj.statusText, obj.error]
      .map((v) => (typeof v === 'string' ? v : ''))
      .join(' ');
  }

  const lower = texto.toLowerCase();
  return (
    lower.includes('large') ||
    lower.includes('size') ||
    lower.includes('413') ||
    lower.includes('entitytoolarge') ||
    lower.includes('payloadtoolarge') ||
    lower.includes('exceed') ||
    lower.includes('maximum') ||
    lower.includes('límite') ||
    lower.includes('limite') ||
    lower.includes('demasiado grande') ||
    lower.includes('too big')
  );
}

/**
 * Transforma un elemento de metadatos de SharePoint a la interfaz `InstaladorArchivo`.
 */
function mapearMetadataAInstalador(
  item: BlobMetadata,
  siteUrl: string = SHAREPOINT_SITE_URL
): InstaladorArchivo {
  const nombre = item.Name || item.DisplayName || 'Instalador';
  const extension = obtenerExtension(nombre);
  const tamanoBytes = typeof item.Size === 'number' ? item.Size : 0;
  return {
    id: item.Id || item.Path || item.FileLocator || nombre,
    nombre,
    extension,
    tamanoBytes,
    tamanoLegible: formatearTamanoBytes(tamanoBytes),
    fechaModificacion: formatearFechaModificacion(item.LastModified),
    fechaModificacionRaw: item.LastModified,
    path: item.Path || item.Id || '',
    esGrande: esArchivoGrande(tamanoBytes),
    urlDescargaDirecta: construirUrlDescargaDirecta(
      nombre,
      SHAREPOINT_SERVER_FOLDER,
      siteUrl
    ),
  };
}

// Caché en memoria del identificador válido de la carpeta /Documentos compartidos/TIC/Instaladores
const cacheCarpetaInstaladoresId = new Map<string, string>();

export function limpiarCacheCarpetaInstaladores(): void {
  cacheCarpetaInstaladoresId.clear();
}

/**
 * Consulta en tiempo real los archivos en la carpeta /Documentos compartidos/TIC/Instaladores de SharePoint.
 * Navega desde ListRootFolder usando los identificadores reales (BlobMetadata.Id) para evitar las 6 consultas
 * GET fallidas (400 Bad Request) que ocurrían al pasar rutas sin codificar a ListFolder.
 */
export async function listarInstaladores(
  siteUrl: string = SHAREPOINT_SITE_URL
): Promise<InstaladorArchivo[]> {
  let ultimoError: unknown = null;
  let itemsEncontrados: BlobMetadata[] | null = null;

  // 1. Si ya se resolvió el Id de la carpeta en esta sesión, usarlo directamente (1 solo GET)
  const idCacheado = cacheCarpetaInstaladoresId.get(siteUrl);
  if (idCacheado) {
    try {
      const resCache = await SharePointService.ListFolder(siteUrl, idCacheado);
      if (resCache.success && Array.isArray(resCache.data)) {
        itemsEncontrados = resCache.data;
      } else {
        cacheCarpetaInstaladoresId.delete(siteUrl);
      }
    } catch {
      cacheCarpetaInstaladoresId.delete(siteUrl);
    }
  }

  // 2. Navegación jerárquica limpia mediante ListRootFolder -> Documentos compartidos -> TIC -> Instaladores
  if (!itemsEncontrados) {
    try {
      const raiz = await SharePointService.ListRootFolder(siteUrl);
      if (raiz.success && Array.isArray(raiz.data)) {
        const libDoc = raiz.data.find((item) => {
          const n = (item.Name || item.DisplayName || '').toLowerCase();
          return (
            n === 'documentos compartidos' ||
            n === 'shared documents' ||
            n === 'documentos'
          );
        });

        if (libDoc && (libDoc.Id || libDoc.Path)) {
          const idLib = libDoc.Id || libDoc.Path || '';
          const subCarpetas = await SharePointService.ListFolder(siteUrl, idLib);
          if (subCarpetas.success && Array.isArray(subCarpetas.data)) {
            const ticFolder = subCarpetas.data.find(
              (f) =>
                f.IsFolder &&
                (f.Name || f.DisplayName || '').toUpperCase() === 'TIC'
            );
            if (ticFolder && (ticFolder.Id || ticFolder.Path)) {
              const idTic = ticFolder.Id || ticFolder.Path || '';
              const dentroTic = await SharePointService.ListFolder(siteUrl, idTic);
              if (dentroTic.success && Array.isArray(dentroTic.data)) {
                const instFolder = dentroTic.data.find(
                  (f) =>
                    f.IsFolder &&
                    (f.Name || f.DisplayName || '').toLowerCase() ===
                      'instaladores'
                );
                if (instFolder && (instFolder.Id || instFolder.Path)) {
                  const idInst = instFolder.Id || instFolder.Path || '';
                  const dentroInst = await SharePointService.ListFolder(
                    siteUrl,
                    idInst
                  );
                  if (dentroInst.success && Array.isArray(dentroInst.data)) {
                    itemsEncontrados = dentroInst.data;
                    cacheCarpetaInstaladoresId.set(siteUrl, idInst);
                  } else if (dentroInst.error) {
                    ultimoError = dentroInst.error;
                  }
                }
              } else if (dentroTic.error) {
                ultimoError = dentroTic.error;
              }
            }
          } else if (subCarpetas.error) {
            ultimoError = subCarpetas.error;
          }
        }
      } else if (raiz.error) {
        ultimoError = raiz.error;
      }
    } catch (err) {
      ultimoError = err;
    }
  }

  // 3. Único fallback directo si ListRootFolder no estuvo disponible (ej. entorno de pruebas simuladas)
  if (!itemsEncontrados) {
    try {
      const rutaUnica = '/Documentos compartidos/TIC/Instaladores';
      const resDirecto = await SharePointService.ListFolder(siteUrl, rutaUnica);
      if (resDirecto.success && Array.isArray(resDirecto.data)) {
        itemsEncontrados = resDirecto.data;
      } else if (resDirecto.error && !ultimoError) {
        ultimoError = resDirecto.error;
      }
    } catch (err) {
      if (!ultimoError) ultimoError = err;
    }
  }

  if (!itemsEncontrados) {
    if (ultimoError) {
      throw new ErrorConector(
        extraerDetalleErrorConector(
          ultimoError,
          'No se pudieron consultar los instaladores en SharePoint.'
        )
      );
    }
    return [];
  }

  // Filtrar estrictamente solo archivos del primer nivel con extensiones permitidas (.exe, .msi, .zip)
  const archivos = itemsEncontrados.filter((it) => {
    if (it.IsFolder) return false;
    const nombre = it.Name || it.DisplayName || '';
    const ext = obtenerExtension(nombre);
    return esExtensionPermitida(ext);
  });

  return archivos.map((it) => mapearMetadataAInstalador(it, siteUrl));
}

/**
 * Descarga un instalador aplicando la estrategia sin sesión previa de SharePoint en el iframe:
 * 1) Archivos pequeños (<= MAX_BLOB_BYTES, 50 MB): descarga por el conector (GetFileContent / GetFileContentByPath),
 *    convierte a Blob con el MIME oficial (.exe application/vnd.microsoft.portable-executable, .msi application/x-msi,
 *    .zip application/zip) y dispara <a download> local + URL.revokeObjectURL.
 *    Si el conector rechaza el archivo por tamaño, lo reclasifica automáticamente como archivo grande.
 * 2) Archivos grandes (> MAX_BLOB_BYTES): NUNCA pide download.aspx desde el iframe. Devuelve la URL codificada
 *    para el enlace <a target="_blank" rel="noopener noreferrer"> renderizado en el DOM.
 */
export async function descargarInstalador(
  archivo: InstaladorArchivo,
  siteUrl: string = SHAREPOINT_SITE_URL
): Promise<ResultadoDescargaInstalador> {
  const urlDescargaDirecta =
    archivo.urlDescargaDirecta ||
    construirUrlDescargaDirecta(archivo.nombre, SHAREPOINT_SERVER_FOLDER, siteUrl);

  // Archivo grande (> 50 MB): prohibido pedir download.aspx desde el iframe.
  if (archivo.esGrande || esArchivoGrande(archivo.tamanoBytes)) {
    return {
      modo: 'grande',
      urlDescargaDirecta,
    };
  }

  // Archivo pequeño (<= 50 MB): descarga por el conector de la Code App
  let respuestaContenido: unknown = null;
  let ultimoError: unknown = null;

  // 1. Intentar con GetFileContent utilizando el identificador del archivo
  if (archivo.id) {
    try {
      const res = await SharePointService.GetFileContent(siteUrl, archivo.id, false);
      if (res.success && res.data !== undefined && res.data !== null) {
        respuestaContenido = res.data;
      } else if (res.error) {
        ultimoError = res.error;
      }
    } catch (err) {
      ultimoError = err;
    }
  }

  // Si el conector ya rechazó por tamaño en el primer intento, tratar inmediatamente como archivo grande
  if (respuestaContenido === null && ultimoError && esErrorTamanoConector(ultimoError)) {
    return {
      modo: 'reclasificado_grande',
      urlDescargaDirecta,
    };
  }

  // 2. Fallback con GetFileContentByPath usando la ruta del archivo
  if (respuestaContenido === null && archivo.path) {
    try {
      const resPath = await SharePointService.GetFileContentByPath(
        siteUrl,
        archivo.path,
        false
      );
      if (resPath.success && resPath.data !== undefined && resPath.data !== null) {
        respuestaContenido = resPath.data;
      } else if (resPath.error) {
        ultimoError = resPath.error;
      }
    } catch (err) {
      ultimoError = err;
    }
  }

  if (respuestaContenido === null && ultimoError && esErrorTamanoConector(ultimoError)) {
    return {
      modo: 'reclasificado_grande',
      urlDescargaDirecta,
    };
  }

  // 3. Fallback con ruta canónica en la biblioteca
  if (respuestaContenido === null) {
    const rutaCanon = `/Documentos compartidos/TIC/Instaladores/${archivo.nombre}`;
    if (rutaCanon !== archivo.path) {
      try {
        const resCanon = await SharePointService.GetFileContentByPath(
          siteUrl,
          rutaCanon,
          false
        );
        if (
          resCanon.success &&
          resCanon.data !== undefined &&
          resCanon.data !== null
        ) {
          respuestaContenido = resCanon.data;
        } else if (resCanon.error && !ultimoError) {
          ultimoError = resCanon.error;
        }
      } catch (err) {
        if (!ultimoError) ultimoError = err;
      }
    }
  }

  if (respuestaContenido === null) {
    if (ultimoError && esErrorTamanoConector(ultimoError)) {
      return {
        modo: 'reclasificado_grande',
        urlDescargaDirecta,
      };
    }
    throw new ErrorConector(
      extraerDetalleErrorConector(ultimoError, 'No se pudo descargar')
    );
  }

  try {
    const blob = toBlob(respuestaContenido, archivo.nombre);
    descargarBlob(blob, archivo.nombre);
    return {
      modo: 'blob',
      urlDescargaDirecta,
      tamanoBlob: blob.size,
      mimeType: blob.type,
    };
  } catch (err) {
    if (esErrorTamanoConector(err)) {
      return {
        modo: 'reclasificado_grande',
        urlDescargaDirecta,
      };
    }
    throw new ErrorConector(
      extraerDetalleErrorConector(err, 'No se pudo descargar')
    );
  }
}
