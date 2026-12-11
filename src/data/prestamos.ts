import { exigirPermiso, PermisoDenegadoError } from '../auth/permisos';
import { leerSesion } from '../auth/sesion';
import type {
  Prestamos_TemporalesRead,
  Prestamos_TemporalesWrite,
} from '../generated/models/Prestamos_TemporalesModel';
import { Prestamos_TemporalesService } from '../generated/services/Prestamos_TemporalesService';
import { claveComparacionTexto, normalizarEspacios } from './marcas';
import {
  Descontar,
  Devolver,
  leerEntero,
  leerTexto,
  normalizarSerie,
  SIN_SERIE,
  type ResultadoPaginado,
} from './stock';

/* ========================================================================== */
/* Tipos públicos                                                             */
/* ========================================================================== */

export type TipoElementoPrestamo =
  | 'Periférico'
  | 'Portátil'
  | 'Diadema'
  | 'Otro';

export const TIPOS_ELEMENTO: readonly TipoElementoPrestamo[] = [
  'Periférico',
  'Portátil',
  'Diadema',
  'Otro',
];

export type EstadoPrestamo =
  | 'Prestado'
  | 'Devuelto'
  | 'Devuelto con novedad'
  | 'Perdido';

export const ESTADOS_PRESTAMO: readonly EstadoPrestamo[] = [
  'Prestado',
  'Devuelto',
  'Devuelto con novedad',
  'Perdido',
];

export const ESTADOS_DEVOLUCION = [
  'Devuelto',
  'Devuelto con novedad',
] as const;

export type EstadoDevolucionPrestamo = (typeof ESTADOS_DEVOLUCION)[number];

/** Las tres series de una caja combo, guardadas juntas en la única columna `Serie`. */
export interface SeriesCombo {
  caja: string;
  teclado: string;
  mouse: string;
}

export interface PrestamoTemporal {
  id: string;
  /** Código consecutivo `PRE-0001`. */
  codigo: string;
  colaborador: string;
  cedula: string;
  cargo: string;
  centroOperativo: string;
  tipoElemento: TipoElementoPrestamo;
  /** Id numérico del producto en Inventario_Stock; null si es texto libre. */
  productoId: number | null;
  elemento: string;
  /** Serie individual o texto libre. Vacío cuando el elemento es un combo. */
  serie: string;
  /** Series del combo cuando el elemento es un producto Combo. */
  seriesCombo: SeriesCombo | null;
  cantidad: number;
  motivo: string;
  /** Fecha ISO `YYYY-MM-DD`. */
  fechaPrestamo: string;
  /** Fecha ISO `YYYY-MM-DD` prevista para la devolución. */
  fechaDevolucion: string;
  estado: EstadoPrestamo;
  observacionesDevolucion: string;
  prestadoPor: string;
  recibidoPor: string;
  /** Fecha ISO de la última modificación; sirve para "Devueltos este mes". */
  fechaModificacion: string;
  /** Calculado en la interfaz: Estado = Prestado y FechaDevolucion < hoy. */
  vencido: boolean;
}

export interface DatosNuevoPrestamo {
  colaborador: string;
  cedula?: string;
  cargo?: string;
  centroOperativo?: string;
  tipoElemento: TipoElementoPrestamo;
  productoId?: number | null;
  elemento: string;
  serie?: string;
  seriesCombo?: SeriesCombo | null;
  cantidad?: number;
  motivo?: string;
  /** Fecha ISO `YYYY-MM-DD`. */
  fechaDevolucion: string;
}

export interface DatosDevolucionPrestamo {
  estado: EstadoDevolucionPrestamo;
  observaciones?: string;
  recibidoPor?: string;
}

export interface ResultadoOperacionPrestamo {
  prestamo: PrestamoTemporal;
  /**
   * Presente cuando el registro se guardó pero Inventario_Stock no pudo
   * actualizarse. La operación NO debe repetirse para evitar duplicados.
   */
  advertenciaStock?: string;
}

/* ========================================================================== */
/* Utilidades de fechas y series                                              */
/* ========================================================================== */

/** Fecha local de hoy en formato ISO `YYYY-MM-DD` (sin desfase de zona horaria). */
export function fechaHoyISO(): string {
  const ahora = new Date();
  const anio = ahora.getFullYear();
  const mes = String(ahora.getMonth() + 1).padStart(2, '0');
  const dia = String(ahora.getDate()).padStart(2, '0');
  return `${anio}-${mes}-${dia}`;
}

/** Valida una fecha de calendario real (incluye años bisiestos). */
function esFechaValida(anio: number, mes: number, dia: number): boolean {
  if (
    !Number.isInteger(anio) ||
    !Number.isInteger(mes) ||
    !Number.isInteger(dia)
  ) {
    return false;
  }
  if (anio < 1900 || anio > 9999 || mes < 1 || mes > 12 || dia < 1 || dia > 31) {
    return false;
  }
  const fecha = new Date(Date.UTC(anio, mes - 1, dia));
  return (
    fecha.getUTCFullYear() === anio &&
    fecha.getUTCMonth() === mes - 1 &&
    fecha.getUTCDate() === dia
  );
}

/** Normaliza `YYYY-MM-DD...` o `dd/mm/yyyy` a `YYYY-MM-DD`. Devuelve '' si no es una fecha válida. */
export function normalizarFechaISO(valor: string): string {
  const limpio = normalizarEspacios(valor);
  if (!limpio) return '';

  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(limpio);
  if (iso) {
    const anio = Number(iso[1]);
    const mes = Number(iso[2]);
    const dia = Number(iso[3]);
    if (esFechaValida(anio, mes, dia)) {
      return `${iso[1]}-${iso[2]}-${iso[3]}`;
    }
  }

  const dmy = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(limpio);
  if (dmy) {
    const dia = Number(dmy[1]);
    const mes = Number(dmy[2]);
    const anio = Number(dmy[3]);
    if (esFechaValida(anio, mes, dia)) {
      return `${dmy[3]}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
    }
  }

  return '';
}

/** Muestra una fecha ISO como `dd/mm/yyyy`. */
export function formatearFechaPrestamo(valor: string): string {
  const iso = normalizarFechaISO(valor);
  if (!iso) return valor.trim() || '—';
  const [anio, mes, dia] = iso.split('-');
  return `${dia}/${mes}/${anio}`;
}

/** Vencido = Estado Prestado y FechaDevolucion anterior a hoy. No se persiste. */
export function estaVencido(
  prestamo: Pick<PrestamoTemporal, 'estado' | 'fechaDevolucion'>,
  hoy = fechaHoyISO()
): boolean {
  return (
    prestamo.estado === 'Prestado' &&
    Boolean(prestamo.fechaDevolucion) &&
    prestamo.fechaDevolucion < hoy
  );
}

export function esEstadoDevuelto(estado: EstadoPrestamo): boolean {
  return estado === 'Devuelto' || estado === 'Devuelto con novedad';
}

/** Formato legible que se guarda en la única columna `Serie` para los combos. */
export function formatearSeriesCombo(series: SeriesCombo): string {
  const caja = normalizarSerie(series.caja) || SIN_SERIE;
  const teclado = normalizarSerie(series.teclado) || SIN_SERIE;
  const mouse = normalizarSerie(series.mouse) || SIN_SERIE;
  return `Caja: ${caja} | Teclado: ${teclado} | Mouse: ${mouse}`;
}

/**
 * Reconoce el formato `Caja: X | Teclado: Y | Mouse: Z`.
 * Si la columna no tiene ese formato se trata como serie individual.
 */
export function parsearSeriesCombo(valor: string): SeriesCombo | null {
  const texto = normalizarEspacios(valor);
  if (!texto) return null;

  const partes = texto.split('|');
  if (partes.length < 3) return null;

  const mapa: Partial<Record<keyof SeriesCombo, string>> = {};
  for (const parte of partes) {
    const separador = parte.indexOf(':');
    if (separador < 0) continue;
    const etiqueta = claveComparacionTexto(parte.slice(0, separador));
    if (etiqueta !== 'caja' && etiqueta !== 'teclado' && etiqueta !== 'mouse') {
      continue;
    }
    mapa[etiqueta] = normalizarSerie(parte.slice(separador + 1));
  }

  if (!mapa.caja || !mapa.teclado || !mapa.mouse) return null;
  return {
    caja: mapa.caja,
    teclado: mapa.teclado,
    mouse: mapa.mouse,
  };
}

/** Texto de series para tablas y resúmenes. */
export function describirSeriesPrestamo(prestamo: PrestamoTemporal): string {
  if (prestamo.seriesCombo) {
    return `Caja: ${prestamo.seriesCombo.caja || '—'} · Teclado: ${
      prestamo.seriesCombo.teclado || '—'
    } · Mouse: ${prestamo.seriesCombo.mouse || '—'}`;
  }
  return prestamo.serie || '—';
}

/* ========================================================================== */
/* Mapeo y lectura                                                            */
/* ========================================================================== */

function normalizarTipoElemento(valor: unknown): TipoElementoPrestamo {
  const texto = claveComparacionTexto(leerTexto(valor));
  if (texto.startsWith('portatil')) return 'Portátil';
  if (texto.startsWith('diadema')) return 'Diadema';
  if (texto.startsWith('otro')) return 'Otro';
  return 'Periférico';
}

function normalizarEstado(valor: unknown): EstadoPrestamo {
  const texto = claveComparacionTexto(leerTexto(valor));
  if (texto === 'devuelto con novedad') return 'Devuelto con novedad';
  if (texto === 'devuelto') return 'Devuelto';
  if (texto === 'perdido') return 'Perdido';
  return 'Prestado';
}

function leerProductoId(record: Prestamos_TemporalesRead): number | null {
  const numero = Number(record.ProductoID);
  if (!Number.isFinite(numero) || numero <= 0) return null;
  return Math.trunc(numero);
}

export function mapearPrestamo(
  record: Prestamos_TemporalesRead
): PrestamoTemporal {
  const serieCruda = leerTexto(record.Serie);
  const seriesCombo = parsearSeriesCombo(serieCruda);
  const fechaDevolucion = normalizarFechaISO(
    leerTexto(record.FechaDevolucion)
  );
  const estado = normalizarEstado(record.Estado);
  const id = String(record.ID ?? '');
  const codigo =
    leerTexto(record.Title) ||
    (id ? `PRE-${id.padStart(4, '0')}` : 'PRE-SIN-CODIGO');

  return {
    id,
    codigo,
    colaborador: leerTexto(record.Colaborador),
    cedula: leerTexto(record.Cedula),
    cargo: leerTexto(record.Cargo),
    centroOperativo: leerTexto(record.CentroOperativo),
    tipoElemento: normalizarTipoElemento(record.TipoElemento),
    productoId: leerProductoId(record),
    elemento: leerTexto(record.Elemento),
    serie: seriesCombo ? '' : normalizarSerie(serieCruda),
    seriesCombo,
    cantidad: Math.max(1, leerEntero(record.Cantidad, 1)),
    motivo: leerTexto(record.Motivo),
    fechaPrestamo: normalizarFechaISO(leerTexto(record.FechaPrestamo)),
    fechaDevolucion,
    estado,
    observacionesDevolucion: leerTexto(record.ObservacionesDevolucion),
    prestadoPor: leerTexto(record.PrestadoPor),
    recibidoPor: leerTexto(record.RecibirPor),
    fechaModificacion: normalizarFechaISO(leerTexto(record.Modified)),
    vencido:
      estado === 'Prestado' &&
      Boolean(fechaDevolucion) &&
      fechaDevolucion < fechaHoyISO(),
  };
}

/* ========================================================================== */
/* Errores                                                                    */
/* ========================================================================== */

function mensajeError(error: unknown): string {
  if (error instanceof Error && error.message.trim()) return error.message.trim();
  if (typeof error === 'object' && error !== null && 'message' in error) {
    const mensaje = (error as { message?: unknown }).message;
    if (typeof mensaje === 'string' && mensaje.trim()) return mensaje.trim();
  }
  return 'Error desconocido.';
}

function errorPrestamo(error: unknown, mensajePorDefecto: string): Error {
  const mensaje = mensajeError(error);
  return new Error(
    mensaje === 'Error desconocido.' ? mensajePorDefecto : mensaje
  );
}

function advertenciaStock(
  prestamo: PrestamoTemporal,
  accion: 'descontar' | 'devolver',
  error: unknown
): string {
  const verbo =
    accion === 'descontar'
      ? 'descontar la cantidad del inventario'
      : 'devolver la cantidad al inventario';
  return `El préstamo ${prestamo.codigo} se guardó, pero no se pudo ${verbo}: ${mensajeError(
    error
  )} Ajuste Inventario_Stock manualmente. No repita el registro para evitar duplicados.`;
}

function usuarioSesion(): string {
  const sesion = leerSesion();
  if (!sesion) {
    throw new PermisoDenegadoError(
      'Su sesión no es válida. Inicie sesión de nuevo.'
    );
  }
  return sesion.usuario;
}

/* ========================================================================== */
/* Listado                                                                    */
/* ========================================================================== */

/**
 * Consulta paginada de todos los préstamos.
 * Informa si el resultado es parcial en caso de interrupción de paginación.
 */
export async function listar(): Promise<
  ResultadoPaginado<PrestamoTemporal>
> {
  const filas: Prestamos_TemporalesRead[] = [];
  let skipToken: string | undefined;
  let paginas = 0;
  const MAX_PAGINAS = 50;

  try {
    do {
      const res = await Prestamos_TemporalesService.getAll({
        maxPageSize: 500,
        ...(skipToken ? { skipToken } : {}),
      });
      if (!res.success) {
        if (filas.length > 0) {
          return {
            items: filas.map(mapearPrestamo),
            parcial: true,
            advertencia:
              'Se muestra un listado parcial de préstamos porque se interrumpió la carga de páginas adicionales.',
          };
        }
        throw errorPrestamo(
          res.error,
          'No se pudieron cargar los préstamos temporales.'
        );
      }
      filas.push(...(res.data ?? []));
      skipToken = res.skipToken;
      paginas += 1;
    } while (skipToken && paginas < MAX_PAGINAS);
  } catch (err) {
    if (filas.length > 0) {
      return {
        items: filas.map(mapearPrestamo),
        parcial: true,
        advertencia:
          'Resultado parcial: no se pudieron recuperar todas las páginas de Prestamos_Temporales.',
      };
    }
    throw err;
  }

  const items = filas.map(mapearPrestamo).sort((a, b) => {
    const fechaA = a.fechaPrestamo || '';
    const fechaB = b.fechaPrestamo || '';
    if (fechaA !== fechaB) return fechaB.localeCompare(fechaA);
    return Number(b.id || 0) - Number(a.id || 0);
  });

  const parcial = Boolean(skipToken);
  return {
    items,
    parcial,
    advertencia: parcial
      ? 'Resultado parcial: existen más préstamos en SharePoint de los mostrados.'
      : undefined,
  };
}

/* ========================================================================== */
/* Consecutivo                                                                */
/* ========================================================================== */

function siguienteCodigo(items: PrestamoTemporal[]): string {
  let maximo = 0;
  for (const item of items) {
    const coincidencia = /^PRE-(\d+)$/i.exec(item.codigo.trim());
    if (coincidencia) {
      maximo = Math.max(maximo, Number(coincidencia[1]));
    }
  }
  return `PRE-${String(maximo + 1).padStart(4, '0')}`;
}

async function generarCodigoConsecutivo(): Promise<string> {
  const resultado = await listar();
  if (resultado.parcial) {
    throw new Error(
      'No se pudo verificar el consecutivo de préstamos porque la lista se cargó parcialmente. Intente de nuevo antes de registrar.'
    );
  }
  return siguienteCodigo(resultado.items);
}

/* ========================================================================== */
/* Escrituras                                                                 */
/* ========================================================================== */

async function actualizarPrestamo(
  id: string,
  cambios: Partial<Omit<Prestamos_TemporalesWrite, 'ID'>>
): Promise<PrestamoTemporal> {
  const res = await Prestamos_TemporalesService.update(id, cambios);
  if (!res.success || !res.data) {
    throw errorPrestamo(
      res.error,
      'No se pudo actualizar el préstamo en SharePoint.'
    );
  }
  return mapearPrestamo(res.data);
}

/**
 * Registra un préstamo con Estado = Prestado y, si tiene ProductoID,
 * descuenta la cantidad usando la misma función del inventario.
 */
export async function crear(
  datos: DatosNuevoPrestamo
): Promise<ResultadoOperacionPrestamo> {
  exigirPermiso('crearEntrega');

  const colaborador = normalizarEspacios(datos.colaborador);
  const elemento = normalizarEspacios(datos.elemento);
  const fechaDevolucion = normalizarFechaISO(datos.fechaDevolucion);

  if (!colaborador) {
    throw new Error('El nombre del colaborador es obligatorio.');
  }
  if (!elemento) {
    throw new Error('El elemento prestado es obligatorio.');
  }
  if (!fechaDevolucion) {
    throw new Error('La fecha de devolución prevista es obligatoria.');
  }
  if (fechaDevolucion < fechaHoyISO()) {
    throw new Error('La fecha de devolución no puede ser anterior a hoy.');
  }

  const cantidad = datos.cantidad ?? 1;
  if (!Number.isInteger(cantidad) || cantidad <= 0) {
    throw new Error('La cantidad prestada debe ser un entero mayor que 0.');
  }

  const productoId =
    datos.tipoElemento === 'Periférico' && datos.productoId
      ? Math.trunc(Number(datos.productoId))
      : null;

  if (datos.tipoElemento === 'Periférico' && !productoId) {
    throw new Error(
      'Seleccione el producto del inventario para el préstamo de un periférico.'
    );
  }

  let serie = '';
  if (datos.seriesCombo) {
    const caja = normalizarSerie(datos.seriesCombo.caja);
    const teclado = normalizarSerie(datos.seriesCombo.teclado);
    const mouse = normalizarSerie(datos.seriesCombo.mouse);
    if (!caja || !teclado || !mouse) {
      throw new Error(
        'Ingrese las tres series del combo o marque «Sin serie visible» en cada una.'
      );
    }
    serie = formatearSeriesCombo({ caja, teclado, mouse });
  } else {
    serie = normalizarSerie(datos.serie ?? '');
  }

  const codigo = await generarCodigoConsecutivo();
  const usuario = usuarioSesion();

  const payload: Omit<Prestamos_TemporalesWrite, 'ID'> = {
    Title: codigo,
    Colaborador: colaborador,
    Cedula: normalizarEspacios(datos.cedula ?? ''),
    Cargo: normalizarEspacios(datos.cargo ?? ''),
    CentroOperativo: normalizarEspacios(datos.centroOperativo ?? ''),
    TipoElemento: datos.tipoElemento,
    Elemento: elemento,
    Serie: serie,
    Cantidad: String(cantidad),
    Motivo: normalizarEspacios(datos.motivo ?? ''),
    FechaPrestamo: fechaHoyISO(),
    FechaDevolucion: fechaDevolucion,
    Estado: 'Prestado',
    PrestadoPor: usuario,
    ...(productoId ? { ProductoID: productoId } : {}),
  };

  const createRes = await Prestamos_TemporalesService.create(payload);
  if (!createRes.success || !createRes.data) {
    throw errorPrestamo(
      createRes.error,
      'No se pudo registrar el préstamo en SharePoint.'
    );
  }

  const prestamo = mapearPrestamo(createRes.data);
  let advertencia: string | undefined;

  if (productoId) {
    try {
      await Descontar(productoId, cantidad);
    } catch (error) {
      advertencia = advertenciaStock(prestamo, 'descontar', error);
    }
  }

  return { prestamo, advertenciaStock: advertencia };
}

/**
 * Registra la devolución de un préstamo activo.
 * Solo acepta Devuelto o Devuelto con novedad; nunca duplica la devolución.
 */
export async function registrarDevolucion(
  id: string,
  datos: DatosDevolucionPrestamo
): Promise<ResultadoOperacionPrestamo> {
  exigirPermiso('editarEntrega');

  if (!ESTADOS_DEVOLUCION.includes(datos.estado)) {
    throw new Error('El estado de devolución seleccionado no es válido.');
  }

  const observaciones = normalizarEspacios(datos.observaciones ?? '');
  if (datos.estado === 'Devuelto con novedad' && !observaciones) {
    throw new Error(
      'Describa la novedad encontrada al recibir el elemento.'
    );
  }

  const actualRes = await Prestamos_TemporalesService.get(id);
  if (!actualRes.success || !actualRes.data) {
    throw errorPrestamo(
      actualRes.error,
      'No se pudo leer el préstamo antes de registrar la devolución.'
    );
  }

  const actual = mapearPrestamo(actualRes.data);
  if (actual.estado !== 'Prestado') {
    throw new Error(
      `El préstamo ${actual.codigo} ya está ${actual.estado.toLowerCase()}; no se puede devolver dos veces.`
    );
  }

  const usuario = usuarioSesion();
  const prestamo = await actualizarPrestamo(id, {
    Estado: datos.estado,
    ObservacionesDevolucion: observaciones,
    RecibirPor: normalizarEspacios(datos.recibidoPor ?? '') || usuario,
  });

  let advertencia: string | undefined;
  if (actual.productoId) {
    try {
      await Devolver(actual.productoId, actual.cantidad);
    } catch (error) {
      advertencia = advertenciaStock(prestamo, 'devolver', error);
    }
  }

  return { prestamo, advertenciaStock: advertencia };
}

/**
 * Marca un préstamo activo como perdido. No devuelve stock porque el
 * elemento no regresó al inventario.
 */
export async function marcarPerdido(
  id: string,
  observaciones = ''
): Promise<ResultadoOperacionPrestamo> {
  exigirPermiso('editarEntrega');

  const actualRes = await Prestamos_TemporalesService.get(id);
  if (!actualRes.success || !actualRes.data) {
    throw errorPrestamo(
      actualRes.error,
      'No se pudo leer el préstamo antes de marcarlo como perdido.'
    );
  }

  const actual = mapearPrestamo(actualRes.data);
  if (actual.estado !== 'Prestado') {
    throw new Error(
      `El préstamo ${actual.codigo} ya está ${actual.estado.toLowerCase()}; no se puede marcar como perdido.`
    );
  }

  const usuario = usuarioSesion();
  const prestamo = await actualizarPrestamo(id, {
    Estado: 'Perdido',
    ObservacionesDevolucion:
      normalizarEspacios(observaciones) ||
      'Marcado como perdido desde la gestión de préstamos.',
    RecibirPor: usuario,
  });

  return { prestamo };
}
