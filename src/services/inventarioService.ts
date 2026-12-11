import { exigirPermiso, PermisoDenegadoError, tienePermiso } from '../auth/permisos';
import { leerSesion } from '../auth/sesion';
import {
  claveComparacionTexto,
  normalizarEspacios,
  sincronizarMarcasConRegistros,
} from '../data/marcas';
import { sincronizarModelosEquipoConRegistros } from '../data/catalogosFormulario';
import {
  aCategoriaSharePoint,
  aEstadoSharePoint,
  construirNombreProducto,
  listarProductosStock,
  listarProductosStockPaginado,
  mapearProductoStock,
  normalizarSerie,
  sonCategoriasIguales,
  type ProductoStock,
  type ResultadoPaginado,
} from '../data/stock';
import type {
  CategoriaInventario,
  CondicionDevolucion,
  EntregaEquipo,
  EstadoEntrega,
  EstadoInventario,
  ItemInventarioEntrega,
} from '../data/types';
import type { Inventario_StockWrite } from '../generated/models/Inventario_StockModel';
import { Inventario_StockService } from '../generated/services/Inventario_StockService';

export interface MapeoInventarioEquipo {
  marca: string;
  modelo: string;
  serial: string;
  placa: string;
  procesador: string;
  ram: string;
  almacenamiento: string;
  propietario: string;
  nombreEquipoSugerido: string;
}

function limpiarCampoMapeo(valor: string | null | undefined): string {
  const texto = normalizarEspacios(valor ?? '');
  if (!texto) return '';
  const lower = texto.toLowerCase();
  if (
    lower === 'undefined' ||
    lower === 'null' ||
    lower === 'n/a' ||
    lower === 'na' ||
    lower === '—' ||
    lower === '-'
  ) {
    return '';
  }
  return texto;
}

/**
 * Centraliza el mapeo de un artículo de `Inventario_Stock` hacia los campos
 * del formulario "Nueva entrega" / `RelacionEntregas`:
 * - Marca → MARCA
 * - Modelo → MODELO
 * - Serial → SERIAL
 * - Placa → PLACA
 * - Procesador → PROCESADOR
 * - RAM → RAM
 * - Almacenamiento → ALMACENAMIENTO
 * - Propietario → PROPIETARIO
 * - Sugerencia para NOMBREEQUIPO cuando está vacío: "<Marca> <Modelo>".
 * Si un dato está vacío en el inventario, devuelve "" (nunca "N/A" ni "undefined").
 */
export function mapInventarioAEntrega(
  item: ProductoStock
): MapeoInventarioEquipo {
  const marca = limpiarCampoMapeo(item.marca);
  const modelo = limpiarCampoMapeo(item.modelo);
  const serialLimpio = limpiarCampoMapeo(item.serial);
  const serial = serialLimpio ? normalizarSerie(serialLimpio) : '';
  const placa = limpiarCampoMapeo(item.placa).toUpperCase();
  const procesador = limpiarCampoMapeo(item.procesador);
  const ram = limpiarCampoMapeo(item.ram);
  const almacenamiento = limpiarCampoMapeo(item.almacenamiento);
  const propietario = limpiarCampoMapeo(item.propietario);
  const nombreEquipoSugerido = [marca, modelo].filter(Boolean).join(' ');

  return {
    marca,
    modelo,
    serial,
    placa,
    procesador,
    ram,
    almacenamiento,
    propietario,
    nombreEquipoSugerido,
  };
}

export interface DatosGuardarInventario {
  titulo?: string;
  categoria: CategoriaInventario;
  tipoProductoTexto: string;
  marca: string;
  modelo: string;
  controlPorSerial: boolean;
  stock: number;
  stockMinimo: number;
  serial: string;
  placa: string;
  procesador: string | null;
  ram: string | null;
  almacenamiento: string | null;
  propietario?: string | null;
  estado: EstadoInventario;
}

export interface ResultadoValidacionDisponibilidad {
  disponible: boolean;
  noDisponibles: string[];
  mensajeError: string;
}

export interface ResultadoDescuentoInventario {
  exitosos: string[];
  fallidos: string[];
}

export interface SolicitudReintegroItem {
  item: ItemInventarioEntrega;
  cantidadADevolver: number;
  condicion: CondicionDevolucion;
}

export interface ItemReintegradoDetalle {
  idInventario: string;
  nombre: string;
  serial: string;
  cantidadDevuelta: number;
  condicion: CondicionDevolucion;
  fechaDevolucion: string;
}

export interface ResultadoReintegroInventario {
  reintegrados: ItemReintegradoDetalle[];
  fallidos: { nombre: string; razon: string }[];
}

export interface RegistroHistorialEquipo {
  entregaId: string;
  responsable: string;
  cargo: string;
  centroOperativo: string;
  fechaEntrega: string;
  estadoEntrega: EstadoEntrega;
  devuelto: boolean;
  fechaDevolucion: string;
  condicion: string;
  devueltoPor: string;
  observacionesDevolucion: string;
}

function errorOperacion(error: unknown, mensajePorDefecto: string): Error {
  if (error instanceof Error && error.message.trim()) return error;
  if (typeof error === 'object' && error !== null && 'message' in error) {
    const msg = (error as { message?: unknown }).message;
    if (typeof msg === 'string' && msg.trim()) {
      return new Error(msg.trim());
    }
  }
  return new Error(mensajePorDefecto);
}

function exigirPermisoOperacionInventario(): void {
  const sesion = leerSesion();
  if (!sesion) {
    throw new PermisoDenegadoError('Su sesión no es válida. Inicie sesión de nuevo.');
  }
  const permitido =
    tienePermiso(sesion.rol, 'crearEntrega') ||
    tienePermiso(sesion.rol, 'editarEntrega') ||
    tienePermiso(sesion.rol, 'eliminarEntrega') ||
    tienePermiso(sesion.rol, 'entradaStock') ||
    tienePermiso(sesion.rol, 'ajustarStock') ||
    tienePermiso(sesion.rol, 'gestionarProductos');
  if (!permitido) {
    throw new PermisoDenegadoError();
  }
}

/**
 * Lista todos los artículos de `Inventario_Stock`.
 */
export async function listar(): Promise<ProductoStock[]> {
  return listarProductosStock();
}

/**
 * Lista los artículos de `Inventario_Stock` con información de paginación.
 */
export async function listarPaginado(): Promise<ResultadoPaginado<ProductoStock>> {
  return listarProductosStockPaginado();
}

/**
 * Relee un artículo puntual de `Inventario_Stock` por su ID.
 */
export async function obtenerArticuloPorId(id: string | number): Promise<ProductoStock> {
  const idStr = String(id).trim();
  if (!idStr) {
    throw new Error('Identificador de artículo de inventario inválido.');
  }
  const res = await Inventario_StockService.get(idStr);
  if (!res.success || !res.data) {
    throw errorOperacion(
      res.error,
      `No se pudo consultar el artículo #${idStr} en Inventario_Stock.`
    );
  }
  return mapearProductoStock(res.data);
}

/**
 * Valida que un serial no esté duplicado en `Inventario_Stock`.
 */
export async function validarSerialUnico(
  serial: string,
  ignorarId?: string,
  existentesPrevia?: ProductoStock[]
): Promise<void> {
  const serialNorm = normalizarSerie(serial);
  if (!serialNorm) {
    throw new Error('El serial es obligatorio para los artículos controlados por serial.');
  }
  const lista = existentesPrevia ?? (await listarProductosStock());
  const claveSerial = claveComparacionTexto(serialNorm);
  const duplicado = lista.find(
    (item) =>
      item.id !== ignorarId &&
      Boolean(item.serial) &&
      claveComparacionTexto(normalizarSerie(item.serial)) === claveSerial
  );
  if (duplicado) {
    throw new Error(
      `Ya existe un artículo en el inventario con el serial "${serialNorm}" (${duplicado.nombreProducto}).`
    );
  }
}

/**
 * Crea o actualiza un artículo en `Inventario_Stock` con campos dinámicos según `controlPorSerial`.
 */
export async function guardarArticuloInventario(
  datos: DatosGuardarInventario,
  editarId?: string
): Promise<ProductoStock> {
  exigirPermiso('gestionarProductos');

  const marca = normalizarEspacios(datos.marca);
  const modelo = normalizarEspacios(datos.modelo);
  const esEquipoComputo = sonCategoriasIguales(datos.categoria, 'Equipo de Cómputo');
  const tipoProductoTexto =
    normalizarEspacios(datos.tipoProductoTexto) ||
    (esEquipoComputo
      ? 'Portátil'
      : sonCategoriasIguales(datos.categoria, 'Red')
        ? 'Equipo de red'
        : sonCategoriasIguales(datos.categoria, 'Otro')
          ? 'Accesorio'
          : 'Mouse');

  if (!marca || !modelo) {
    throw new Error('La marca y el modelo son obligatorios.');
  }

  const existentes = await listarProductosStock();
  const nombreProducto = construirNombreProducto(marca, modelo);
  const tituloFinal = normalizarEspacios(datos.titulo ?? '') || nombreProducto;

  if (datos.controlPorSerial) {
    const serialNorm = normalizarSerie(datos.serial);
    if (!serialNorm) {
      throw new Error('El serial es obligatorio para los artículos controlados por serial.');
    }
    await validarSerialUnico(serialNorm, editarId, existentes);

    const estadoFinal = aEstadoSharePoint(datos.estado || 'Disponible');
    const stockFijo = estadoFinal === 'Disponible' ? 1 : 0;
    const placa = normalizarEspacios(datos.placa).toUpperCase();
    const procesador =
      esEquipoComputo && datos.procesador ? normalizarEspacios(datos.procesador) : null;
    const ram =
      esEquipoComputo && datos.ram ? normalizarEspacios(datos.ram) : null;
    const almacenamiento =
      esEquipoComputo && datos.almacenamiento ? normalizarEspacios(datos.almacenamiento) : null;
    const propietario =
      esEquipoComputo && datos.propietario ? normalizarEspacios(datos.propietario) : null;

    if (esEquipoComputo && (!procesador || !ram || !almacenamiento)) {
      throw new Error(
        'Complete el procesador, la memoria RAM y el almacenamiento del equipo.'
      );
    }

    const payload: Omit<Inventario_StockWrite, 'ID'> = {
      Title: tituloFinal,
      Categoria: aCategoriaSharePoint(datos.categoria),
      TipoProducto: tipoProductoTexto,
      Marca: marca,
      Modelo: modelo,
      ControPorSerial: true,
      Serial: serialNorm,
      Placa: placa,
      Procesador: (procesador ?? null) as unknown as string,
      RAM: (ram ?? null) as unknown as string,
      Almacenamiento: (almacenamiento ?? null) as unknown as string,
      Propietario: (propietario ?? null) as unknown as string,
      Estado: estadoFinal,
      Stock: stockFijo,
      StockMinimo: 0,
      ...(editarId ? {} : { Activo: true, EntregaAsignada: '' }),
    };

    if (editarId) {
      if (estadoFinal === 'Disponible') {
        payload.EntregaAsignada = '';
      }
      let res = await Inventario_StockService.update(editarId, payload);
      if (!res.success && 'Propietario' in payload) {
        const sinPropietario: Omit<Inventario_StockWrite, 'ID'> = { ...payload };
        delete sinPropietario.Propietario;
        const retry = await Inventario_StockService.update(editarId, sinPropietario);
        if (retry.success && retry.data) {
          res = retry;
        }
      }
      if (!res.success || !res.data) {
        throw errorOperacion(res.error, 'No se pudo actualizar el artículo en Inventario_Stock.');
      }
      sincronizarMarcasConRegistros([marca]);
      sincronizarModelosEquipoConRegistros([modelo]);
      return mapearProductoStock(res.data);
    }

    let res = await Inventario_StockService.create(payload);
    if (!res.success && 'Propietario' in payload) {
      const sinPropietario: Omit<Inventario_StockWrite, 'ID'> = { ...payload };
      delete sinPropietario.Propietario;
      const retry = await Inventario_StockService.create(sinPropietario);
      if (retry.success && retry.data) {
        res = retry;
      }
    }
    if (!res.success || !res.data) {
      throw errorOperacion(res.error, 'No se pudo crear el artículo en Inventario_Stock.');
    }
    sincronizarMarcasConRegistros([marca]);
    sincronizarModelosEquipoConRegistros([modelo]);
    return mapearProductoStock(res.data);
  }

  // ControlPorSerial = No (por cantidad)
  if (!Number.isInteger(datos.stock) || datos.stock < 0) {
    throw new Error('El stock debe ser un número entero mayor o igual a 0.');
  }
  if (!Number.isInteger(datos.stockMinimo) || datos.stockMinimo < 0) {
    throw new Error('El stock mínimo debe ser un número entero mayor o igual a 0.');
  }

  const claveTipo = claveComparacionTexto(tipoProductoTexto);
  const claveMarca = claveComparacionTexto(marca);
  const claveModelo = claveComparacionTexto(modelo);
  const claveNombre = claveComparacionTexto(nombreProducto);

  const duplicadoCantidad = existentes.find(
    (item) =>
      item.id !== editarId &&
      !item.controlPorSerial &&
      claveComparacionTexto(item.tipoProductoTexto) === claveTipo &&
      ((claveComparacionTexto(item.marca) === claveMarca &&
        claveComparacionTexto(item.modelo) === claveModelo) ||
        claveComparacionTexto(item.nombreProducto) === claveNombre)
  );
  if (duplicadoCantidad) {
    throw new Error(
      `Ya existe el artículo por cantidad "${duplicadoCantidad.nombreProducto}" (${duplicadoCantidad.tipoProductoTexto}).`
    );
  }

  const payloadCantidad: Omit<Inventario_StockWrite, 'ID'> = {
    Title: tituloFinal,
    Categoria: aCategoriaSharePoint(datos.categoria),
    TipoProducto: tipoProductoTexto,
    Marca: marca,
    Modelo: modelo,
    ControPorSerial: false,
    Stock: datos.stock,
    StockMinimo: datos.stockMinimo,
    Serial: '',
    Placa: '',
    Procesador: (null as unknown as string),
    RAM: (null as unknown as string),
    Almacenamiento: (null as unknown as string),
    Propietario: (null as unknown as string),
    Estado: 'Disponible',
    EntregaAsignada: '',
    ...(editarId ? {} : { Activo: true }),
  };

  if (editarId) {
    let res = await Inventario_StockService.update(editarId, payloadCantidad);
    if (!res.success && 'Propietario' in payloadCantidad) {
      const sinPropietario: Omit<Inventario_StockWrite, 'ID'> = { ...payloadCantidad };
      delete sinPropietario.Propietario;
      const retry = await Inventario_StockService.update(editarId, sinPropietario);
      if (retry.success && retry.data) {
        res = retry;
      }
    }
    if (!res.success || !res.data) {
      throw errorOperacion(res.error, 'No se pudo actualizar el artículo en Inventario_Stock.');
    }
    sincronizarMarcasConRegistros([marca]);
    sincronizarModelosEquipoConRegistros([modelo]);
    return mapearProductoStock(res.data);
  }

  let res = await Inventario_StockService.create(payloadCantidad);
  if (!res.success && 'Propietario' in payloadCantidad) {
    const sinPropietario: Omit<Inventario_StockWrite, 'ID'> = { ...payloadCantidad };
    delete sinPropietario.Propietario;
    const retry = await Inventario_StockService.create(sinPropietario);
    if (retry.success && retry.data) {
      res = retry;
    }
  }
  if (!res.success || !res.data) {
    throw errorOperacion(res.error, 'No se pudo crear el artículo en Inventario_Stock.');
  }
  sincronizarMarcasConRegistros([marca]);
  sincronizarModelosEquipoConRegistros([modelo]);
  return mapearProductoStock(res.data);
}

/**
 * PASO 1: Migración segura solo para los registros vacíos en `Inventario_Stock`.
 * Asigna Categoria = "Periférico", ControPorSerial = false y Estado = "Disponible".
 */
export async function migrarRegistrosVacios(): Promise<{
  migrados: number;
  errores: string[];
}> {
  exigirPermisoOperacionInventario();
  const todos = await listarProductosStock();
  const pendientes = todos.filter((p) => p.sinMigrar);
  let migrados = 0;
  const errores: string[] = [];

  for (const prod of pendientes) {
    const res = await Inventario_StockService.update(prod.id, {
      Categoria: 'Periférico',
      ControPorSerial: false,
      Estado: 'Disponible',
    });
    if (res.success) {
      migrados += 1;
    } else {
      errores.push(prod.nombreProducto);
    }
  }

  return { migrados, errores };
}

/**
 * PASO 4a: Antes de guardar, vuelve a leer cada artículo de `Inventario_Stock`
 * y valida su disponibilidad (`Estado = Disponible` o `Stock >= cantidad`).
 */
export async function validarDisponibilidad(
  items: ItemInventarioEntrega[]
): Promise<ResultadoValidacionDisponibilidad> {
  if (!items.length) {
    return { disponible: true, noDisponibles: [], mensajeError: '' };
  }

  // Agrupar cantidades por idInventario en caso de que el mismo artículo por cantidad aparezca más de una vez
  const requeridosPorId = new Map<
    string,
    { cantidadTotal: number; referencia: ItemInventarioEntrega }
  >();

  for (const item of items) {
    const id = String(item.idInventario || '').trim();
    if (!id) continue;
    const prev = requeridosPorId.get(id);
    if (prev) {
      prev.cantidadTotal += item.cantidad;
    } else {
      requeridosPorId.set(id, { cantidadTotal: item.cantidad, referencia: item });
    }
  }

  const noDisponibles: string[] = [];

  for (const [id, info] of requeridosPorId.entries()) {
    try {
      const actual = await obtenerArticuloPorId(id);
      const etiqueta = actual.serial
        ? `${actual.nombreProducto} (S/N: ${actual.serial})`
        : actual.nombreProducto;

      if (!actual.activo) {
        noDisponibles.push(`${etiqueta} [Inactivo]`);
        continue;
      }

      if (actual.controlPorSerial) {
        if (actual.estado !== 'Disponible' || info.cantidadTotal > 1) {
          noDisponibles.push(`${etiqueta} [Estado: ${actual.estado}]`);
        }
      } else {
        if (actual.stock < info.cantidadTotal) {
          noDisponibles.push(
            `${etiqueta} [Disponible: ${actual.stock}, solicitado: ${info.cantidadTotal}]`
          );
        }
      }
    } catch {
      noDisponibles.push(info.referencia.nombre || `ID #${id}`);
    }
  }

  if (noDisponibles.length > 0) {
    return {
      disponible: false,
      noDisponibles,
      mensajeError: `Los siguientes artículos ya no están disponibles en el inventario: ${noDisponibles.join(', ')}.`,
    };
  }

  return { disponible: true, noDisponibles: [], mensajeError: '' };
}

/**
 * PASO 4c: Descuenta del inventario tras crear la entrega en `RelacionEntregas`.
 * - Serializado: Estado = "Entregado", Stock = 0, EntregaAsignada = ID de la entrega.
 * - Por cantidad: Stock = Stock - cantidad.
 */
export async function descontar(
  items: ItemInventarioEntrega[],
  entregaId: string | number
): Promise<ResultadoDescuentoInventario> {
  exigirPermisoOperacionInventario();
  const exitosos: string[] = [];
  const fallidos: string[] = [];
  const entregaIdStr = String(entregaId).trim();

  for (const item of items) {
    const id = String(item.idInventario || '').trim();
    const etiqueta = item.serial
      ? `${item.nombre} (${item.serial})`
      : `${item.nombre}${item.cantidad > 1 ? ` x${item.cantidad}` : ''}`;

    if (!id) {
      fallidos.push(etiqueta);
      continue;
    }

    try {
      const actual = await obtenerArticuloPorId(id);
      if (actual.controlPorSerial) {
        const res = await Inventario_StockService.update(actual.id, {
          Estado: 'Entregado',
          Stock: 0,
          EntregaAsignada: entregaIdStr,
        });
        if (!res.success) {
          fallidos.push(etiqueta);
        } else {
          exitosos.push(etiqueta);
        }
      } else {
        const nuevoStock = Math.max(0, actual.stock - item.cantidad);
        const res = await Inventario_StockService.update(actual.id, {
          Stock: nuevoStock,
        });
        if (!res.success) {
          fallidos.push(etiqueta);
        } else {
          exitosos.push(etiqueta);
        }
      }
    } catch {
      fallidos.push(etiqueta);
    }
  }

  return { exitosos, fallidos };
}

/**
 * PASO 5.5: Protección contra doble reintegro.
 * Relee el artículo en `Inventario_Stock` y verifica que pueda reintegrarse.
 */
export async function validarReintegro(
  item: ItemInventarioEntrega,
  entregaId: string | number
): Promise<{
  valido: boolean;
  razon?: string;
  producto?: ProductoStock;
}> {
  if (item.devuelto) {
    return {
      valido: false,
      razon: 'El artículo ya fue marcado como devuelto previamente.',
    };
  }

  const id = String(item.idInventario || '').trim();
  if (!id) {
    return {
      valido: false,
      razon: 'El artículo no tiene un ID de inventario asociado.',
    };
  }

  try {
    const actual = await obtenerArticuloPorId(id);
    const entregaIdStr = String(entregaId).trim();

    if (actual.controlPorSerial) {
      if (actual.estado === 'Disponible') {
        return {
          valido: false,
          razon: 'Ya figura como "Disponible" en el inventario.',
          producto: actual,
        };
      }
      if (
        actual.entregaAsignada &&
        entregaIdStr &&
        actual.entregaAsignada !== entregaIdStr
      ) {
        return {
          valido: false,
          razon: `Tiene asignada otra entrega (#${actual.entregaAsignada}).`,
          producto: actual,
        };
      }
    }

    return { valido: true, producto: actual };
  } catch (err) {
    return {
      valido: false,
      razon:
        err instanceof Error
          ? err.message
          : 'No se pudo releer el registro en Inventario_Stock.',
    };
  }
}

/**
 * PASO 5.3: Reintegra artículos al inventario según la condición indicada:
 * - Serializado en buen estado: Estado = "Disponible", Stock = 1, EntregaAsignada vacío.
 * - Serializado en reparación: Estado = "En reparación", Stock = 0, EntregaAsignada vacío.
 * - Serializado dañado o de baja: Estado = "Baja", Stock = 0, EntregaAsignada vacío.
 * - Por cantidad en buen estado: Stock = Stock + cantidad devuelta.
 * - Por cantidad en reparación o dañado: NO suma al stock; solo queda en ObservacionesDevolucion.
 */
export async function reintegrar(
  solicitudes: SolicitudReintegroItem[],
  entregaId: string | number
): Promise<ResultadoReintegroInventario> {
  exigirPermisoOperacionInventario();
  const reintegrados: ItemReintegradoDetalle[] = [];
  const fallidos: { nombre: string; razon: string }[] = [];
  const fechaIso = new Date().toISOString();

  for (const sol of solicitudes) {
    const { item, cantidadADevolver, condicion } = sol;
    const etiqueta = item.serial
      ? `${item.nombre} (${item.serial})`
      : `${item.nombre} x${cantidadADevolver}`;

    if (!Number.isInteger(cantidadADevolver) || cantidadADevolver <= 0) {
      fallidos.push({
        nombre: etiqueta,
        razon: 'Cantidad a devolver inválida.',
      });
      continue;
    }

    const validacion = await validarReintegro(item, entregaId);
    if (!validacion.valido || !validacion.producto) {
      fallidos.push({
        nombre: etiqueta,
        razon: validacion.razon || 'Validación de reintegro rechazada.',
      });
      continue;
    }

    const actual = validacion.producto;

    try {
      if (actual.controlPorSerial) {
        const nuevoEstado =
          condicion === 'Buen estado'
            ? 'Disponible'
            : condicion === 'En reparación'
              ? 'En Reparación'
              : 'Baja';
        const nuevoStock = condicion === 'Buen estado' ? 1 : 0;

        const res = await Inventario_StockService.update(actual.id, {
          Estado: aEstadoSharePoint(nuevoEstado),
          Stock: nuevoStock,
          EntregaAsignada: '',
        });
        if (!res.success) {
          fallidos.push({
            nombre: etiqueta,
            razon: 'Error al actualizar el equipo serializado en SharePoint.',
          });
          continue;
        }
      } else {
        // Por cantidad: solo suma al stock si está en "Buen estado"
        if (condicion === 'Buen estado') {
          const nuevoStock = actual.stock + cantidadADevolver;
          const res = await Inventario_StockService.update(actual.id, {
            Stock: nuevoStock,
          });
          if (!res.success) {
            fallidos.push({
              nombre: etiqueta,
              razon: 'Error al sumar las unidades devueltas al stock.',
            });
            continue;
          }
        }
      }

      reintegrados.push({
        idInventario: actual.id,
        nombre: item.nombre || actual.nombreProducto,
        serial: item.serial || actual.serial,
        cantidadDevuelta: cantidadADevolver,
        condicion,
        fechaDevolucion: fechaIso,
      });
    } catch (err) {
      fallidos.push({
        nombre: etiqueta,
        razon:
          err instanceof Error
            ? err.message
            : 'No se pudo actualizar el inventario.',
      });
    }
  }

  return { reintegrados, fallidos };
}

/**
 * PASO 5.9: Obtiene el historial de entregas y devoluciones de un equipo serializado.
 */
export function obtenerHistorialEquipoSerializado(
  equipo: ProductoStock,
  entregas: EntregaEquipo[]
): RegistroHistorialEquipo[] {
  const idStr = String(equipo.id).trim();
  const serialClave = claveComparacionTexto(normalizarSerie(equipo.serial || ''));
  const placaClave = claveComparacionTexto(normalizarEspacios(equipo.placa || ''));

  const historial: RegistroHistorialEquipo[] = [];

  for (const ent of entregas) {
    const itemMatch = ent.itemsInventario?.find(
      (it) =>
        (idStr && String(it.idInventario).trim() === idStr) ||
        (serialClave &&
          Boolean(it.serial) &&
          claveComparacionTexto(normalizarSerie(it.serial)) === serialClave)
    );

    const coincideSerialPrincipal =
      serialClave &&
      Boolean(ent.serialEquipo) &&
      claveComparacionTexto(normalizarSerie(ent.serialEquipo)) === serialClave;

    const coincidePlacaPrincipal =
      placaClave &&
      Boolean(ent.placaActivo) &&
      claveComparacionTexto(normalizarEspacios(ent.placaActivo)) === placaClave;

    const coincidePeriferico =
      serialClave &&
      ent.perifericos?.some(
        (p) =>
          Boolean(p.serial) &&
          claveComparacionTexto(normalizarSerie(p.serial)) === serialClave
      );

    const coincideEntregaAsignada =
      Boolean(equipo.entregaAsignada) &&
      String(ent.id).trim() === String(equipo.entregaAsignada).trim();

    if (
      itemMatch ||
      coincideSerialPrincipal ||
      coincidePlacaPrincipal ||
      coincidePeriferico ||
      coincideEntregaAsignada
    ) {
      const estadoEntrega: EstadoEntrega = ent.estadoEntrega || 'Activa';
      const devuelto =
        Boolean(itemMatch?.devuelto) ||
        estadoEntrega === 'Devuelta' ||
        estadoEntrega === 'Anulada';

      historial.push({
        entregaId: ent.id,
        responsable: ent.responsable || 'Sin responsable',
        cargo: ent.cargo || '',
        centroOperativo: ent.centroOperativo || '',
        fechaEntrega: ent.fechaEntrega || '',
        estadoEntrega,
        devuelto,
        fechaDevolucion: itemMatch?.fechaDevolucion || ent.fechaDevolucion || '',
        condicion:
          itemMatch?.condicion ||
          (devuelto ? 'Registrado en entrega' : 'En uso'),
        devueltoPor: ent.devueltoPor || '',
        observacionesDevolucion: ent.observacionesDevolucion || '',
      });
    }
  }

  return historial.sort((a, b) => Number(b.entregaId || 0) - Number(a.entregaId || 0));
}
