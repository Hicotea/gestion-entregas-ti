import { exigirPermiso, PermisoDenegadoError, tienePermiso } from '../auth/permisos';
import { leerSesion } from '../auth/sesion';
import type { Inventario_StockRead, Inventario_StockWrite } from '../generated/models/Inventario_StockModel';
import { Inventario_StockService } from '../generated/services/Inventario_StockService';
import {
  claveComparacionTexto,
  normalizarEspacios,
  sincronizarMarcasConRegistros,
} from './marcas';
import { sincronizarModelosEquipoConRegistros } from './catalogosFormulario';
import { getAllDeliveriesPaginado } from './sharepoint';
import type { CategoriaInventario, EstadoInventario } from './types';
import {
  ErrorConector,
  extraerDetalleErrorConector,
} from '../services/errorConector';

export type TipoProducto = 'Diadema' | 'Mouse' | 'Teclado' | 'Base' | 'Combo';

export const TIPOS_PRODUCTO: readonly TipoProducto[] = [
  'Diadema',
  'Mouse',
  'Teclado',
  'Base',
  'Combo',
];

export const CATEGORIAS_INVENTARIO: readonly CategoriaInventario[] = [
  'Equipo de Cómputo',
  'Periférico',
  'Red',
  'Otro',
];

export const ESTADOS_INVENTARIO: readonly EstadoInventario[] = [
  'Disponible',
  'Entregado',
  'En Reparación',
  'Baja',
];

export type TipoMovimiento = 'Entrada' | 'Salida' | 'Devolucion' | 'Ajuste';

export interface ProductoStock {
  id: string;
  productoIdNumero: number;
  titulo: string;
  tipoProducto: TipoProducto;
  /** Texto original de TipoProducto en SharePoint (ej. Portátil, Mouse, Switch) */
  tipoProductoTexto: string;
  marca: string;
  modelo: string;
  /** Formato limpio "Marca Modelo" */
  nombreProducto: string;
  stock: number;
  stockMinimo: number;
  activo: boolean;
  estadoStock: 'disponible' | 'bajo' | 'agotado';
  categoria: CategoriaInventario;
  controlPorSerial: boolean;
  serial: string;
  placa: string;
  procesador: string;
  ram: string;
  almacenamiento: string;
  propietario?: string;
  responsableActual?: string;
  correoResponsable?: string;
  telefonoResponsable?: string;
  ciudad?: string;
  centroOperativo?: string;
  actaAsignacion?: string;
  vigenciaInicio?: string;
  vigenciaFin?: string;
  fechaUltimaEntrega?: string;
  observaciones?: string;
  modified?: string;
  estado: EstadoInventario;
  entregaAsignada: string;
  /** True si en SharePoint aún no tiene Categoria o Estado asignados */
  sinMigrar?: boolean;
}

export interface MetadatosExtendidosEquipo {
  propietario?: string;
  responsableActual?: string;
  correoResponsable?: string;
  telefonoResponsable?: string;
  ciudad?: string;
  centroOperativo?: string;
  actaAsignacion?: string;
  vigenciaInicio?: string;
  vigenciaFin?: string;
  fechaUltimaEntrega?: string;
  observaciones?: string;
}

export type CategoriaSharePoint =
  | 'Equipo de Cómputo'
  | 'Periférico'
  | 'Red'
  | 'Otro';

export type EstadoSharePoint =
  | 'Disponible'
  | 'Entregado'
  | 'En Reparación'
  | 'Baja';

export function aCategoriaSharePoint(valor: unknown): CategoriaSharePoint {
  const c = claveComparacionTexto(leerTexto(valor));
  if (
    c.includes('equipo') ||
    c.includes('computo') ||
    c.includes('portatil') ||
    c.includes('desktop')
  ) {
    return 'Equipo de Cómputo';
  }
  if (c === 'red' || c.includes('redes')) {
    return 'Red';
  }
  if (c.includes('otro')) {
    return 'Otro';
  }
  return 'Periférico';
}

export function aEstadoSharePoint(valor: unknown): EstadoSharePoint {
  const c = claveComparacionTexto(leerTexto(valor));
  if (
    c.includes('entregad') ||
    c.includes('asignad') ||
    c.includes('en uso') ||
    c.includes('activo')
  ) {
    return 'Entregado';
  }
  if (
    c.includes('reparaci') ||
    c.includes('mantenim') ||
    c.includes('garanti')
  ) {
    return 'En Reparación';
  }
  if (c.includes('baja') || c.includes('danad')) {
    return 'Baja';
  }
  return 'Disponible';
}

export function sonCategoriasIguales(a: unknown, b: unknown): boolean {
  return (
    claveComparacionTexto(leerTexto(a)) === claveComparacionTexto(leerTexto(b))
  );
}

export function sonEstadosIguales(a: unknown, b: unknown): boolean {
  return (
    claveComparacionTexto(leerTexto(a)) === claveComparacionTexto(leerTexto(b))
  );
}

export function esCategoriaEquipoComputo(categoria: unknown): boolean {
  return sonCategoriasIguales(categoria, 'Equipo de Cómputo');
}

/** Registro sintetizado desde Relacion_Entregas para la búsqueda por serie. */
export interface MovimientoStock {
  id: string;
  titulo: string;
  productoId: number;
  movimiento: TipoMovimiento;
  cantidad: number;
  stockAntes: number;
  /** Stock resultante; se conserva para la vista, aunque la búsqueda por serie no lo calcula. */
  stockAhora: number;
  responsable: string;
  referencia: string;
  usuario: string;
  nota: string;
  /** Fecha de la entrega asociada a la serie. */
  fechaMovimiento: string;
  serie: string;
  serieTeclado: string;
  serieMouse: string;
}

export interface ResultadoPaginado<T> {
  items: T[];
  parcial: boolean;
  advertencia?: string;
}

function errorOperacion(error: unknown, mensajePorDefecto: string): Error {
  if (error instanceof ErrorConector) return error;
  return new ErrorConector(
    extraerDetalleErrorConector(error, mensajePorDefecto)
  );
}

/** Lee un campo de texto o columna Choice expuesta como `{ Value: string }`. */
export function leerTexto(campo: unknown): string {
  if (typeof campo === 'string') return campo.trim();
  if (typeof campo === 'number' && Number.isFinite(campo)) return String(campo);
  if (typeof campo === 'object' && campo !== null && 'Value' in campo) {
    const valor = (campo as { Value?: unknown }).Value;
    if (typeof valor === 'string') return valor.trim();
    if (typeof valor === 'number' && Number.isFinite(valor)) return String(valor);
  }
  return '';
}

/** Lee un campo booleano o columna Sí/No expuesta como primitivo o `{ Value }`. */
export function leerBooleano(campo: unknown, porDefecto = true): boolean {
  if (typeof campo === 'boolean') return campo;
  if (typeof campo === 'number') return campo === 1;
  if (typeof campo === 'string') {
    const v = campo.trim().toLowerCase();
    if (['true', '1', 'sí', 'si', 'yes', 'activo'].includes(v)) return true;
    if (['false', '0', 'no', 'inactivo'].includes(v)) return false;
  }
  if (typeof campo === 'object' && campo !== null && 'Value' in campo) {
    return leerBooleano((campo as { Value?: unknown }).Value, porDefecto);
  }
  if (campo === undefined || campo === null) return porDefecto;
  return Boolean(campo);
}

/** Lee un número entero desde primitivo o `{ Value }`. */
export function leerEntero(campo: unknown, porDefecto = 0): number {
  if (typeof campo === 'number' && Number.isFinite(campo)) {
    return Math.trunc(campo);
  }
  if (typeof campo === 'string' && campo.trim() !== '') {
    const n = Number(campo.trim());
    if (Number.isFinite(n)) return Math.trunc(n);
  }
  if (typeof campo === 'object' && campo !== null && 'Value' in campo) {
    return leerEntero((campo as { Value?: unknown }).Value, porDefecto);
  }
  return porDefecto;
}

export function normalizarTipoProducto(valor: unknown): TipoProducto {
  const texto = claveComparacionTexto(leerTexto(valor));
  if (texto.includes('combo')) return 'Combo';
  if (texto.includes('mouse') || texto.includes('raton')) return 'Mouse';
  if (texto.includes('teclado') || texto.includes('keyboard')) return 'Teclado';
  if (texto.includes('base') || texto.includes('dock')) return 'Base';
  return 'Diadema';
}

export function normalizarCategoriaInventario(valor: unknown): CategoriaInventario {
  return aCategoriaSharePoint(valor);
}

export function normalizarEstadoInventario(valor: unknown): EstadoInventario {
  return aEstadoSharePoint(valor);
}

export function unidadTipoProducto(tipo: TipoProducto): string {
  return tipo === 'Combo' ? 'cajas' : 'uds.';
}

export function construirNombreProducto(
  marca: string,
  modelo: string,
  tituloRespaldo = ''
): string {
  const m = normalizarEspacios(marca);
  const mod = normalizarEspacios(modelo);
  if (m && mod) {
    if (claveComparacionTexto(mod).startsWith(claveComparacionTexto(m) + ' ')) {
      return mod;
    }
    return `${m} ${mod}`;
  }
  return m || mod || normalizarEspacios(tituloRespaldo) || 'Producto sin nombre';
}

export function mapearProductoStock(record: Inventario_StockRead): ProductoStock {
  const idNumero = leerEntero(record.ID, 0);
  const idStr = String(idNumero);
  const titulo = leerTexto(record.Title);
  const tipoProductoTexto = normalizarEspacios(leerTexto(record.TipoProducto));
  const tipoProducto = normalizarTipoProducto(record.TipoProducto);
  const marca = normalizarEspacios(leerTexto(record.Marca));
  const modelo = normalizarEspacios(leerTexto(record.Modelo));
  const nombreProducto = construirNombreProducto(marca, modelo, titulo);
  const activo = leerBooleano(record.Activo, true);

  const categoriaRaw = leerTexto(record.Categoria);
  const estadoRaw = leerTexto(record.Estado);
  const sinMigrar = !categoriaRaw || !estadoRaw;

  const categoria = normalizarCategoriaInventario(categoriaRaw);
  const controlPorSerial = leerBooleano(record.ControPorSerial, false);
  const estado = normalizarEstadoInventario(estadoRaw);
  const serial = normalizarEspacios(leerTexto(record.Serial));
  const placa = normalizarEspacios(leerTexto(record.Placa));
  const procesador = normalizarEspacios(leerTexto(record.Procesador));
  const ram = normalizarEspacios(leerTexto(record.RAM));
  const almacenamiento = normalizarEspacios(leerTexto(record.Almacenamiento));
  const propietario = normalizarEspacios(leerTexto(record.Propietario)) || undefined;
  const responsableActual = normalizarEspacios(leerTexto(record.ResponsableActual)) || undefined;
  const correoResponsable = normalizarEspacios(leerTexto(record.CorreoResponsable)) || undefined;
  const telefonoResponsable = normalizarEspacios(leerTexto(record.TelefonoResponsable)) || undefined;
  const ciudad = normalizarEspacios(leerTexto(record.Ciudad)) || undefined;
  const centroOperativo = normalizarEspacios(leerTexto(record.CentroOperativo)) || undefined;
  const actaAsignacion = normalizarEspacios(leerTexto(record.ActaAsignacion)) || undefined;
  const vigenciaInicio = normalizarEspacios(leerTexto(record.VigenciaInicio)) || undefined;
  const vigenciaFin = normalizarEspacios(leerTexto(record.VigenciaFin)) || undefined;
  const fechaUltimaEntrega = normalizarEspacios(leerTexto(record.FechaUltimaEntrega)) || undefined;
  const observaciones =
    normalizarEspacios(
      leerTexto((record as unknown as Record<string, unknown>).Observaciones)
    ) || undefined;
  const modified = leerTexto(record.Modified);
  const entregaAsignada = normalizarEspacios(leerTexto(record.EntregaAsignada));

  const stockLeido = Math.max(0, leerEntero(record.Stock, controlPorSerial ? 1 : 0));
  const stock = controlPorSerial ? (estado === 'Disponible' ? 1 : 0) : stockLeido;
  const stockMinimo = controlPorSerial ? 0 : Math.max(0, leerEntero(record.StockMinimo, 0));

  let estadoStock: ProductoStock['estadoStock'] = 'disponible';
  if (controlPorSerial) {
    estadoStock = estado === 'Disponible' ? 'disponible' : 'agotado';
  } else if (stock === 0) {
    estadoStock = 'agotado';
  } else if (stock <= stockMinimo) {
    estadoStock = 'bajo';
  }

  return {
    id: idStr,
    productoIdNumero: idNumero,
    titulo: titulo || nombreProducto,
    tipoProducto,
    tipoProductoTexto: tipoProductoTexto || tipoProducto,
    marca,
    modelo,
    nombreProducto,
    stock,
    stockMinimo,
    activo,
    estadoStock,
    categoria,
    controlPorSerial,
    serial,
    placa,
    procesador,
    ram,
    almacenamiento,
    propietario,
    responsableActual,
    correoResponsable,
    telefonoResponsable,
    ciudad,
    centroOperativo,
    actaAsignacion,
    vigenciaInicio,
    vigenciaFin,
    fechaUltimaEntrega,
    observaciones,
    modified,
    estado,
    entregaAsignada,
    sinMigrar,
  };
}


export function formatearFechaMovimiento(valor: string): string {
  if (!valor) return '—';
  const fecha = new Date(valor);
  if (Number.isNaN(fecha.getTime())) return valor;
  return fecha.toLocaleString('es-CO', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function ordenarMovimientosMasRecientePrimero(
  lista: MovimientoStock[]
): MovimientoStock[] {
  return [...lista].sort((a, b) => {
    const tA = a.fechaMovimiento ? Date.parse(a.fechaMovimiento) : NaN;
    const tB = b.fechaMovimiento ? Date.parse(b.fechaMovimiento) : NaN;
    if (Number.isFinite(tA) && Number.isFinite(tB) && tA !== tB) {
      return tB - tA;
    }
    return Number(b.id || 0) - Number(a.id || 0);
  });
}

function exigirPermisoEntregaOInventario(): void {
  const sesion = leerSesion();
  if (!sesion) {
    throw new PermisoDenegadoError('Su sesión no es válida. Inicie sesión de nuevo.');
  }
  const permitido =
    tienePermiso(sesion.rol, 'crearEntrega') ||
    tienePermiso(sesion.rol, 'editarEntrega') ||
    tienePermiso(sesion.rol, 'eliminarEntrega') ||
    tienePermiso(sesion.rol, 'entradaStock') ||
    tienePermiso(sesion.rol, 'ajustarStock');
  if (!permitido) {
    throw new PermisoDenegadoError();
  }
}

export interface OpcionesConsultaStock {
  select?: string[];
  filter?: string;
  orderBy?: string[];
}

/**
 * Consulta paginada de todos los productos de `Inventario_Stock`.
 * Informa si el resultado es parcial en caso de interrupción de paginación.
 */
export async function listarProductosStockPaginado(
  opciones?: OpcionesConsultaStock
): Promise<ResultadoPaginado<ProductoStock>> {
  const filas: Inventario_StockRead[] = [];
  let skipToken: string | undefined;
  let paginas = 0;
  const MAX_PAGINAS = 50;

  try {
    do {
      const res = await Inventario_StockService.getAll({
        maxPageSize: 500,
        ...(opciones?.select ? { select: opciones.select } : {}),
        ...(opciones?.filter ? { filter: opciones.filter } : {}),
        ...(opciones?.orderBy ? { orderBy: opciones.orderBy } : {}),
        ...(skipToken ? { skipToken } : {}),
      });
      if (!res.success) {
        if (filas.length > 0) {
          const itemsParciales = filas.map(mapearProductoStock);
          sincronizarMarcasConRegistros(itemsParciales.map((p) => p.marca));
          return {
            items: itemsParciales,
            parcial: true,
            advertencia:
              'Se muestra un listado parcial de productos porque se interrumpió la carga de páginas adicionales.',
          };
        }
        throw errorOperacion(res.error, 'No se pudo cargar Inventario_Stock.');
      }
      filas.push(...(res.data ?? []));
      skipToken = res.skipToken;
      paginas += 1;
    } while (skipToken && paginas < MAX_PAGINAS);
  } catch (err) {
    if (filas.length > 0) {
      const itemsParciales = filas.map(mapearProductoStock);
      sincronizarMarcasConRegistros(itemsParciales.map((p) => p.marca));
      return {
        items: itemsParciales,
        parcial: true,
        advertencia:
          'Resultado parcial: no se pudieron recuperar todas las páginas de Inventario_Stock.',
      };
    }
    throw errorOperacion(err, 'No se pudo cargar Inventario_Stock.');
  }

  const items = filas.map(mapearProductoStock).sort((a, b) =>
    a.nombreProducto.localeCompare(b.nombreProducto, 'es', { sensitivity: 'base' })
  );
  sincronizarMarcasConRegistros(items.map((p) => p.marca));
  sincronizarModelosEquipoConRegistros(
    items.filter((p) => p.controlPorSerial).map((p) => p.modelo)
  );

  const parcial = Boolean(skipToken);
  return {
    items,
    parcial,
    advertencia: parcial
      ? 'Resultado parcial: existen más registros en Inventario_Stock de los mostrados.'
      : undefined,
  };
}

export async function listarProductosStock(): Promise<ProductoStock[]> {
  const res = await listarProductosStockPaginado();
  return res.items;
}

async function releerProductoAntesDeEscribir(
  productoId: string | number
): Promise<ProductoStock> {
  const idStr = String(productoId).trim();
  if (!idStr) {
    throw new Error('Identificador de producto inválido.');
  }
  const res = await Inventario_StockService.get(idStr);
  if (!res.success || !res.data) {
    throw errorOperacion(
      res.error,
      `No se pudo releer el producto #${idStr} desde Inventario_Stock.`
    );
  }
  return mapearProductoStock(res.data);
}

/**
 * Descontar(productoId, cantidad)
 * - Actualiza el Stock en Inventario_Stock.
 */
export async function Descontar(
  productoId: string | number,
  cantidad = 1
): Promise<{ producto: ProductoStock }> {
  exigirPermisoEntregaOInventario();

  if (!Number.isInteger(cantidad) || cantidad <= 0) {
    throw new Error('La cantidad a descontar debe ser un número entero mayor que 0.');
  }

  const actual = await releerProductoAntesDeEscribir(productoId);
  if (!actual.activo) {
    throw new Error(
      `El producto "${actual.nombreProducto}" está inactivo y no puede descontarse.`
    );
  }
  if (actual.stock < cantidad) {
    const unidad = unidadTipoProducto(actual.tipoProducto);
    throw new Error(
      `Stock insuficiente para "${actual.nombreProducto}" (${actual.tipoProducto}): disponible ${actual.stock} ${unidad}, requerido ${cantidad} ${unidad}.`
    );
  }

  const stockAhora = actual.stock - cantidad;
  const updateRes = await Inventario_StockService.update(actual.id, {
    Stock: stockAhora,
  });
  if (!updateRes.success) {
    throw errorOperacion(
      updateRes.error,
      `No se pudo descontar el stock de "${actual.nombreProducto}".`
    );
  }

  const productoActualizado: ProductoStock = {
    ...actual,
    stock: stockAhora,
    estadoStock:
      stockAhora === 0
        ? 'agotado'
        : stockAhora <= actual.stockMinimo
          ? 'bajo'
          : 'disponible',
  };

  return { producto: productoActualizado };
}

/**
 * Devolver(productoId, cantidad)
 * - Suma unidades al stock en Inventario_Stock.
 */
export async function Devolver(
  productoId: string | number,
  cantidad = 1
): Promise<{ producto: ProductoStock }> {
  exigirPermisoEntregaOInventario();

  if (!Number.isInteger(cantidad) || cantidad <= 0) {
    throw new Error('La cantidad a devolver debe ser un número entero mayor que 0.');
  }

  const actual = await releerProductoAntesDeEscribir(productoId);
  const stockAhora = actual.stock + cantidad;

  const updateRes = await Inventario_StockService.update(actual.id, {
    Stock: stockAhora,
  });
  if (!updateRes.success) {
    throw errorOperacion(
      updateRes.error,
      `No se pudo devolver el stock de "${actual.nombreProducto}".`
    );
  }

  const productoActualizado: ProductoStock = {
    ...actual,
    stock: stockAhora,
    estadoStock:
      stockAhora === 0
        ? 'agotado'
        : stockAhora <= actual.stockMinimo
          ? 'bajo'
          : 'disponible',
  };

  return { producto: productoActualizado };
}

/**
 * Entrada(productoId, cantidad, nota)
 * - Suma unidades al stock en Inventario_Stock.
 */
export async function Entrada(
  productoId: string | number,
  cantidad: number,
  _nota?: string
): Promise<{ producto: ProductoStock }> {
  // La nota se conserva en la interfaz, aunque el historial de movimientos ya no se registra.
  void _nota;
  exigirPermiso('entradaStock');

  if (!Number.isInteger(cantidad) || cantidad <= 0) {
    throw new Error('La cantidad de entrada debe ser un número entero mayor que 0.');
  }

  const actual = await releerProductoAntesDeEscribir(productoId);
  const stockAhora = actual.stock + cantidad;

  const updateRes = await Inventario_StockService.update(actual.id, {
    Stock: stockAhora,
  });
  if (!updateRes.success) {
    throw errorOperacion(
      updateRes.error,
      `No se pudo registrar la entrada de stock para "${actual.nombreProducto}".`
    );
  }

  const productoActualizado: ProductoStock = {
    ...actual,
    stock: stockAhora,
    estadoStock:
      stockAhora === 0
        ? 'agotado'
        : stockAhora <= actual.stockMinimo
          ? 'bajo'
          : 'disponible',
  };

  return { producto: productoActualizado };
}

/**
 * Ajustar(productoId, nuevoStock, nota)
 * - Fija el stock en Inventario_Stock.
 */
export async function Ajustar(
  productoId: string | number,
  nuevoStock: number,
  _nota?: string
): Promise<{ producto: ProductoStock }> {
  // La nota se conserva en la interfaz, aunque el historial de movimientos ya no se registra.
  void _nota;
  exigirPermiso('ajustarStock');

  if (!Number.isInteger(nuevoStock) || nuevoStock < 0) {
    throw new Error('El nuevo stock debe ser un número entero mayor o igual a 0.');
  }

  const actual = await releerProductoAntesDeEscribir(productoId);
  const updateRes = await Inventario_StockService.update(actual.id, {
    Stock: nuevoStock,
  });
  if (!updateRes.success) {
    throw errorOperacion(
      updateRes.error,
      `No se pudo ajustar el stock de "${actual.nombreProducto}".`
    );
  }

  const productoActualizado: ProductoStock = {
    ...actual,
    stock: nuevoStock,
    estadoStock:
      nuevoStock === 0
        ? 'agotado'
        : nuevoStock <= actual.stockMinimo
          ? 'bajo'
          : 'disponible',
  };

  return { producto: productoActualizado };
}

/**
 * Crea un nuevo producto en `Inventario_Stock`.
 * Evita duplicados de `TipoProducto + Marca + Modelo`.
 */
export async function crearProductoStock(datos: {
  tipoProducto: TipoProducto;
  marca: string;
  modelo: string;
  stockInicial: number;
  stockMinimo: number;
}): Promise<{ producto: ProductoStock }> {
  exigirPermiso('gestionarProductos');

  const marca = normalizarEspacios(datos.marca);
  const modelo = normalizarEspacios(datos.modelo);
  if (!marca || !modelo) {
    throw new Error('La marca y el modelo son obligatorios.');
  }
  if (!Number.isInteger(datos.stockInicial) || datos.stockInicial < 0) {
    throw new Error('El stock inicial debe ser un número entero mayor o igual a 0.');
  }
  if (!Number.isInteger(datos.stockMinimo) || datos.stockMinimo < 0) {
    throw new Error('El stock mínimo debe ser un número entero mayor o igual a 0.');
  }

  const existentes = await listarProductosStock();
  const claveTipo = claveComparacionTexto(datos.tipoProducto);
  const claveMarca = claveComparacionTexto(marca);
  const claveModelo = claveComparacionTexto(modelo);
  const claveNombreCompleto = claveComparacionTexto(
    construirNombreProducto(marca, modelo)
  );

  const duplicado = existentes.find(
    (item) =>
      claveComparacionTexto(item.tipoProducto) === claveTipo &&
      ((claveComparacionTexto(item.marca) === claveMarca &&
        claveComparacionTexto(item.modelo) === claveModelo) ||
        claveComparacionTexto(item.nombreProducto) === claveNombreCompleto)
  );

  if (duplicado) {
    throw new Error(
      `Ya existe el producto "${duplicado.nombreProducto}" en el tipo ${duplicado.tipoProducto}.`
    );
  }

  const nombreProducto = construirNombreProducto(marca, modelo);
  const payload: Omit<Inventario_StockWrite, 'ID'> = {
    Title: nombreProducto,
    TipoProducto: datos.tipoProducto,
    Marca: marca,
    Modelo: modelo,
    Stock: datos.stockInicial,
    StockMinimo: datos.stockMinimo,
    Activo: true,
    Categoria: 'Periférico',
    ControPorSerial: false,
    Estado: 'Disponible',
  };

  const createRes = await Inventario_StockService.create(payload);
  if (!createRes.success || !createRes.data) {
    throw errorOperacion(
      createRes.error,
      'No se pudo crear el producto en Inventario_Stock.'
    );
  }

  const productoCreado = mapearProductoStock(createRes.data);
  sincronizarMarcasConRegistros([marca]);

  return { producto: productoCreado };
}

/**
 * Activa o desactiva un producto (`Activo = false` en vez de borrarlo).
 * Permitido solo para Administrador.
 */
export async function cambiarEstadoActivoProducto(
  productoId: string | number,
  activo: boolean
): Promise<ProductoStock> {
  exigirPermiso('gestionarProductos');
  const idStr = String(productoId).trim();
  const res = await Inventario_StockService.update(idStr, { Activo: activo });
  if (!res.success || !res.data) {
    throw errorOperacion(
      res.error,
      `No se pudo ${activo ? 'activar' : 'desactivar'} el producto.`
    );
  }
  return mapearProductoStock(res.data);
}

/** Texto que se guarda cuando el periférico no tiene serie visible. */
export const SIN_SERIE = 'sin serie';

/** Normaliza una serie: sin espacios sobrantes y en mayúsculas. "sin serie" se conserva en minúsculas. */
export function normalizarSerie(valor: string): string {
  const limpio = normalizarEspacios(valor).toUpperCase();
  return limpio === SIN_SERIE.toUpperCase() ? SIN_SERIE : limpio;
}

export function esSinSerie(valor: string): boolean {
  return normalizarEspacios(valor).toLowerCase() === SIN_SERIE;
}

/**
 * Consulta en las entregas registradas (Relacion_Entregas) la serie indicada.
 * Alimenta la búsqueda por serie de la página de inventario.
 */
export async function listarMovimientosPorSerie(
  serie: string
): Promise<MovimientoStock[]> {
  const serieNorm = normalizarSerie(serie);
  if (!serieNorm || esSinSerie(serieNorm)) return [];

  const [entregasPaginadas, productos] = await Promise.all([
    getAllDeliveriesPaginado(),
    listarProductosStock(),
  ]);
  if (entregasPaginadas.parcial) {
    throw new Error(
      entregasPaginadas.advertencia ||
        'No se pudieron cargar todas las entregas; no se puede verificar la serie.'
    );
  }
  const entregas = entregasPaginadas.items;

  const claveBuscada = claveComparacionTexto(serieNorm);
  const resultados: MovimientoStock[] = [];

  for (const ent of entregas) {
    const sCaja = normalizarSerie(ent.serieCaja || '');
    const sTeclado = normalizarSerie(ent.serieTeclado || '');
    const sMouse = normalizarSerie(ent.serieMouse || '');

    const coincideCaja = claveComparacionTexto(sCaja) === claveBuscada;
    const coincideTeclado = claveComparacionTexto(sTeclado) === claveBuscada;
    const coincideMouse = claveComparacionTexto(sMouse) === claveBuscada;

    const perifCoincidente = ent.perifericos?.find(
      (p) => claveComparacionTexto(normalizarSerie(p.serial)) === claveBuscada
    );

    if (coincideCaja || coincideTeclado || coincideMouse || perifCoincidente) {
      let prodId = 0;
      if (ent.comboEntregado) {
        const prodCombo = buscarProductoComboPorNombre(
          productos,
          ent.comboEntregado
        );
        if (prodCombo) {
          prodId = prodCombo.productoIdNumero || Number(prodCombo.id);
        }
      }
      if (!prodId && perifCoincidente) {
        const prod = productos.find(
          (p) =>
            claveComparacionTexto(p.nombreProducto) ===
            claveComparacionTexto(perifCoincidente.nombre)
        );
        if (prod) {
          prodId = prod.productoIdNumero || Number(prod.id);
        }
      }

      const entregadaCompletamenteDevuelta =
        ent.estadoEntrega === 'Devuelta' || ent.estadoEntrega === 'Anulada';
      const itemDevueltoPorSerie = ent.itemsInventario?.some(
        (it) =>
          claveComparacionTexto(normalizarSerie(it.serial || '')) === claveBuscada &&
          Boolean(it.devuelto)
      );
      const tipoMov: TipoMovimiento =
        entregadaCompletamenteDevuelta || itemDevueltoPorSerie ? 'Devolucion' : 'Salida';

      resultados.push({
        id: ent.id,
        titulo: `${tipoMov === 'Devolucion' ? 'Devolución' : 'Salida'} - ${
          ent.comboEntregado ||
          perifCoincidente?.nombre ||
          ent.equipoNombre ||
          'Periférico'
        }`,
        productoId: prodId,
        movimiento: tipoMov,
        cantidad: 1,
        stockAntes: 0,
        stockAhora: 0,
        responsable: ent.responsable || 'Sin responsable',
        referencia: ent.placaActivo || '',
        usuario: ent.devueltoPor || 'Sistema',
        nota: ent.observacionesDevolucion || ent.observaciones || '',
        fechaMovimiento: ent.fechaEntrega || '',
        serie:
          sCaja ||
          (perifCoincidente?.serial
            ? normalizarSerie(perifCoincidente.serial)
            : ''),
        serieTeclado: sTeclado,
        serieMouse: sMouse,
      });
    }
  }

  return ordenarMovimientosMasRecientePrimero(resultados);
}

/**
 * Comprueba si una serie (de caja o periférico individual) está disponible consultando Relacion_Entregas.
 * Si ya fue entregada, bloquea indicando a quién y cuándo.
 * No aplica a "sin serie".
 */
export async function comprobarSerieDisponible(
  serie: string,
  etiqueta?: string
): Promise<void> {
  const serieNorm = normalizarSerie(serie);
  if (!serieNorm || esSinSerie(serieNorm)) return;

  const entregasConSerie = await listarMovimientosPorSerie(serieNorm);
  const entregaActiva = entregasConSerie[0];
  if (entregaActiva && entregaActiva.movimiento === 'Salida') {
    const quien = entregaActiva.responsable || 'otra persona';
    const cuando = entregaActiva.fechaMovimiento
      ? formatearFechaMovimiento(entregaActiva.fechaMovimiento)
      : 'una fecha no registrada';
    const desc = etiqueta ? ` (${etiqueta.toLowerCase()})` : '';
    throw new Error(
      `La serie ${serieNorm}${desc} ya está entregada a ${quien} desde ${cuando}. Registre primero su devolución.`
    );
  }
}

/**
 * Busca un producto de tipo Combo por su nombre ("Marca Modelo").
 */
export function buscarProductoComboPorNombre(
  productos: ProductoStock[],
  nombre: string
): ProductoStock | undefined {
  const clave = claveComparacionTexto(nombre);
  if (!clave) return undefined;
  return productos.find(
    (p) => p.tipoProducto === 'Combo' && claveComparacionTexto(p.nombreProducto) === clave
  );
}
