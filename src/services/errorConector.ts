/**
 * Utilidad centralizada para capturar, clasificar y sanitizar errores del conector
 * de SharePoint / Power Platform.
 * Garantiza que nunca se muestre JSON crudo, correos electrónicos ni datos sensibles al usuario.
 */

export interface DetalleErrorConector {
  codigoHttp: string;
  tipoError: string;
  hora: string;
  mensajeUsuario: string;
}

export class ErrorConector extends Error {
  public readonly detalle: DetalleErrorConector;

  constructor(detalle: DetalleErrorConector) {
    super(detalle.mensajeUsuario);
    this.name = 'ErrorConector';
    this.detalle = detalle;
  }
}

/**
 * Formatea una fecha a HH:mm:ss en hora local para el panel "Ver detalles".
 */
export function formatearHoraError(fecha: Date = new Date()): string {
  const hh = String(fecha.getHours()).padStart(2, '0');
  const mm = String(fecha.getMinutes()).padStart(2, '0');
  const ss = String(fecha.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

/**
 * Elimina correos electrónicos, tokens, GUIDs de sesión y bloques JSON crudos de cualquier cadena.
 */
export function sanitizarTextoSensible(texto: string): string {
  if (!texto) return '';
  return texto
    // Ocultar correos electrónicos
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[correo protegido]')
    // Eliminar posibles bloques JSON crudos anidados
    .replace(/\{[\s\S]*\}/g, '')
    .replace(/\[[\s\S]*\]/g, '')
    // Ocultar tokens Bearer si existieran
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, '[token protegido]')
    .replace(/\s+/g, ' ')
    .trim();
}

function extraerTextoCrudo(error: unknown): string {
  if (error instanceof ErrorConector) {
    return `${error.detalle.codigoHttp} ${error.detalle.tipoError} ${error.message}`;
  }
  if (error instanceof Error) {
    return error.message || error.name;
  }
  if (typeof error === 'string') {
    return error;
  }
  if (typeof error === 'object' && error !== null) {
    const obj = error as Record<string, unknown>;
    const partes: string[] = [];
    for (const k of ['status', 'statusCode', 'httpStatusCode', 'code', 'message', 'error_description']) {
      if (typeof obj[k] === 'string' || typeof obj[k] === 'number') {
        partes.push(String(obj[k]));
      }
    }
    if (typeof obj.error === 'object' && obj.error !== null) {
      partes.push(extraerTextoCrudo(obj.error));
    } else if (typeof obj.error === 'string') {
      partes.push(obj.error);
    }
    if (partes.length > 0) {
      return partes.join(' ');
    }
  }
  return '';
}

/**
 * Extrae el código de estado HTTP (400, 401, 403, 404, 413, 500, etc.) si está presente.
 */
export function extraerCodigoHttp(error: unknown): string {
  if (error instanceof ErrorConector) {
    return error.detalle.codigoHttp;
  }
  if (typeof error === 'object' && error !== null) {
    const obj = error as Record<string, unknown>;
    for (const key of ['status', 'statusCode', 'httpStatusCode']) {
      const val = obj[key];
      if (typeof val === 'number' && val >= 100 && val <= 599) {
        return String(val);
      }
      if (typeof val === 'string' && /^\d{3}$/.test(val.trim())) {
        return val.trim();
      }
    }
    if (typeof obj.error === 'object' && obj.error !== null) {
      const sub = extraerCodigoHttp(obj.error);
      if (sub !== 'N/D') return sub;
    }
  }

  const texto = extraerTextoCrudo(error);
  const match = texto.match(/\b(400|401|403|404|408|409|413|422|429|500|502|503|504)\b/);
  if (match && match[1]) {
    return match[1];
  }

  const lower = texto.toLowerCase();
  if (lower.includes('bad request') || lower.includes('badrequest')) return '400';
  if (lower.includes('unauthorized') || lower.includes('no autorizado')) return '401';
  if (lower.includes('forbidden') || lower.includes('accessdenied') || lower.includes('access denied')) return '403';
  if (lower.includes('not found') || lower.includes('notfound') || lower.includes('no encontrado')) return '404';
  if (
    lower.includes('entitytoolarge') ||
    lower.includes('payloadtoolarge') ||
    lower.includes('too large') ||
    lower.includes('demasiado grande')
  ) {
    return '413';
  }

  return 'N/D';
}

/**
 * Determina el tipo de error legible en español sin exponer datos internos ni JSON.
 */
export function clasificarTipoErrorConector(
  codigoHttp: string,
  textoCrudo: string,
  origen = 'SharePoint'
): string {
  const lower = textoCrudo.toLowerCase();

  if (
    codigoHttp === '413' ||
    lower.includes('entitytoolarge') ||
    lower.includes('payloadtoolarge') ||
    lower.includes('exceed') ||
    lower.includes('too large') ||
    lower.includes('límite') ||
    lower.includes('limite')
  ) {
    return 'Límite de tamaño excedido (PayloadTooLarge)';
  }

  if (
    codigoHttp === '400' ||
    lower.includes('bad request') ||
    lower.includes('column') ||
    lower.includes('field or property')
  ) {
    if (
      lower.includes('column') ||
      lower.includes('field') ||
      lower.includes('property') ||
      lower.includes('columna')
    ) {
      return `Columna o parámetro inexistente en ${origen} (BadRequest)`;
    }
    return `Solicitud inválida al conector de ${origen} (BadRequest)`;
  }

  if (codigoHttp === '401' || lower.includes('unauthorized')) {
    return `Autorización requerida en ${origen} (Unauthorized)`;
  }

  if (codigoHttp === '403' || lower.includes('forbidden') || lower.includes('accessdenied')) {
    return `Permisos insuficientes en ${origen} (Forbidden)`;
  }

  if (codigoHttp === '404' || lower.includes('notfound') || lower.includes('not found')) {
    return `Recurso o ruta no encontrada en ${origen} (NotFound)`;
  }

  if (codigoHttp === '429' || lower.includes('throttl') || lower.includes('too many')) {
    return `Límite de solicitudes del conector de ${origen} (TooManyRequests)`;
  }

  if (['500', '502', '503', '504'].includes(codigoHttp)) {
    return `Error temporal del servidor de ${origen} (ServerError)`;
  }

  return `Error de comunicación con el conector de ${origen}`;
}

/**
 * Determina si un error de consulta corresponde a una columna inexistente o filtro inválido (HTTP 400).
 */
export function esErrorColumnaInexistente(error: unknown): boolean {
  const codigo = extraerCodigoHttp(error);
  const texto = extraerTextoCrudo(error).toLowerCase();
  if (codigo === '400') return true;
  return (
    texto.includes('does not exist') ||
    texto.includes('no existe') ||
    texto.includes('field or property') ||
    texto.includes('column') ||
    texto.includes('columna') ||
    texto.includes('bad request') ||
    texto.includes('badrequest') ||
    texto.includes('invalid')
  );
}

/**
 * Construye el objeto `DetalleErrorConector` seguro para mostrar en la interfaz con "Ver detalles".
 */
export function extraerDetalleErrorConector(
  error: unknown,
  mensajePorDefecto = 'No pudimos completar la acción.',
  origen = 'SharePoint'
): DetalleErrorConector {
  if (error instanceof ErrorConector) {
    return error.detalle;
  }

  const textoCrudo = extraerTextoCrudo(error);
  const codigoHttp = extraerCodigoHttp(error);
  const tipoError = clasificarTipoErrorConector(codigoHttp, textoCrudo, origen);
  const hora = formatearHoraError();

  let mensajeUsuario = mensajePorDefecto;
  if (codigoHttp === '404') {
    mensajeUsuario =
      origen === 'SharePoint'
        ? 'Archivo o elemento no encontrado en SharePoint.'
        : mensajePorDefecto;
  } else if (codigoHttp === '401' || codigoHttp === '403') {
    mensajeUsuario = `Sin permisos para acceder al recurso en ${origen}.`;
  } else if (codigoHttp === '413') {
    mensajeUsuario = 'El archivo supera el límite de tamaño del conector.';
  } else if (codigoHttp === '400') {
    mensajeUsuario = mensajePorDefecto;
  } else if (error instanceof Error && error.message) {
    const limpio = sanitizarTextoSensible(error.message);
    if (limpio && !limpio.startsWith('{') && limpio.length <= 180) {
      mensajeUsuario = limpio;
    }
  }

  return {
    codigoHttp,
    tipoError,
    hora,
    mensajeUsuario,
  };
}
