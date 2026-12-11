import { SharePointService } from '../generated/services/SharePointService';
import type { BlobMetadata } from '../generated/models/SharePointModel';
import {
  base64ToBlob,
  descargarBlob,
  formatearFechaModificacion,
  formatearTamanoBytes,
  obtenerExtension,
  respuestaABlob,
} from './instaladoresService';

export const SHAREPOINT_SITE_URL =
  'https://contoso.sharepoint.example.com/sites/ContosoTIC';

export const SHAREPOINT_MANUALES_FOLDER =
  '/Documentos compartidos/TIC/MANUALES CONTOSO PDF';

export const MIME_PDF = 'application/pdf';

export interface ManualArchivo {
  id: string;
  nombre: string;
  extension: string;
  tamanoBytes: number;
  tamanoLegible: string;
  fechaModificacion: string;
  fechaModificacionRaw?: string;
  path: string;
}

/**
 * Procesa y normaliza los errores provenientes del conector de SharePoint
 * para presentar mensajes entendibles y en español al usuario.
 */
export function procesarErrorManuales(
  error: unknown,
  accion: 'listar' | 'cargar' | 'descargar'
): Error {
  const mensaje = error instanceof Error ? error.message : String(error ?? '');
  const mensajeLower = mensaje.toLowerCase();

  if (
    mensajeLower.includes('large') ||
    mensajeLower.includes('size') ||
    mensajeLower.includes('413') ||
    mensajeLower.includes('entitytoolarge') ||
    mensajeLower.includes('payloadtoolarge') ||
    mensajeLower.includes('exceed') ||
    mensajeLower.includes('límite') ||
    mensajeLower.includes('limite') ||
    mensajeLower.includes('demasiado grande')
  ) {
    return new Error('Archivo muy grande para carga directa, contacta a TIC');
  }

  if (
    mensajeLower.includes('404') ||
    mensajeLower.includes('notfound') ||
    mensajeLower.includes('no encontrado') ||
    mensajeLower.includes('does not exist')
  ) {
    return new Error('Archivo no encontrado en SharePoint');
  }

  if (
    mensajeLower.includes('401') ||
    mensajeLower.includes('403') ||
    mensajeLower.includes('unauthorized') ||
    mensajeLower.includes('forbidden') ||
    mensajeLower.includes('accessdenied') ||
    mensajeLower.includes('permiso') ||
    mensajeLower.includes('denied')
  ) {
    return new Error(
      'Sin permisos para acceder a esta carpeta o archivo en SharePoint.'
    );
  }

  if (
    mensajeLower.includes('invalid response') ||
    mensajeLower.includes('response format') ||
    mensajeLower.includes('formato no reconocido')
  ) {
    return new Error(
      'Error de formato en la respuesta del conector al leer el binario PDF.'
    );
  }

  if (accion === 'cargar') {
    return new Error(
      mensaje || 'No se pudo obtener el contenido del manual PDF.'
    );
  }
  if (accion === 'descargar') {
    return new Error(
      mensaje || 'No se pudo descargar el manual. Intente nuevamente.'
    );
  }
  return new Error(
    mensaje || 'No se pudieron consultar los manuales en SharePoint.'
  );
}

/**
 * Transforma un elemento de metadatos de SharePoint a la interfaz `ManualArchivo`.
 */
function mapearMetadataAManual(item: BlobMetadata): ManualArchivo {
  const nombre = item.Name || item.DisplayName || 'Manual.pdf';
  const extension = obtenerExtension(nombre) || '.pdf';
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
  };
}

/**
 * Consulta en tiempo real los archivos PDF contenidos en la carpeta
 * /Documentos compartidos/TIC/MANUALES CONTOSO PDF de SharePoint.
 * Filtra únicamente archivos .pdf ignorando subcarpetas u otros formatos.
 */
export async function listarManuales(
  siteUrl: string = SHAREPOINT_SITE_URL
): Promise<ManualArchivo[]> {
  let ultimoError: unknown = null;
  let itemsEncontrados: BlobMetadata[] | null = null;

  // 1. Explorar desde la raíz de la biblioteca navegando Documentos compartidos -> TIC -> MANUALES CONTOSO PDF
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
        const rutaLib = libDoc.Id || libDoc.Path || '';
        const subCarpetas = await SharePointService.ListFolder(siteUrl, rutaLib);
        if (subCarpetas.success && Array.isArray(subCarpetas.data)) {
          // Buscar primero la subcarpeta TIC
          const ticFolder = subCarpetas.data.find(
            (f) =>
              f.IsFolder &&
              (f.Name || f.DisplayName || '').toUpperCase() === 'TIC'
          );

          if (ticFolder && (ticFolder.Id || ticFolder.Path)) {
            const rutaTic = ticFolder.Id || ticFolder.Path || '';
            const dentroTic = await SharePointService.ListFolder(siteUrl, rutaTic);
            if (dentroTic.success && Array.isArray(dentroTic.data)) {
              const manualesFolder = dentroTic.data.find(
                (f) =>
                  f.IsFolder &&
                  (f.Name || f.DisplayName || '')
                    .toUpperCase()
                    .includes('MANUALES CONTOSO')
              );
              if (manualesFolder && (manualesFolder.Id || manualesFolder.Path)) {
                const rutaManuales =
                  manualesFolder.Id || manualesFolder.Path || '';
                const dentroManuales = await SharePointService.ListFolder(
                  siteUrl,
                  rutaManuales
                );
                if (dentroManuales.success && Array.isArray(dentroManuales.data)) {
                  itemsEncontrados = dentroManuales.data;
                }
              }
            }
          }

          // Si no estaba dentro de TIC, buscar directamente en la raíz de la biblioteca
          if (!itemsEncontrados) {
            const manualesDirecto = subCarpetas.data.find(
              (f) =>
                f.IsFolder &&
                (f.Name || f.DisplayName || '')
                  .toUpperCase()
                  .includes('MANUALES CONTOSO')
            );
            if (manualesDirecto && (manualesDirecto.Id || manualesDirecto.Path)) {
              const rutaManuales =
                manualesDirecto.Id || manualesDirecto.Path || '';
              const dentroManuales = await SharePointService.ListFolder(
                siteUrl,
                rutaManuales
              );
              if (dentroManuales.success && Array.isArray(dentroManuales.data)) {
                itemsEncontrados = dentroManuales.data;
              }
            }
          }
        }
      }
    }
  } catch (err) {
    ultimoError = err;
  }

  // 2. Único fallback directo si ListRootFolder no estuvo disponible
  if (!itemsEncontrados) {
    try {
      const res = await SharePointService.ListFolder(
        siteUrl,
        SHAREPOINT_MANUALES_FOLDER
      );
      if (res.success && Array.isArray(res.data)) {
        itemsEncontrados = res.data;
      } else if (res.error && !ultimoError) {
        ultimoError = res.error;
      }
    } catch (err) {
      if (!ultimoError) ultimoError = err;
    }
  }

  if (!itemsEncontrados) {
    if (ultimoError) {
      throw procesarErrorManuales(ultimoError, 'listar');
    }
    return [];
  }

  // Filtrar estrictamente solo archivos que sean PDF
  const archivosPdf = itemsEncontrados.filter((it) => {
    if (it.IsFolder) return false;
    const nombre = (it.Name || itemNombre(it)).toLowerCase();
    return nombre.endsWith('.pdf');
  });

  return archivosPdf.map(mapearMetadataAManual);
}

function itemNombre(item: BlobMetadata): string {
  return item.DisplayName || item.Path || '';
}

/**
 * Convierte cualquier formato de respuesta binaria devuelto por el conector
 * de Power Apps (Uint8Array, ArrayBuffer, Base64, raw binary) a un Blob application/pdf válido.
 */
export function convertirABlobPdf(respuesta: unknown): Blob {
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
      const limpia = obj.$content.replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
      return base64ToBlob(limpia, MIME_PDF);
    }
    if (typeof obj.body === 'string') {
      return convertirABlobPdf(obj.body);
    }
    if (typeof obj.content === 'string') {
      return convertirABlobPdf(obj.content);
    }
    if (ArrayBuffer.isView(obj)) {
      return new Blob([obj.buffer as BlobPart], { type: MIME_PDF });
    }
  }
  if (typeof respuesta === 'string') {
    const str = respuesta.trim();
    // Si viene como JSON serializado
    if (str.startsWith('{') && str.endsWith('}')) {
      try {
        const parsed = JSON.parse(str) as unknown;
        return convertirABlobPdf(parsed);
      } catch {
        // Continuar si no era JSON válido
      }
    }
    // Si contiene el encabezado binario nativo de PDF
    if (str.startsWith('%PDF')) {
      const len = str.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) {
        bytes[i] = str.charCodeAt(i) & 0xff;
      }
      return new Blob([bytes], { type: MIME_PDF });
    }
    try {
      const limpia = str.replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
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
  return respuestaABlob(respuesta, MIME_PDF);
}

/**
 * Obtiene el contenido binario de un archivo PDF desde SharePoint a través del conector
 * y lo convierte en un Blob con tipo MIME application/pdf.
 *
 * IMPORTANTE: inferContentType DEBE ser false (o undefined). Si se envía true, SharePoint
 * devuelve Content-Type: application/pdf y el cliente de datos de Power Apps intenta
 * deserializar el binario con JSON.parse(), arrojando el error "Invalid response format".
 */
export async function obtenerContenidoPdf(
  manual: ManualArchivo,
  siteUrl: string = SHAREPOINT_SITE_URL
): Promise<Blob> {
  let respuestaContenido: unknown = null;
  let ultimoError: unknown = null;

  // 1. Intentar primero con GetFileContentByPath usando inferContentType: false
  if (manual.path) {
    try {
      const resPath = await SharePointService.GetFileContentByPath(
        siteUrl,
        manual.path,
        false
      );
      if (
        resPath.success &&
        resPath.data !== undefined &&
        resPath.data !== null
      ) {
        respuestaContenido = resPath.data;
      } else if (resPath.error) {
        ultimoError = resPath.error;
      }
    } catch (err) {
      ultimoError = err;
    }
  }

  // 2. Si falló, intentar con GetFileContent utilizando el id / locator del archivo con inferContentType: false
  if (respuestaContenido === null && manual.id) {
    try {
      const res = await SharePointService.GetFileContent(
        siteUrl,
        manual.id,
        false
      );
      if (res.success && res.data !== undefined && res.data !== null) {
        respuestaContenido = res.data;
      } else if (res.error) {
        ultimoError = res.error;
      }
    } catch (err) {
      ultimoError = err;
    }
  }

  // 3. Fallback adicional con las rutas canónicas conocidas en SharePoint con inferContentType: false
  if (respuestaContenido === null) {
    const rutasFallback = [
      `/Documentos compartidos/TIC/MANUALES CONTOSO PDF/${manual.nombre}`,
      `/Shared Documents/TIC/MANUALES CONTOSO PDF/${manual.nombre}`,
      `/TIC/MANUALES CONTOSO PDF/${manual.nombre}`,
      `TIC/MANUALES CONTOSO PDF/${manual.nombre}`,
      `/Documentos compartidos/MANUALES CONTOSO PDF/${manual.nombre}`,
      `/MANUALES CONTOSO PDF/${manual.nombre}`,
    ];

    for (const ruta of rutasFallback) {
      try {
        const resCanon = await SharePointService.GetFileContentByPath(
          siteUrl,
          ruta,
          false
        );
        if (
          resCanon.success &&
          resCanon.data !== undefined &&
          resCanon.data !== null
        ) {
          respuestaContenido = resCanon.data;
          break;
        }
      } catch {
        // Continuar con la siguiente ruta candidata
      }
    }
  }

  // 4. Último reintento omitiendo inferContentType (undefined) por si el conector lo prefiere no enviado
  if (respuestaContenido === null && manual.path) {
    try {
      const resOmitido = await SharePointService.GetFileContentByPath(
        siteUrl,
        manual.path
      );
      if (
        resOmitido.success &&
        resOmitido.data !== undefined &&
        resOmitido.data !== null
      ) {
        respuestaContenido = resOmitido.data;
      }
    } catch {
      // Ignorar fallback final
    }
  }

  if (respuestaContenido === null) {
    throw procesarErrorManuales(ultimoError, 'cargar');
  }

  try {
    return convertirABlobPdf(respuestaContenido);
  } catch (err) {
    throw procesarErrorManuales(err, 'cargar');
  }
}

/**
 * Descarga programáticamente el manual PDF al disco local del usuario
 * reutilizando el Blob existente si ya fue cargado, sin window.open ni redirecciones.
 */
export async function descargarManual(
  manual: ManualArchivo,
  blobExistente?: Blob,
  siteUrl: string = SHAREPOINT_SITE_URL
): Promise<Blob> {
  try {
    const blob =
      blobExistente ?? (await obtenerContenidoPdf(manual, siteUrl));
    descargarBlob(blob, manual.nombre);
    return blob;
  } catch (err) {
    throw procesarErrorManuales(err, 'descargar');
  }
}

// Exportar base64ToBlob asegurando compatibilidad directa
export { base64ToBlob, descargarBlob };
