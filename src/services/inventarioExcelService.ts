import * as XLSX from 'xlsx';
import { exigirPermiso } from '../auth/permisos';
import { leerSesion } from '../auth/sesion';
import { sincronizarModelosEquipoConRegistros } from '../data/catalogosFormulario';
import { correoValido } from '../data/firma';
import {
  claveComparacionTexto,
  normalizarEspacios,
  sincronizarMarcasConRegistros,
} from '../data/marcas';
import { getAllDeliveriesPaginado } from '../data/sharepoint';
import {
  aEstadoSharePoint,
  construirNombreProducto,
  listarProductosStockPaginado,
  mapearProductoStock,
  sonCategoriasIguales,
  sonEstadosIguales,
  type ProductoStock,
} from '../data/stock';
import type {
  CategoriaInventario,
  EntregaEquipo,
  EstadoInventario,
} from '../data/types';
import type {
  Inventario_StockRead,
  Inventario_StockWrite,
} from '../generated/models/Inventario_StockModel';
import { Inventario_StockService } from '../generated/services/Inventario_StockService';

/* ========================================================================== */
/* PASO 2 - DEFINICIÓN ÚNICA DE COLUMNAS COMPARTIDAS (COLUMNAS_EQUIPOS)       */
/* ========================================================================== */

export type CampoEquipoExcel =
  | 'serial'
  | 'placa'
  | 'tipoProducto'
  | 'marca'
  | 'modelo'
  | 'procesador'
  | 'ram'
  | 'almacenamiento'
  | 'propietario'
  | 'estado'
  | 'responsable'
  | 'correo'
  | 'telefono'
  | 'ciudad'
  | 'centroOperativo'
  | 'acta'
  | 'vigenciaInicio'
  | 'vigenciaFin'
  | 'observaciones';

export interface DefinicionColumnaEquipo {
  key: CampoEquipoExcel;
  header: string;
  headerPlantilla: string;
  obligatorio: boolean;
  ancho: number;
  esTexto?: boolean;
  esFecha?: boolean;
  valoresPermitidos: string;
  descripcion: string;
  aliases: readonly string[];
}

export const COLUMNAS_EQUIPOS: readonly DefinicionColumnaEquipo[] = [
  {
    key: 'serial',
    header: 'Serial',
    headerPlantilla: 'Serial*',
    obligatorio: true,
    ancho: 18,
    esTexto: true,
    valoresPermitidos: 'Texto único (ej. 5CG3421XYZ)',
    descripcion: 'Número de serie único del equipo. Obligatorio. Formato texto.',
    aliases: ['serial', 'serie', 'sn', 'numeroserie', 'serialequipo'],
  },
  {
    key: 'placa',
    header: 'Placa',
    headerPlantilla: 'Placa',
    obligatorio: false,
    ancho: 14,
    esTexto: true,
    valoresPermitidos: 'Cualquier formato (AF0259, 0502, 311, P0063, TIC00930...)',
    descripcion: 'Placa o código de activo fijo. Conserva ceros a la izquierda.',
    aliases: ['placa', 'placaactivo', 'activo', 'codigointerno'],
  },
  {
    key: 'tipoProducto',
    header: 'TipoProducto',
    headerPlantilla: 'TipoProducto*',
    obligatorio: true,
    ancho: 16,
    valoresPermitidos: 'Portátil | Desktop',
    descripcion: 'Subtipo del equipo de cómputo. Obligatorio (Portátil o Desktop).',
    aliases: ['tipoproducto', 'tipo', 'tipoequipo', 'subtipo'],
  },
  {
    key: 'marca',
    header: 'Marca',
    headerPlantilla: 'Marca*',
    obligatorio: true,
    ancho: 16,
    valoresPermitidos: 'Texto (ej. HP, Lenovo, Dell, Asus)',
    descripcion: 'Marca del fabricante del equipo. Obligatoria.',
    aliases: ['marca', 'fabricante'],
  },
  {
    key: 'modelo',
    header: 'Modelo',
    headerPlantilla: 'Modelo',
    obligatorio: false,
    ancho: 24,
    valoresPermitidos: 'Texto (ej. ProBook 440 G9, ThinkPad E14)',
    descripcion: 'Modelo específico del equipo.',
    aliases: ['modelo', 'modeloespecifico', 'referencia'],
  },
  {
    key: 'procesador',
    header: 'Procesador',
    headerPlantilla: 'Procesador',
    obligatorio: false,
    ancho: 26,
    valoresPermitidos: 'Texto (ej. Intel Core I5 - 1235U)',
    descripcion: 'Procesador del equipo. Si está vacío y tiene entrega, se toma de la entrega.',
    aliases: ['procesador', 'cpu'],
  },
  {
    key: 'ram',
    header: 'RAM',
    headerPlantilla: 'RAM',
    obligatorio: false,
    ancho: 12,
    valoresPermitidos: 'Capacidad normalizada (ej. 8 GB, 16 GB, 32 GB)',
    descripcion: 'Memoria RAM. Se normaliza automáticamente al formato "16 GB".',
    aliases: ['ram', 'memoriaram', 'memoria'],
  },
  {
    key: 'almacenamiento',
    header: 'Almacenamiento',
    headerPlantilla: 'Almacenamiento',
    obligatorio: false,
    ancho: 16,
    valoresPermitidos: 'Capacidad normalizada (ej. 256 GB, 512 GB, 1 TB)',
    descripcion: 'Capacidad de disco. Se normaliza automáticamente al formato "512 GB".',
    aliases: ['almacenamiento', 'disco', 'discoduro', 'ssd'],
  },
  {
    key: 'propietario',
    header: 'Propietario',
    headerPlantilla: 'Propietario',
    obligatorio: false,
    ancho: 15,
    valoresPermitidos: 'Contoso TIC | Arrendado',
    descripcion: 'Entidad propietaria o modalidad (Contoso TIC o Arrendado).',
    aliases: ['propietario', 'propiedad', 'tipoadquisicion'],
  },
  {
    key: 'estado',
    header: 'Estado',
    headerPlantilla: 'Estado',
    obligatorio: false,
    ancho: 16,
    valoresPermitidos: 'Disponible | Entregado | En reparación | Baja',
    descripcion: 'Estado actual en inventario. Si tiene entrega activa, pasa a Entregado.',
    aliases: ['estado', 'estadoequipo', 'estadoinventario'],
  },
  {
    key: 'responsable',
    header: 'Responsable',
    headerPlantilla: 'Responsable',
    obligatorio: false,
    ancho: 26,
    valoresPermitidos: 'Nombre completo del colaborador',
    descripcion: 'Colaborador asignado actualmente.',
    aliases: ['responsable', 'responsableactual', 'colaborador', 'usuario', 'asignadoa'],
  },
  {
    key: 'correo',
    header: 'Correo',
    headerPlantilla: 'Correo',
    obligatorio: false,
    ancho: 28,
    valoresPermitidos: 'correo@dominio.com',
    descripcion: 'Correo electrónico del responsable.',
    aliases: ['correo', 'correoresponsable', 'email', 'correocolaborador'],
  },
  {
    key: 'telefono',
    header: 'Teléfono',
    headerPlantilla: 'Teléfono',
    obligatorio: false,
    ancho: 16,
    valoresPermitidos: 'Número de contacto / celular',
    descripcion: 'Teléfono o celular del responsable.',
    aliases: ['telefono', 'telefonoresponsable', 'celular', 'contacto'],
  },
  {
    key: 'ciudad',
    header: 'Ciudad',
    headerPlantilla: 'Ciudad',
    obligatorio: false,
    ancho: 16,
    valoresPermitidos: 'Texto (ej. Sede Norte, Sede Sur)',
    descripcion: 'Ciudad o sede física donde se encuentra el equipo.',
    aliases: ['ciudad', 'ubicacion', 'municipio', 'sede'],
  },
  {
    key: 'centroOperativo',
    header: 'Centro operativo',
    headerPlantilla: 'Centro operativo',
    obligatorio: false,
    ancho: 24,
    valoresPermitidos: 'Texto (ej. 001 Oficina Principal)',
    descripcion: 'Centro operativo asociado al equipo o colaborador.',
    aliases: ['centrooperativo', 'centro', 'co', 'centrodecostos'],
  },
  {
    key: 'acta',
    header: 'Acta',
    headerPlantilla: 'Acta',
    obligatorio: false,
    ancho: 15,
    valoresPermitidos: 'Código o número de acta',
    descripcion: 'Identificador o número de acta de asignación.',
    aliases: ['acta', 'actaasignacion', 'numeroacta'],
  },
  {
    key: 'vigenciaInicio',
    header: 'Vigencia inicio',
    headerPlantilla: 'Vigencia inicio',
    obligatorio: false,
    ancho: 16,
    esFecha: true,
    valoresPermitidos: 'AAAA-MM-DD',
    descripcion: 'Fecha de inicio de vigencia o contrato (AAAA-MM-DD).',
    aliases: ['vigenciainicio', 'iniciovigencia', 'fechainicio'],
  },
  {
    key: 'vigenciaFin',
    header: 'Vigencia fin',
    headerPlantilla: 'Vigencia fin',
    obligatorio: false,
    ancho: 16,
    esFecha: true,
    valoresPermitidos: 'AAAA-MM-DD',
    descripcion: 'Fecha de finalización de vigencia o contrato (AAAA-MM-DD).',
    aliases: ['vigenciafin', 'finvigencia', 'fechafin'],
  },
  {
    key: 'observaciones',
    header: 'Observaciones',
    headerPlantilla: 'Observaciones',
    obligatorio: false,
    ancho: 32,
    valoresPermitidos: 'Texto libre',
    descripcion: 'Notas u observaciones adicionales del equipo.',
    aliases: ['observaciones', 'observacion', 'notas', 'comentarios'],
  },
] as const;

export const COLUMNAS_SOLO_LECTURA_EXPORTACION = [
  'Fecha última entrega',
  'ID entrega',
  'Activo',
] as const;

const ALIASES_SOLO_LECTURA = new Set([
  'fechaultimaentrega',
  'identrega',
  'entregaasignada',
  'activo',
]);

/** Columnas adicionales solicitadas para Inventario_Stock en SharePoint. */
export const COLUMNAS_EXTENDIDAS_SHAREPOINT = [
  'Propietario',
  'ResponsableActual',
  'CorreoResponsable',
  'TelefonoResponsable',
  'Ciudad',
  'CentroOperativo',
  'ActaAsignacion',
  'VigenciaInicio',
  'VigenciaFin',
  'FechaUltimaEntrega',
  'Observaciones',
] as const;

/**
 * Consulta las columnas presentes en la lista Inventario_Stock de SharePoint.
 * Devuelve la lista exacta de columnas extendidas que NO existen en SharePoint.
 */
export async function consultarColumnasFaltantesInventario(): Promise<string[]> {
  try {
    const res = await Inventario_StockService.getAll({ top: 1 });
    const keysPresentes = new Set<string>();
    if (res.success && res.data && res.data.length > 0) {
      for (const k of Object.keys(res.data[0])) {
        keysPresentes.add(k.toLowerCase());
      }
    }
    const faltantes = COLUMNAS_EXTENDIDAS_SHAREPOINT.filter(
      (col) => !keysPresentes.has(col.toLowerCase())
    );
    return [...faltantes];
  } catch {
    return [...COLUMNAS_EXTENDIDAS_SHAREPOINT];
  }
}

/**
 * Mapea los valores de una fila del Excel con las columnas que faltan en SharePoint
 * para no descartar datos en silencio y reportar qué campos no pudieron guardarse.
 */
export function obtenerCamposNoGuardadosPorColumnaFaltante(
  valores: ValoresEquipoExcel,
  columnasFaltantes: string[]
): string[] {
  const faltantesLower = new Set(columnasFaltantes.map((c) => c.toLowerCase()));
  const noGuardados: string[] = [];

  if (faltantesLower.has('propietario') && valores.propietario) {
    noGuardados.push(`Propietario ("${valores.propietario}")`);
  }
  if (faltantesLower.has('responsableactual') && valores.responsable) {
    noGuardados.push(`Responsable ("${valores.responsable}")`);
  }
  if (faltantesLower.has('correoresponsable') && valores.correo) {
    noGuardados.push(`Correo ("${valores.correo}")`);
  }
  if (faltantesLower.has('telefonoresponsable') && valores.telefono) {
    noGuardados.push(`Teléfono ("${valores.telefono}")`);
  }
  if (faltantesLower.has('ciudad') && valores.ciudad) {
    noGuardados.push(`Ciudad ("${valores.ciudad}")`);
  }
  if (faltantesLower.has('centrooperativo') && valores.centroOperativo) {
    noGuardados.push(`Centro operativo ("${valores.centroOperativo}")`);
  }
  if (faltantesLower.has('actaasignacion') && valores.acta) {
    noGuardados.push(`Acta ("${valores.acta}")`);
  }
  if (faltantesLower.has('vigenciainicio') && valores.vigenciaInicio) {
    noGuardados.push(`Vigencia inicio ("${valores.vigenciaInicio}")`);
  }
  if (faltantesLower.has('vigenciafin') && valores.vigenciaFin) {
    noGuardados.push(`Vigencia fin ("${valores.vigenciaFin}")`);
  }
  if (faltantesLower.has('observaciones') && valores.observaciones) {
    noGuardados.push(`Observaciones ("${valores.observaciones}")`);
  }

  return noGuardados;
}

/* ========================================================================== */
/* FUNCIONES PURAS DE NORMALIZACIÓN Y VALIDACIÓN (PASO 4)                     */
/* ========================================================================== */

const VALORES_VACIOS = new Set([
  '',
  'n/a',
  'na',
  'sin_dato',
  'sindato',
  'sin dato',
  '-',
  '—',
  'null',
  'undefined',
  'ninguno',
  'ninguna',
]);

/**
 * PASO 4.4: Convierte "N/A", "NA", "SIN_DATO", "-" y vacío en `null`.
 * Conserva el texto limpio si tiene contenido real.
 */
export function limpiarValorCelda(valor: unknown): string | null {
  if (valor === null || valor === undefined) return null;
  if (valor instanceof Date) {
    if (Number.isNaN(valor.getTime())) return null;
    return valor.toISOString().slice(0, 10);
  }
  const texto = String(valor).replace(/\r?\n/g, ' ').trim();
  if (!texto) return null;
  if (VALORES_VACIOS.has(texto.toLowerCase())) return null;
  return normalizarEspacios(texto);
}

/**
 * PASO 4.3: Normaliza Serial o Placa para comparación (trim, MAYÚSCULAS y sin espacios).
 */
export function normalizarCodigoComparacion(valor: unknown): string {
  const limpio = limpiarValorCelda(valor);
  if (!limpio) return '';
  return limpio.toUpperCase().replace(/\s+/g, '');
}

/**
 * Normaliza un encabezado de Excel quitando asteriscos, paréntesis, tildes, espacios y mayúsculas.
 */
export function normalizarEncabezadoExcel(encabezado: string): string {
  return encabezado
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\(.*?\)/g, '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toLowerCase();
}

/**
 * PASO 4.4: Normaliza RAM y Almacenamiento al formato estándar "16 GB" / "512 GB" / "1 TB".
 */
export function normalizarCapacidadMemoria(valor: unknown): string | null {
  const limpio = limpiarValorCelda(valor);
  if (!limpio) return null;

  const match = limpio.match(/(\d+(?:[.,]\d+)?)\s*(tb|t|gb|g|gigas?)?\b/i);
  if (match) {
    const numeroRaw = match[1].replace(',', '.');
    const numero = Number(numeroRaw);
    const numTexto = Number.isFinite(numero) ? String(numero) : numeroRaw;
    const unidadRaw = (match[2] ?? '').toLowerCase();
    const unidad = unidadRaw.startsWith('t') ? 'TB' : 'GB';
    return `${numTexto} ${unidad}`;
  }

  return limpio;
}

/**
 * Normaliza TipoProducto para Equipos de cómputo ("Portátil" o "Desktop").
 * Devuelve `null` si el valor no corresponde a ninguno de los dos permitidos.
 */
export function normalizarTipoEquipoComputo(
  valor: unknown
): 'Portátil' | 'Desktop' | null {
  const limpio = limpiarValorCelda(valor);
  if (!limpio) return null;
  const clave = claveComparacionTexto(limpio);
  if (
    clave === 'portatil' ||
    clave.includes('portatil') ||
    clave === 'laptop' ||
    clave === 'notebook'
  ) {
    return 'Portátil';
  }
  if (
    clave === 'desktop' ||
    clave.includes('desktop') ||
    clave === 'escritorio' ||
    clave === 'pc' ||
    clave === 'torre' ||
    clave === 'cpu' ||
    clave.includes('todo en uno') ||
    clave.includes('all in one') ||
    clave === 'aio' ||
    clave === 'servidor'
  ) {
    return 'Desktop';
  }
  return null;
}

/**
 * Normaliza Propietario a "Contoso TIC" o "Arrendado" cuando coincide, o conserva el valor limpio.
 */
export function normalizarPropietarioEquipo(valor: unknown): string | null {
  const limpio = limpiarValorCelda(valor);
  if (!limpio) return null;
  const clave = claveComparacionTexto(limpio);
  if (
    clave === 'contoso' ||
    clave.includes('contoso') ||
    clave.includes('propio')
  ) {
    return 'Contoso TIC';
  }
  if (
    clave === 'arrendado' ||
    clave.includes('arrendado') ||
    clave.includes('renta') ||
    clave.includes('renting') ||
    clave.includes('leasing')
  ) {
    return 'Arrendado';
  }
  return limpio;
}

/**
 * Normaliza Estado ("Disponible", "Entregado", "En reparación", "Baja").
 * Devuelve `null` si está vacío, o `'INVALIDO'` si no coincide con un estado válido.
 */
export function normalizarEstadoEquipo(
  valor: unknown
): EstadoInventario | 'INVALIDO' | null {
  const limpio = limpiarValorCelda(valor);
  if (!limpio) return null;
  const clave = claveComparacionTexto(limpio);
  if (clave === 'disponible' || clave === 'stock' || clave === 'bodega') {
    return 'Disponible';
  }
  if (
    clave === 'entregado' ||
    clave === 'asignado' ||
    clave === 'en uso' ||
    clave === 'activo'
  ) {
    return 'Entregado';
  }
  if (
    clave === 'en reparacion' ||
    clave === 'reparacion' ||
    clave === 'mantenimiento' ||
    clave === 'garantia'
  ) {
    return 'En Reparación';
  }
  if (clave === 'baja' || clave === 'dado de baja' || clave === 'danado') {
    return 'Baja';
  }
  return 'INVALIDO';
}

/**
 * Normaliza una fecha al formato ISO `AAAA-MM-DD`.
 * Devuelve `null` si está vacía o `'INVALIDA'` si el formato no es una fecha válida.
 */
export function normalizarFechaISO(valor: unknown): string | 'INVALIDA' | null {
  if (valor === null || valor === undefined) return null;

  if (valor instanceof Date) {
    if (Number.isNaN(valor.getTime())) return 'INVALIDA';
    const yyyy = valor.getUTCFullYear();
    const mm = String(valor.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(valor.getUTCDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }

  if (typeof valor === 'number' && Number.isFinite(valor)) {
    // Número serial de fecha de Excel (días desde 1899-12-30)
    if (valor > 20000 && valor < 80000) {
      const utcDays = Math.floor(valor - 25569);
      const d = new Date(utcDays * 86400 * 1000);
      if (!Number.isNaN(d.getTime())) {
        return d.toISOString().slice(0, 10);
      }
    }
    return 'INVALIDA';
  }

  const limpio = limpiarValorCelda(valor);
  if (!limpio) return null;

  // AAAA-MM-DD o AAAA-MM-DDTHH:mm...
  const matchIso = limpio.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/);
  if (matchIso) {
    const anio = Number(matchIso[1]);
    const mes = Number(matchIso[2]);
    const dia = Number(matchIso[3]);
    const fecha = new Date(Date.UTC(anio, mes - 1, dia));
    if (
      fecha.getUTCFullYear() === anio &&
      fecha.getUTCMonth() + 1 === mes &&
      fecha.getUTCDate() === dia
    ) {
      return `${matchIso[1]}-${matchIso[2]}-${matchIso[3]}`;
    }
    return 'INVALIDA';
  }

  // DD/MM/AAAA o DD-MM-AAAA
  const matchLatam = limpio.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (matchLatam) {
    const dia = Number(matchLatam[1]);
    const mes = Number(matchLatam[2]);
    const anio = Number(matchLatam[3]);
    const fecha = new Date(Date.UTC(anio, mes - 1, dia));
    if (
      fecha.getUTCFullYear() === anio &&
      fecha.getUTCMonth() + 1 === mes &&
      fecha.getUTCDate() === dia
    ) {
      return `${String(anio)}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
    }
    return 'INVALIDA';
  }

  // MM/DD/AA o M/D/YY devuelto por raw:false de SheetJS
  const matchShort = limpio.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2})$/);
  if (matchShort) {
    const p1 = Number(matchShort[1]);
    const p2 = Number(matchShort[2]);
    const anio = 2000 + Number(matchShort[3]);
    const mes = p1 <= 12 ? p1 : p2;
    const dia = p1 <= 12 ? p2 : p1;
    const fecha = new Date(Date.UTC(anio, mes - 1, dia));
    if (
      fecha.getUTCFullYear() === anio &&
      fecha.getUTCMonth() + 1 === mes &&
      fecha.getUTCDate() === dia
    ) {
      return `${String(anio)}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
    }
  }

  return 'INVALIDA';
}

/* ========================================================================== */
/* TIPOS DE IMPORTACIÓN, COMPARACIÓN Y APLICACIÓN                             */
/* ========================================================================== */

export type ValoresEquipoExcel = Record<CampoEquipoExcel, string | null>;

export interface FilaCrudaExcel {
  numeroFila: number;
  valoresCrudos: Partial<Record<CampoEquipoExcel, unknown>>;
}

export interface FilaValidadaExcel {
  numeroFila: number;
  valores: ValoresEquipoExcel;
  errores: string[];
  esValida: boolean;
}

export interface CambioCampoExcel {
  campo: CampoEquipoExcel;
  etiqueta: string;
  valorActual: string;
  valorNuevo: string;
}

export type EstadoFilaComparacion =
  | 'nuevo'
  | 'actualizar'
  | 'sin_cambios'
  | 'error';

export type EstadoCruceEntrega =
  | 'con_entrega'
  | 'responsable_distinto'
  | 'sin_entrega';

export interface OpcionResueltaEquipo {
  valoresFinales: ValoresEquipoExcel;
  fechaUltimaEntrega: string | null;
  entregaAsignada: string | null;
  estadoFila: EstadoFilaComparacion;
  cambios: CambioCampoExcel[];
}

export interface FilaComparadaExcel {
  idFila: string;
  numeroFila: number;
  serialMostrar: string;
  placaMostrar: string;
  errores: string[];
  existeEnInventario: boolean;
  idInventarioExistente?: string;
  modifiedExistente?: string;
  estadoCruceEntrega: EstadoCruceEntrega;
  responsableDistinto: boolean;
  responsableEntrega?: string;
  responsableExcel?: string;
  usarResponsableExcel: boolean;
  seleccionado: boolean;
  /** Resultado cuando gana RelacionEntregas (por defecto) */
  resueltoPorEntrega: OpcionResueltaEquipo;
  /** Resultado cuando el usuario activa "Usar el del Excel" */
  resueltoPorExcel: OpcionResueltaEquipo;
}

export interface EquipoSoloEnEntrega {
  idFila: string;
  entregaId: string;
  serial: string;
  placa: string;
  tipoProducto: 'Portátil' | 'Desktop';
  marca: string;
  modelo: string;
  procesador: string | null;
  ram: string | null;
  almacenamiento: string | null;
  propietario: string | null;
  responsable: string;
  correo: string | null;
  telefono: string | null;
  ciudad: string | null;
  centroOperativo: string | null;
  fechaEntrega: string | null;
  observaciones: string | null;
  seleccionado: boolean;
}

export interface ResultadoComparacionExcel {
  filas: FilaComparadaExcel[];
  soloEnEntregas: EquipoSoloEnEntrega[];
}

export interface ItemAplicarExcel {
  idFila: string;
  numeroFila?: number;
  origen: 'excel' | 'solo_entrega';
  accion: 'crear' | 'actualizar';
  idInventarioExistente?: string;
  modifiedExistente?: string;
  valores: ValoresEquipoExcel;
  fechaUltimaEntrega: string | null;
  entregaAsignada: string | null;
  cambios: CambioCampoExcel[];
}

export interface FilaReporteImportacion {
  origen: string;
  serial: string;
  placa: string;
  marca: string;
  modelo: string;
  accion: 'Creado' | 'Actualizado' | 'Fallido' | 'Omitido';
  cambiosTexto: string;
  errorTexto: string;
  camposNoGuardados?: string[];
}

export interface ResultadoAplicacionExcel {
  creados: number;
  actualizados: number;
  fallidos: number;
  filasReporte: FilaReporteImportacion[];
  columnasFaltantesSharePoint: string[];
}

/* ========================================================================== */
/* UTILIDADES DE FORMATO DE HOJAS EXCEL                                       */
/* ========================================================================== */

function configurarHojaExcel(
  ws: XLSX.WorkSheet,
  anchos: number[],
  totalFilas: number,
  totalColumnas: number,
  indicesColumnasTexto: number[] = []
): void {
  ws['!cols'] = anchos.map((wch) => ({ wch }));

  // Inmovilizar fila superior (header)
  ws['!freeze'] = {
    xSplit: 0,
    ySplit: 1,
    topLeftCell: 'A2',
    activePane: 'bottomLeft',
    state: 'frozen',
  };
  ws['!views'] = [{ state: 'frozen', xSplit: 0, ySplit: 1 }];

  if (totalFilas >= 1 && totalColumnas >= 1) {
    const ultimaCelda = XLSX.utils.encode_cell({
      r: Math.max(0, totalFilas - 1),
      c: Math.max(0, totalColumnas - 1),
    });
    ws['!autofilter'] = { ref: `A1:${ultimaCelda}` };
  }

  // Forzar formato TEXTO ('@') en columnas Serial y Placa para conservar ceros a la izquierda
  for (const colIdx of indicesColumnasTexto) {
    for (let r = 1; r < totalFilas; r += 1) {
      const ref = XLSX.utils.encode_cell({ r, c: colIdx });
      const cell = ws[ref] as XLSX.CellObject | undefined;
      if (cell && cell.v !== undefined && cell.v !== null && String(cell.v) !== '') {
        cell.t = 's';
        cell.v = String(cell.v);
        cell.z = '@';
      }
    }
  }
}

/* ========================================================================== */
/* PASO 3 - PLANTILLA (.xlsx generado por la app)                             */
/* ========================================================================== */

export function generarPlantilla(): void {
  const wb = XLSX.utils.book_new();

  const headers = COLUMNAS_EQUIPOS.map((c) => c.headerPlantilla);
  const filaEjemplo: Record<CampoEquipoExcel, string> = {
    serial: 'EJEMPLO',
    placa: '0502',
    tipoProducto: 'Portátil',
    marca: 'HP',
    modelo: 'ProBook 440 G9',
    procesador: 'Intel Core I5 - 1235U',
    ram: '16 GB',
    almacenamiento: '512 GB',
    propietario: 'Contoso TIC',
    estado: 'Disponible',
    responsable: 'Juan Pérez (Fila de ejemplo, se ignora al importar)',
    correo: 'usuario@example.com',
    telefono: '3001234567',
    ciudad: 'Ciudad Demo',
    centroOperativo: '001 Sede Norte - Oficina Principal',
    acta: 'ACTA-001',
    vigenciaInicio: '2026-01-15',
    vigenciaFin: '2029-01-15',
    observaciones: 'Fila guía de ejemplo (no se importa)',
  };

  const valoresEjemplo = COLUMNAS_EQUIPOS.map((c) => filaEjemplo[c.key]);
  const wsEquipos = XLSX.utils.aoa_to_sheet([headers, valoresEjemplo]);

  const indicesTexto = COLUMNAS_EQUIPOS.map((c, idx) =>
    c.esTexto ? idx : -1
  ).filter((idx) => idx >= 0);

  configurarHojaExcel(
    wsEquipos,
    COLUMNAS_EQUIPOS.map((c) => c.ancho),
    2,
    COLUMNAS_EQUIPOS.length,
    indicesTexto
  );

  // Listas desplegables (Data Validation) en TipoProducto (col C), Propietario (col I) y Estado (col J)
  (wsEquipos as Record<string, unknown>)['!dataValidation'] = [
    {
      sqref: 'C2:C1000',
      type: 'list',
      allowBlank: false,
       formulae: ['"Portátil,Desktop"'],
      values: ['Portátil', 'Desktop'],
    },
    {
      sqref: 'I2:I1000',
      type: 'list',
      allowBlank: true,
      formulae: ['"Contoso TIC,Arrendado"'],
      values: ['Contoso TIC', 'Arrendado'],
    },
    {
      sqref: 'J2:J1000',
      type: 'list',
      allowBlank: true,
      formulae: ['"Disponible,Entregado,En Reparación,Baja"'],
      values: ['Disponible', 'Entregado', 'En Reparación', 'Baja'],
    },
  ];

  XLSX.utils.book_append_sheet(wb, wsEquipos, 'Equipos');

  // Hoja "Instrucciones"
  const filasInstrucciones: (string | number)[][] = [
    ['Columna', 'Obligatorio', 'Valores permitidos / Formato', 'Descripción'],
    ...COLUMNAS_EQUIPOS.map((c) => [
      c.header,
      c.obligatorio ? 'Sí (*)' : 'No',
      c.valoresPermitidos,
      c.descripcion,
    ]),
    [],
    ['REGLAS DE IMPORTACIÓN', '', '', ''],
    [
      '1. Fila EJEMPLO',
      'Automático',
      'Serial = "EJEMPLO"',
      'La fila con Serial "EJEMPLO" se ignora automáticamente al importar.',
    ],
    [
      '2. Placas',
      'Flexible',
      'AF0259, 0502, 311, P0063, TIC00930...',
      'Se aceptan todos los formatos de placa con ceros a la izquierda.',
    ],
    [
      '3. Celdas vacías',
      'Seguro',
      'N/A, NA, SIN_DATO, - o vacío',
      'Al actualizar un equipo existente, las celdas vacías del Excel NO borran datos ya guardados.',
    ],
    [
      '4. Cruce con Entregas',
      'Automático',
      'RelacionEntregas (solo lectura)',
      'Si el equipo tiene una entrega activa en RelacionEntregas, se completa su responsable, correo, centro operativo, fecha de entrega y Estado = Entregado.',
    ],
  ];

  const wsInstrucciones = XLSX.utils.aoa_to_sheet(filasInstrucciones);
  configurarHojaExcel(wsInstrucciones, [22, 14, 42, 68], filasInstrucciones.length, 4);
  XLSX.utils.book_append_sheet(wb, wsInstrucciones, 'Instrucciones');

  XLSX.writeFile(wb, 'Plantilla_Equipos_ContosoTIC.xlsx');
}

/* ========================================================================== */
/* PASO 4 - LECTURA Y VALIDACIÓN DE ARCHIVO (.xlsx / .csv)                    */
/* ========================================================================== */

function mapearIndiceColumnas(
  encabezadosCrudos: unknown[]
): Map<number, CampoEquipoExcel> {
  const mapa = new Map<number, CampoEquipoExcel>();

  encabezadosCrudos.forEach((rawHeader, idx) => {
    const norm = normalizarEncabezadoExcel(String(rawHeader ?? ''));
    if (!norm || ALIASES_SOLO_LECTURA.has(norm)) return;

    const col = COLUMNAS_EQUIPOS.find(
      (c) =>
        normalizarEncabezadoExcel(c.header) === norm ||
        c.aliases.includes(norm)
    );
    if (col && !Array.from(mapa.values()).includes(col.key)) {
      mapa.set(idx, col.key);
    }
  });

  return mapa;
}

export async function leerArchivo(file: File): Promise<FilaCrudaExcel[]> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, {
    type: 'array',
    cellDates: true,
    raw: false,
  });

  if (!wb.SheetNames || wb.SheetNames.length === 0) {
    throw new Error('El archivo seleccionado no contiene hojas legibles.');
  }

  const nombreHoja =
    wb.SheetNames.find(
      (n) => normalizarEncabezadoExcel(n) === 'equipos'
    ) ?? wb.SheetNames[0];

  const ws = wb.Sheets[nombreHoja];
  if (!ws) {
    throw new Error('No se pudo leer la hoja de equipos del archivo.');
  }

  const matriz = XLSX.utils.sheet_to_json<unknown[]>(ws, {
    header: 1,
    defval: '',
    blankrows: false,
    raw: false,
  });

  if (matriz.length === 0) {
    return [];
  }

  const encabezados = Array.isArray(matriz[0]) ? matriz[0] : [];
  const mapaColumnas = mapearIndiceColumnas(encabezados);

  if (mapaColumnas.size === 0) {
    throw new Error(
      'No se reconocieron los encabezados del archivo. Use la plantilla de Equipos de cómputo.'
    );
  }

  const filas: FilaCrudaExcel[] = [];

  for (let i = 1; i < matriz.length; i += 1) {
    const filaArr = Array.isArray(matriz[i]) ? matriz[i] : [];
    const valoresCrudos: Partial<Record<CampoEquipoExcel, unknown>> = {};
    let tieneAlgunDato = false;

    for (const [colIdx, key] of mapaColumnas.entries()) {
      const val = filaArr[colIdx];
      const limpio = limpiarValorCelda(val);
      if (limpio !== null) {
        tieneAlgunDato = true;
      }
      valoresCrudos[key] = val;
    }

    if (!tieneAlgunDato) continue;

    // Ignorar fila de ejemplo con Serial = "EJEMPLO"
    const serialComparacion = normalizarCodigoComparacion(valoresCrudos.serial);
    if (serialComparacion === 'EJEMPLO') continue;

    filas.push({
      numeroFila: i + 1,
      valoresCrudos,
    });
  }

  return filas;
}

export function validar(filasCrudas: FilaCrudaExcel[]): FilaValidadaExcel[] {
  const primeraAparicionSerial = new Map<string, number>();
  const serialesDuplicados = new Map<string, number>();

  for (const fila of filasCrudas) {
    const serialNorm = normalizarCodigoComparacion(fila.valoresCrudos.serial);
    if (!serialNorm) continue;
    const primera = primeraAparicionSerial.get(serialNorm);
    if (primera !== undefined) {
      serialesDuplicados.set(serialNorm, primera);
    } else {
      primeraAparicionSerial.set(serialNorm, fila.numeroFila);
    }
  }

  return filasCrudas.map((fila) => {
    const errores: string[] = [];
    const crudos = fila.valoresCrudos;

    const serial = limpiarValorCelda(crudos.serial);
    const placa = limpiarValorCelda(crudos.placa);
    const tipoRaw = limpiarValorCelda(crudos.tipoProducto);
    const tipoProducto = normalizarTipoEquipoComputo(crudos.tipoProducto);
    const marca = limpiarValorCelda(crudos.marca);
    const modelo = limpiarValorCelda(crudos.modelo);
    const procesador = limpiarValorCelda(crudos.procesador);
    const ram = normalizarCapacidadMemoria(crudos.ram);
    const almacenamiento = normalizarCapacidadMemoria(crudos.almacenamiento);
    const propietario = normalizarPropietarioEquipo(crudos.propietario);
    const estadoNorm = normalizarEstadoEquipo(crudos.estado);
    const responsable = limpiarValorCelda(crudos.responsable);
    const correo = limpiarValorCelda(crudos.correo);
    const telefono = limpiarValorCelda(crudos.telefono);
    const ciudad = limpiarValorCelda(crudos.ciudad);
    const centroOperativo = limpiarValorCelda(crudos.centroOperativo);
    const acta = limpiarValorCelda(crudos.acta);
    const vigInicioNorm = normalizarFechaISO(crudos.vigenciaInicio);
    const vigFinNorm = normalizarFechaISO(crudos.vigenciaFin);
    const observaciones = limpiarValorCelda(crudos.observaciones);

    if (!serial) {
      errores.push('Falta Serial (obligatorio).');
    } else {
      const serialKey = normalizarCodigoComparacion(serial);
      const filaOriginal = serialesDuplicados.get(serialKey);
      if (filaOriginal !== undefined) {
        errores.push(`Serial repetido dentro del archivo (fila ${filaOriginal}).`);
      }
    }

    if (!marca) {
      errores.push('Falta Marca (obligatoria).');
    }

    if (!tipoRaw) {
      errores.push('Falta TipoProducto (obligatorio: Portátil o Desktop).');
    } else if (!tipoProducto) {
      errores.push(
        `TipoProducto inválido "${tipoRaw}" (use Portátil o Desktop).`
      );
    }

    if (estadoNorm === 'INVALIDO') {
      errores.push(
        `Estado inválido "${limpiarValorCelda(crudos.estado) ?? ''}" (use Disponible, Entregado, En Reparación o Baja).`
      );
    }

    if (correo && !correoValido(correo)) {
      errores.push(`Correo con formato inválido (${correo}).`);
    }

    if (vigInicioNorm === 'INVALIDA') {
      errores.push(
        `Vigencia inicio inválida "${limpiarValorCelda(crudos.vigenciaInicio) ?? ''}" (use AAAA-MM-DD).`
      );
    }

    if (vigFinNorm === 'INVALIDA') {
      errores.push(
        `Vigencia fin inválida "${limpiarValorCelda(crudos.vigenciaFin) ?? ''}" (use AAAA-MM-DD).`
      );
    }

    const valores: ValoresEquipoExcel = {
      serial,
      placa,
      tipoProducto: tipoProducto ?? tipoRaw,
      marca,
      modelo,
      procesador,
      ram,
      almacenamiento,
      propietario,
      estado: estadoNorm && estadoNorm !== 'INVALIDO' ? estadoNorm : null,
      responsable,
      correo,
      telefono,
      ciudad,
      centroOperativo,
      acta,
      vigenciaInicio:
        vigInicioNorm && vigInicioNorm !== 'INVALIDA' ? vigInicioNorm : null,
      vigenciaFin: vigFinNorm && vigFinNorm !== 'INVALIDA' ? vigFinNorm : null,
      observaciones,
    };

    return {
      numeroFila: fila.numeroFila,
      valores,
      errores,
      esValida: errores.length === 0,
    };
  });
}

/* ========================================================================== */
/* PASO 5 - COMPARACIÓN CONTRA Inventario_Stock Y RelacionEntregas            */
/* ========================================================================== */

function entregaEstaActiva(entrega: EntregaEquipo): boolean {
  return (
    entrega.estadoEntrega !== 'Devuelta' && entrega.estadoEntrega !== 'Anulada'
  );
}

function ordenarEntregasMasReciente(entregas: EntregaEquipo[]): EntregaEquipo[] {
  return [...entregas].sort((a, b) => {
    const tA = a.fechaEntrega ? Date.parse(a.fechaEntrega) : NaN;
    const tB = b.fechaEntrega ? Date.parse(b.fechaEntrega) : NaN;
    if (Number.isFinite(tA) && Number.isFinite(tB) && tA !== tB) {
      return tB - tA;
    }
    return Number(b.id || 0) - Number(a.id || 0);
  });
}

function construirIndicesEntregas(entregas: EntregaEquipo[]) {
  const porSerial = new Map<string, EntregaEquipo>();
  const porPlaca = new Map<string, EntregaEquipo>();
  const porId = new Map<string, EntregaEquipo>();

  const activasOrdenadas = ordenarEntregasMasReciente(
    entregas.filter(entregaEstaActiva)
  );

  for (const e of activasOrdenadas) {
    if (e.id) porId.set(String(e.id), e);
    const sKey = normalizarCodigoComparacion(e.serialEquipo);
    if (sKey && sKey !== 'SINSERIE' && !porSerial.has(sKey)) {
      porSerial.set(sKey, e);
    }
    const pKey = normalizarCodigoComparacion(e.placaActivo);
    if (pKey && pKey !== 'SINSERIE' && !porPlaca.has(pKey)) {
      porPlaca.set(pKey, e);
    }
  }

  return { porSerial, porPlaca, porId, activasOrdenadas };
}

function buscarEntregaParaEquipo(
  serial: string | null | undefined,
  placa: string | null | undefined,
  entregaAsignadaId: string | null | undefined,
  indices: ReturnType<typeof construirIndicesEntregas>
): EntregaEquipo | undefined {
  const sKey = normalizarCodigoComparacion(serial);
  if (sKey && indices.porSerial.has(sKey)) {
    return indices.porSerial.get(sKey);
  }
  const pKey = normalizarCodigoComparacion(placa);
  if (pKey && indices.porPlaca.has(pKey)) {
    return indices.porPlaca.get(pKey);
  }
  const idLimpio = limpiarValorCelda(entregaAsignadaId);
  if (idLimpio && indices.porId.has(idLimpio)) {
    return indices.porId.get(idLimpio);
  }
  return undefined;
}

/**
 * Obtiene la representación canónica actual de un equipo en `Inventario_Stock`
 * enriquecida con su entrega activa en `RelacionEntregas` (si aplica).
 * Se usa tanto al exportar como al comparar para garantizar simetría exacta en PASO 8.
 */
export function obtenerValoresActualesEquipo(
  prod: ProductoStock,
  entrega?: EntregaEquipo
): {
  valores: ValoresEquipoExcel;
  fechaUltimaEntrega: string | null;
  entregaAsignada: string | null;
} {
  const tipoNorm =
    normalizarTipoEquipoComputo(prod.tipoProductoTexto) ?? 'Portátil';
  const fechaEntregaNorm = normalizarFechaISO(
    entrega?.fechaEntrega || prod.fechaUltimaEntrega
  );
  const fechaUltimaEntrega =
    fechaEntregaNorm && fechaEntregaNorm !== 'INVALIDA'
      ? fechaEntregaNorm
      : null;

  const vigIni = normalizarFechaISO(prod.vigenciaInicio);
  const vigFin = normalizarFechaISO(prod.vigenciaFin);

  const correoEntrega =
    limpiarValorCelda(entrega?.correo) ??
    limpiarValorCelda(entrega?.correoColaborador);

  const estadoEfectivo: EstadoInventario =
    sonEstadosIguales(prod.estado, 'En Reparación') ||
    sonEstadosIguales(prod.estado, 'Baja')
      ? aEstadoSharePoint(prod.estado)
      : entrega
        ? 'Entregado'
        : aEstadoSharePoint(prod.estado || 'Disponible');

  return {
    valores: {
      serial:
        limpiarValorCelda(prod.serial) ??
        limpiarValorCelda(entrega?.serialEquipo),
      placa: limpiarValorCelda(prod.placa) ?? limpiarValorCelda(entrega?.placaActivo),
      tipoProducto: tipoNorm,
      marca: limpiarValorCelda(prod.marca) ?? limpiarValorCelda(entrega?.marca),
      modelo: limpiarValorCelda(prod.modelo) ?? limpiarValorCelda(entrega?.modelo),
      procesador:
        limpiarValorCelda(prod.procesador) ??
        limpiarValorCelda(entrega?.procesador),
      ram:
        normalizarCapacidadMemoria(prod.ram) ??
        normalizarCapacidadMemoria(entrega?.memoriaRam),
      almacenamiento:
        normalizarCapacidadMemoria(prod.almacenamiento) ??
        normalizarCapacidadMemoria(entrega?.almacenamiento),
      propietario:
        normalizarPropietarioEquipo(prod.propietario) ??
        normalizarPropietarioEquipo(entrega?.propietario),
      estado: estadoEfectivo,
      responsable:
        limpiarValorCelda(entrega?.responsable) ??
        limpiarValorCelda(prod.responsableActual),
      correo: correoEntrega ?? limpiarValorCelda(prod.correoResponsable),
      telefono:
        limpiarValorCelda(prod.telefonoResponsable) ??
        limpiarValorCelda(entrega?.celular),
      ciudad:
        limpiarValorCelda(prod.ciudad) ?? limpiarValorCelda(entrega?.ubicacion),
      centroOperativo:
        limpiarValorCelda(entrega?.centroOperativo) ??
        limpiarValorCelda(prod.centroOperativo),
      acta:
        limpiarValorCelda(prod.actaAsignacion) ??
        (entrega ? String(entrega.id) : null),
      vigenciaInicio: vigIni && vigIni !== 'INVALIDA' ? vigIni : null,
      vigenciaFin: vigFin && vigFin !== 'INVALIDA' ? vigFin : null,
      observaciones: limpiarValorCelda(prod.observaciones),
    },
    fechaUltimaEntrega,
    entregaAsignada:
      limpiarValorCelda(prod.entregaAsignada) ??
      (entrega ? String(entrega.id) : null),
  };
}

function sonValoresCampoIguales(
  campo: CampoEquipoExcel,
  actual: string | null,
  nuevo: string | null
): boolean {
  const a = limpiarValorCelda(actual);
  const b = limpiarValorCelda(nuevo);
  if (a === null && b === null) return true;
  if (a === null || b === null) return false;

  if (campo === 'serial' || campo === 'placa' || campo === 'telefono') {
    return normalizarCodigoComparacion(a) === normalizarCodigoComparacion(b);
  }
  if (campo === 'ram' || campo === 'almacenamiento') {
    return (
      claveComparacionTexto(normalizarCapacidadMemoria(a) ?? '') ===
      claveComparacionTexto(normalizarCapacidadMemoria(b) ?? '')
    );
  }
  if (campo === 'tipoProducto') {
    return (
      (normalizarTipoEquipoComputo(a) ?? a) ===
      (normalizarTipoEquipoComputo(b) ?? b)
    );
  }
  if (campo === 'propietario') {
    return (
      claveComparacionTexto(normalizarPropietarioEquipo(a) ?? '') ===
      claveComparacionTexto(normalizarPropietarioEquipo(b) ?? '')
    );
  }
  if (campo === 'estado') {
    return sonEstadosIguales(a, b);
  }
  if (campo === 'vigenciaInicio' || campo === 'vigenciaFin') {
    return normalizarFechaISO(a) === normalizarFechaISO(b);
  }
  return claveComparacionTexto(a) === claveComparacionTexto(b);
}

function resolverOpcionFila(
  valoresExcel: ValoresEquipoExcel,
  prodExistente: ProductoStock | undefined,
  entrega: EntregaEquipo | undefined,
  usarResponsableExcel: boolean
): OpcionResueltaEquipo {
  const actualEnriquecido = prodExistente
    ? obtenerValoresActualesEquipo(prodExistente, entrega)
    : null;

  const baseActual = actualEnriquecido?.valores ?? null;

  // PASO 5A: Las celdas vacías del Excel NO borran datos existentes
  // PASO 5B: Si la entrega trae Procesador, RAM o Almacenamiento y el Excel los tiene vacíos, complétalos desde la entrega
  const procesadorEntrega = limpiarValorCelda(entrega?.procesador);
  const ramEntrega = normalizarCapacidadMemoria(entrega?.memoriaRam);
  const almacenamientoEntrega = normalizarCapacidadMemoria(
    entrega?.almacenamiento
  );
  const propietarioEntrega = normalizarPropietarioEquipo(entrega?.propietario);

  const responsableEntrega = limpiarValorCelda(entrega?.responsable);
  const correoEntrega =
    limpiarValorCelda(entrega?.correo) ??
    limpiarValorCelda(entrega?.correoColaborador);
  const centroEntrega = limpiarValorCelda(entrega?.centroOperativo);
  const telefonoEntrega = limpiarValorCelda(entrega?.celular);
  const ciudadEntrega = limpiarValorCelda(entrega?.ubicacion);
  const fechaEntregaNorm = normalizarFechaISO(entrega?.fechaEntrega);
  const fechaEntregaValida =
    fechaEntregaNorm && fechaEntregaNorm !== 'INVALIDA'
      ? fechaEntregaNorm
      : null;

  const ganaEntrega = Boolean(entrega) && !usarResponsableExcel;

  const estadoResuelto: EstadoInventario = ganaEntrega
    ? sonEstadosIguales(valoresExcel.estado, 'En Reparación') ||
      sonEstadosIguales(valoresExcel.estado, 'Baja')
      ? aEstadoSharePoint(valoresExcel.estado)
      : sonEstadosIguales(baseActual?.estado, 'En Reparación') ||
        sonEstadosIguales(baseActual?.estado, 'Baja')
        ? aEstadoSharePoint(baseActual?.estado)
        : 'Entregado'
    : aEstadoSharePoint(
        (valoresExcel.estado as EstadoInventario | null) ??
          (baseActual?.estado as EstadoInventario | null) ??
          (entrega ? 'Entregado' : 'Disponible')
      );

  const responsableResuelto = ganaEntrega
    ? responsableEntrega ?? valoresExcel.responsable ?? baseActual?.responsable ?? null
    : valoresExcel.responsable ?? baseActual?.responsable ?? responsableEntrega ?? null;

  const correoResuelto = ganaEntrega
    ? correoEntrega ?? valoresExcel.correo ?? baseActual?.correo ?? null
    : valoresExcel.correo ?? baseActual?.correo ?? correoEntrega ?? null;

  const centroResuelto = ganaEntrega
    ? centroEntrega ??
      valoresExcel.centroOperativo ??
      baseActual?.centroOperativo ??
      null
    : valoresExcel.centroOperativo ??
      baseActual?.centroOperativo ??
      centroEntrega ??
      null;

  const valoresFinales: ValoresEquipoExcel = {
    serial: valoresExcel.serial ?? baseActual?.serial ?? null,
    placa: valoresExcel.placa ?? baseActual?.placa ?? limpiarValorCelda(entrega?.placaActivo) ?? null,
    tipoProducto:
      valoresExcel.tipoProducto ?? baseActual?.tipoProducto ?? 'Portátil',
    marca: valoresExcel.marca ?? baseActual?.marca ?? limpiarValorCelda(entrega?.marca) ?? null,
    modelo: valoresExcel.modelo ?? baseActual?.modelo ?? limpiarValorCelda(entrega?.modelo) ?? null,
    procesador:
      valoresExcel.procesador ??
      procesadorEntrega ??
      baseActual?.procesador ??
      null,
    ram: valoresExcel.ram ?? ramEntrega ?? baseActual?.ram ?? null,
    almacenamiento:
      valoresExcel.almacenamiento ??
      almacenamientoEntrega ??
      baseActual?.almacenamiento ??
      null,
    propietario:
      valoresExcel.propietario ??
      baseActual?.propietario ??
      propietarioEntrega ??
      null,
    estado: estadoResuelto,
    responsable: responsableResuelto,
    correo: correoResuelto,
    telefono:
      valoresExcel.telefono ?? baseActual?.telefono ?? telefonoEntrega ?? null,
    ciudad: valoresExcel.ciudad ?? baseActual?.ciudad ?? ciudadEntrega ?? null,
    centroOperativo: centroResuelto,
    acta:
      valoresExcel.acta ??
      baseActual?.acta ??
      (entrega ? String(entrega.id) : null),
    vigenciaInicio:
      valoresExcel.vigenciaInicio ?? baseActual?.vigenciaInicio ?? null,
    vigenciaFin: valoresExcel.vigenciaFin ?? baseActual?.vigenciaFin ?? null,
    observaciones:
      valoresExcel.observaciones ?? baseActual?.observaciones ?? null,
  };

  const fechaUltimaEntrega =
    fechaEntregaValida ?? actualEnriquecido?.fechaUltimaEntrega ?? null;
  const entregaAsignada = entrega
    ? String(entrega.id)
    : actualEnriquecido?.entregaAsignada ?? null;

  if (!prodExistente || !baseActual) {
    return {
      valoresFinales,
      fechaUltimaEntrega,
      entregaAsignada,
      estadoFila: 'nuevo',
      cambios: [],
    };
  }

  const cambios: CambioCampoExcel[] = [];

  for (const col of COLUMNAS_EQUIPOS) {
    let valActual = baseActual[col.key];
    if (
      col.key === 'estado' &&
      ganaEntrega &&
      prodExistente.estado !== 'Entregado' &&
      valoresExcel.estado !== 'Entregado'
    ) {
      valActual = prodExistente.estado;
    }

    const valNuevo = valoresFinales[col.key];

    if (!sonValoresCampoIguales(col.key, valActual, valNuevo)) {
      cambios.push({
        campo: col.key,
        etiqueta: col.header,
        valorActual: limpiarValorCelda(valActual) ?? '—',
        valorNuevo: limpiarValorCelda(valNuevo) ?? '—',
      });
    }
  }

  return {
    valoresFinales,
    fechaUltimaEntrega,
    entregaAsignada,
    estadoFila: cambios.length > 0 ? 'actualizar' : 'sin_cambios',
    cambios,
  };
}

export function comparar(
  filasValidadas: FilaValidadaExcel[],
  inventarioActual: ProductoStock[],
  entregas: EntregaEquipo[]
): ResultadoComparacionExcel {
  const invPorSerial = new Map<string, ProductoStock>();
  const invPorPlaca = new Map<string, ProductoStock>();

  for (const item of inventarioActual) {
    const sKey = normalizarCodigoComparacion(item.serial);
    if (sKey) invPorSerial.set(sKey, item);
    const pKey = normalizarCodigoComparacion(item.placa);
    if (pKey) invPorPlaca.set(pKey, item);
  }

  const indicesEntregas = construirIndicesEntregas(entregas);
  const serialesEnExcel = new Set<string>();
  const placasEnExcel = new Set<string>();

  const filas: FilaComparadaExcel[] = filasValidadas.map((fv) => {
    const sKey = normalizarCodigoComparacion(fv.valores.serial);
    const pKey = normalizarCodigoComparacion(fv.valores.placa);
    if (sKey) serialesEnExcel.add(sKey);
    if (pKey) placasEnExcel.add(pKey);

    if (!fv.esValida) {
      const opcionError: OpcionResueltaEquipo = {
        valoresFinales: fv.valores,
        fechaUltimaEntrega: null,
        entregaAsignada: null,
        estadoFila: 'error',
        cambios: [],
      };
      return {
        idFila: `fila-${fv.numeroFila}`,
        numeroFila: fv.numeroFila,
        serialMostrar: fv.valores.serial ?? '—',
        placaMostrar: fv.valores.placa ?? '—',
        errores: fv.errores,
        existeEnInventario: false,
        estadoCruceEntrega: 'sin_entrega',
        responsableDistinto: false,
        usarResponsableExcel: false,
        seleccionado: false,
        resueltoPorEntrega: opcionError,
        resueltoPorExcel: opcionError,
      };
    }

    // Buscar primero por Serial y, si no hay coincidencia, por Placa
    const prodExistente =
      (sKey ? invPorSerial.get(sKey) : undefined) ??
      (pKey ? invPorPlaca.get(pKey) : undefined);

    const entrega = buscarEntregaParaEquipo(
      fv.valores.serial,
      fv.valores.placa,
      prodExistente?.entregaAsignada,
      indicesEntregas
    );

    const respEntrega = limpiarValorCelda(entrega?.responsable);
    const respExcel = limpiarValorCelda(fv.valores.responsable);
    const responsableDistinto = Boolean(
      entrega &&
        respEntrega &&
        respExcel &&
        claveComparacionTexto(respEntrega) !== claveComparacionTexto(respExcel)
    );

    const estadoCruceEntrega: EstadoCruceEntrega = !entrega
      ? 'sin_entrega'
      : responsableDistinto
        ? 'responsable_distinto'
        : 'con_entrega';

    const resueltoPorEntrega = resolverOpcionFila(
      fv.valores,
      prodExistente,
      entrega,
      false
    );
    const resueltoPorExcel = resolverOpcionFila(
      fv.valores,
      prodExistente,
      entrega,
      true
    );

    const seleccionPorDefecto =
      resueltoPorEntrega.estadoFila === 'nuevo' ||
      resueltoPorEntrega.estadoFila === 'actualizar';

    return {
      idFila: `fila-${fv.numeroFila}`,
      numeroFila: fv.numeroFila,
      serialMostrar:
        resueltoPorEntrega.valoresFinales.serial ?? fv.valores.serial ?? '—',
      placaMostrar:
        resueltoPorEntrega.valoresFinales.placa ?? fv.valores.placa ?? '—',
      errores: [],
      existeEnInventario: Boolean(prodExistente),
      idInventarioExistente: prodExistente?.id,
      modifiedExistente: prodExistente?.modified,
      estadoCruceEntrega,
      responsableDistinto,
      responsableEntrega: respEntrega ?? undefined,
      responsableExcel: respExcel ?? undefined,
      usarResponsableExcel: false,
      seleccionado: seleccionPorDefecto,
      resueltoPorEntrega,
      resueltoPorExcel,
    };
  });

  // PASO 5C: Equipos que están en RelacionEntregas pero no en el Excel ni en Inventario_Stock
  const soloEnEntregas: EquipoSoloEnEntrega[] = [];
  const serialesAgregadosSoloEntregas = new Set<string>();

  for (const e of indicesEntregas.activasOrdenadas) {
    const sKey = normalizarCodigoComparacion(e.serialEquipo);
    const pKey = normalizarCodigoComparacion(e.placaActivo);

    if (!sKey || sKey === 'SINSERIE') continue;
    if (serialesAgregadosSoloEntregas.has(sKey)) continue;

    const estaEnExcel =
      serialesEnExcel.has(sKey) || (Boolean(pKey) && placasEnExcel.has(pKey));
    const estaEnInventario =
      invPorSerial.has(sKey) || (Boolean(pKey) && invPorPlaca.has(pKey));

    if (!estaEnExcel && !estaEnInventario) {
      serialesAgregadosSoloEntregas.add(sKey);
      const fechaNorm = normalizarFechaISO(e.fechaEntrega);
      soloEnEntregas.push({
        idFila: `entrega-${e.id}`,
        entregaId: String(e.id),
        serial: limpiarValorCelda(e.serialEquipo) ?? e.serialEquipo.trim(),
        placa: limpiarValorCelda(e.placaActivo) ?? '',
        tipoProducto:
          normalizarTipoEquipoComputo(e.equipoNombre) ??
          normalizarTipoEquipoComputo(e.modelo) ??
          'Portátil',
        marca: limpiarValorCelda(e.marca) ?? 'Genérico',
        modelo:
          limpiarValorCelda(e.modelo) ??
          limpiarValorCelda(e.equipoNombre) ??
          'Equipo de cómputo',
        procesador: limpiarValorCelda(e.procesador),
        ram: normalizarCapacidadMemoria(e.memoriaRam),
        almacenamiento: normalizarCapacidadMemoria(e.almacenamiento),
        propietario: normalizarPropietarioEquipo(e.propietario),
        responsable: limpiarValorCelda(e.responsable) ?? 'Sin responsable',
        correo:
          limpiarValorCelda(e.correo) ??
          limpiarValorCelda(e.correoColaborador),
        telefono: limpiarValorCelda(e.celular),
        ciudad: limpiarValorCelda(e.ubicacion),
        centroOperativo: limpiarValorCelda(e.centroOperativo),
        fechaEntrega:
          fechaNorm && fechaNorm !== 'INVALIDA' ? fechaNorm : null,
        observaciones: limpiarValorCelda(e.observaciones),
        seleccionado: false,
      });
    }
  }

  return {
    filas,
    soloEnEntregas,
  };
}

/* ========================================================================== */
/* PASO 6 - APLICACIÓN EN LOTES DE 20 Y GENERACIÓN DE REPORTE (.xlsx)         */
/* ========================================================================== */

function construirPayloadSharePoint(
  item: ItemAplicarExcel,
  columnasFaltantes: string[] = []
): {
  payloadCompleto: Omit<Inventario_StockWrite, 'ID'>;
  payloadCore: Omit<Inventario_StockWrite, 'ID'>;
} {
  const v = item.valores;
  const marca = v.marca ?? 'Genérico';
  const modelo = v.modelo ?? '';
  const titulo = construirNombreProducto(marca, modelo);
  const estado = aEstadoSharePoint(v.estado);
  const stockFijo = estado === 'Disponible' ? 1 : 0;
  const faltantesSet = new Set(columnasFaltantes.map((c) => c.toLowerCase()));

  const payloadCore: Omit<Inventario_StockWrite, 'ID'> = {
    Title: titulo,
    Categoria: 'Equipo de Cómputo',
    TipoProducto: v.tipoProducto ?? 'Portátil',
    Marca: marca,
    Modelo: modelo,
    ControPorSerial: true,
    Serial: v.serial ?? '',
    Placa: v.placa ?? '',
    Procesador: v.procesador ?? '',
    RAM: v.ram ?? '',
    Almacenamiento: v.almacenamiento ?? '',
    Estado: estado,
    Stock: stockFijo,
    StockMinimo: 0,
    EntregaAsignada:
      estado === 'Entregado' ? (item.entregaAsignada ?? '') : '',
    ...(item.accion === 'crear' ? { Activo: true } : {}),
  };

  const payloadCompleto: Omit<Inventario_StockWrite, 'ID'> = {
    ...payloadCore,
    ...(!faltantesSet.has('propietario') && v.propietario !== null ? { Propietario: v.propietario } : {}),
    ...(!faltantesSet.has('responsableactual') && v.responsable !== null ? { ResponsableActual: v.responsable } : {}),
    ...(!faltantesSet.has('correoresponsable') && v.correo !== null ? { CorreoResponsable: v.correo } : {}),
    ...(!faltantesSet.has('telefonoresponsable') && v.telefono !== null ? { TelefonoResponsable: v.telefono } : {}),
    ...(!faltantesSet.has('ciudad') && v.ciudad !== null ? { Ciudad: v.ciudad } : {}),
    ...(!faltantesSet.has('centrooperativo') && v.centroOperativo !== null
      ? { CentroOperativo: v.centroOperativo }
      : {}),
    ...(!faltantesSet.has('actaasignacion') && v.acta !== null ? { ActaAsignacion: v.acta } : {}),
    ...(!faltantesSet.has('vigenciainicio') && v.vigenciaInicio !== null ? { VigenciaInicio: v.vigenciaInicio } : {}),
    ...(!faltantesSet.has('vigenciafin') && v.vigenciaFin !== null ? { VigenciaFin: v.vigenciaFin } : {}),
    ...(!faltantesSet.has('fechaultimaentrega') && item.fechaUltimaEntrega !== null
      ? { FechaUltimaEntrega: item.fechaUltimaEntrega }
      : {}),
    ...(!faltantesSet.has('observaciones') && v.observaciones !== null ? { Observaciones: v.observaciones } : {}),
  };

  return { payloadCompleto, payloadCore };
}

function extraerMensajeError(error: unknown): string {
  if (error instanceof Error && error.message.trim()) {
    return error.message.trim();
  }
  if (typeof error === 'object' && error !== null && 'message' in error) {
    const msg = (error as { message?: unknown }).message;
    if (typeof msg === 'string' && msg.trim()) return msg.trim();
  }
  return 'Error al guardar en Inventario_Stock.';
}

export async function aplicar(
  itemsSeleccionados: ItemAplicarExcel[],
  onProgress?: (procesados: number, total: number) => void,
  columnasFaltantes: string[] = []
): Promise<ResultadoAplicacionExcel> {
  exigirPermiso('gestionarProductos');

  const faltantesEfectivas =
    columnasFaltantes.length > 0
      ? columnasFaltantes
      : await consultarColumnasFaltantesInventario();

  const LOTE_TAMANO = 20;
  const total = itemsSeleccionados.length;
  let procesados = 0;
  let creados = 0;
  let actualizados = 0;
  let fallidos = 0;

  const filasReporte: FilaReporteImportacion[] = [];
  const marcasNuevas: string[] = [];
  const modelosNuevos: string[] = [];

  for (let inicio = 0; inicio < total; inicio += LOTE_TAMANO) {
    const lote = itemsSeleccionados.slice(inicio, inicio + LOTE_TAMANO);

    for (const item of lote) {
      const serial = item.valores.serial ?? '';
      const placa = item.valores.placa ?? '';
      const marca = item.valores.marca ?? '';
      const modelo = item.valores.modelo ?? '';
      const resumenCambios =
        item.accion === 'crear'
          ? 'Registro nuevo en Inventario_Stock'
          : item.cambios
              .map((c) => `${c.etiqueta}: "${c.valorActual}" → "${c.valorNuevo}"`)
              .join(' | ');

      const camposNoGuardados = obtenerCamposNoGuardadosPorColumnaFaltante(
        item.valores,
        faltantesEfectivas
      );
      const detalleNoGuardados =
        camposNoGuardados.length > 0
          ? `No guardados por falta de columna en SharePoint: ${camposNoGuardados.join(', ')}`
          : '';

      try {
        if (item.accion === 'actualizar' && item.idInventarioExistente) {
          // PASO 6.4: Antes de actualizar cada registro, vuelve a leerlo; si cambió desde la vista previa, sáltalo y repórtalo
          const lecturaActual = await Inventario_StockService.get(
            item.idInventarioExistente
          );
          if (!lecturaActual.success || !lecturaActual.data) {
            fallidos += 1;
            filasReporte.push({
              origen: item.origen === 'solo_entrega' ? 'Solo en entregas' : `Fila ${item.numeroFila ?? ''}`,
              serial,
              placa,
              marca,
              modelo,
              accion: 'Fallido',
              cambiosTexto: resumenCambios,
              errorTexto: 'No se encontró el registro en SharePoint al verificar antes de actualizar.',
              camposNoGuardados,
            });
            procesados += 1;
            onProgress?.(procesados, total);
            continue;
          }

          const modifiedActual = String(lecturaActual.data.Modified ?? '').trim();
          if (
            item.modifiedExistente &&
            modifiedActual &&
            item.modifiedExistente !== modifiedActual
          ) {
            fallidos += 1;
            filasReporte.push({
              origen: item.origen === 'solo_entrega' ? 'Solo en entregas' : `Fila ${item.numeroFila ?? ''}`,
              serial,
              placa,
              marca,
              modelo,
              accion: 'Omitido',
              cambiosTexto: resumenCambios,
              errorTexto:
                'Saltado: el registro fue modificado en SharePoint desde que se generó la vista previa.',
              camposNoGuardados,
            });
            procesados += 1;
            onProgress?.(procesados, total);
            continue;
          }

          const { payloadCompleto, payloadCore } = construirPayloadSharePoint(
            item,
            faltantesEfectivas
          );
          let resUpdate = await Inventario_StockService.update(
            item.idInventarioExistente,
            payloadCompleto
          );
          if (!resUpdate.success) {
            const retryCore = await Inventario_StockService.update(
              item.idInventarioExistente,
              payloadCore
            );
            if (retryCore.success && retryCore.data) {
              resUpdate = retryCore;
            }
          }

          if (!resUpdate.success || !resUpdate.data) {
            throw new Error(extraerMensajeError(resUpdate.error));
          }

          actualizados += 1;
          if (marca) marcasNuevas.push(marca);
          if (modelo) modelosNuevos.push(modelo);
          filasReporte.push({
            origen: item.origen === 'solo_entrega' ? 'Solo en entregas' : `Fila ${item.numeroFila ?? ''}`,
            serial,
            placa,
            marca,
            modelo,
            accion: 'Actualizado',
            cambiosTexto: resumenCambios,
            errorTexto: detalleNoGuardados,
            camposNoGuardados,
          });
        } else {
          const { payloadCompleto, payloadCore } = construirPayloadSharePoint(
            item,
            faltantesEfectivas
          );
          let resCreate = await Inventario_StockService.create(payloadCompleto);
          if (!resCreate.success) {
            const retryCore = await Inventario_StockService.create(payloadCore);
            if (retryCore.success && retryCore.data) {
              resCreate = retryCore;
            }
          }

          if (!resCreate.success || !resCreate.data) {
            throw new Error(extraerMensajeError(resCreate.error));
          }

          creados += 1;
          if (marca) marcasNuevas.push(marca);
          if (modelo) modelosNuevos.push(modelo);
          filasReporte.push({
            origen: item.origen === 'solo_entrega' ? 'Solo en entregas' : `Fila ${item.numeroFila ?? ''}`,
            serial,
            placa,
            marca,
            modelo,
            accion: 'Creado',
            cambiosTexto: resumenCambios,
            errorTexto: detalleNoGuardados,
            camposNoGuardados,
          });
        }
      } catch (err) {
        fallidos += 1;
        filasReporte.push({
          origen: item.origen === 'solo_entrega' ? 'Solo en entregas' : `Fila ${item.numeroFila ?? ''}`,
          serial,
          placa,
          marca,
          modelo,
          accion: 'Fallido',
          cambiosTexto: resumenCambios,
          errorTexto:
            extraerMensajeError(err) +
            (detalleNoGuardados ? ` | ${detalleNoGuardados}` : ''),
          camposNoGuardados,
        });
      }

      procesados += 1;
      onProgress?.(procesados, total);
    }
  }

  if (marcasNuevas.length > 0) {
    sincronizarMarcasConRegistros(marcasNuevas);
  }
  if (modelosNuevos.length > 0) {
    sincronizarModelosEquipoConRegistros(modelosNuevos);
  }

  return {
    creados,
    actualizados,
    fallidos,
    filasReporte,
    columnasFaltantesSharePoint: faltantesEfectivas,
  };
}

export function descargarReporteImportacion(
  resultado: ResultadoAplicacionExcel
): void {
  const wb = XLSX.utils.book_new();
  const headers = [
    'Origen',
    'Serial',
    'Placa',
    'Marca',
    'Modelo',
    'Resultado',
    'Cambios aplicados',
    'Detalle de error / advertencia',
  ];

  const filas = resultado.filasReporte.map((r) => [
    r.origen,
    r.serial || '',
    r.placa || '',
    r.marca || '',
    r.modelo || '',
    r.accion,
    r.cambiosTexto || '',
    r.errorTexto || '',
  ]);

  const ws = XLSX.utils.aoa_to_sheet([headers, ...filas]);
  configurarHojaExcel(
    ws,
    [14, 18, 14, 16, 24, 14, 52, 48],
    filas.length + 1,
    headers.length,
    [1, 2]
  );

  XLSX.utils.book_append_sheet(wb, ws, 'Reporte Importación');
  const hoy = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `Reporte_Importacion_Inventario_${hoy}.xlsx`);
}

/* ========================================================================== */
/* PASO 7 - EXPORTACIÓN (.xlsx con Equipos, Periféricos, Red, Otros, Resumen) */
/* ========================================================================== */

export interface OpcionesExportarInventario {
  modo: 'vista_actual' | 'todo';
  productosVistaActual?: ProductoStock[];
  entregasCargadas?: EntregaEquipo[];
  categoriaFiltro?: 'Todos' | CategoriaInventario;
  busquedaTexto?: string;
  estadoStockFiltro?: string;
  activoFiltro?: string;
}

const ENCABEZADOS_OTRAS_CATEGORIAS = [
  'Título',
  'TipoProducto',
  'Marca',
  'Modelo',
  'Control por serial',
  'Serial',
  'Placa',
  'Estado',
  'Stock',
  'Stock mínimo',
  'Activo',
] as const;

function construirHojaEquipos(
  equipos: ProductoStock[],
  indicesEntregas: ReturnType<typeof construirIndicesEntregas>
): XLSX.WorkSheet {
  const headers = [
    ...COLUMNAS_EQUIPOS.map((c) => c.header),
    ...COLUMNAS_SOLO_LECTURA_EXPORTACION,
  ];

  const filas = equipos.map((prod) => {
    const entrega = buscarEntregaParaEquipo(
      prod.serial,
      prod.placa,
      prod.entregaAsignada,
      indicesEntregas
    );
    const actual = obtenerValoresActualesEquipo(prod, entrega);
    const valoresOrdenados = COLUMNAS_EQUIPOS.map(
      (col) => actual.valores[col.key] ?? ''
    );
    return [
      ...valoresOrdenados,
      actual.fechaUltimaEntrega ?? '',
      actual.entregaAsignada ?? '',
      prod.activo ? 'Sí' : 'No',
    ];
  });

  const ws = XLSX.utils.aoa_to_sheet([headers, ...filas]);
  const indicesTexto = COLUMNAS_EQUIPOS.map((c, idx) =>
    c.esTexto ? idx : -1
  ).filter((idx) => idx >= 0);

  configurarHojaExcel(
    ws,
    [...COLUMNAS_EQUIPOS.map((c) => c.ancho), 18, 14, 10],
    filas.length + 1,
    headers.length,
    indicesTexto
  );

  return ws;
}

function construirHojaCategoriaGeneral(
  items: ProductoStock[]
): XLSX.WorkSheet {
  const headers = [...ENCABEZADOS_OTRAS_CATEGORIAS];
  const filas = items.map((prod) => [
    prod.titulo || prod.nombreProducto || '',
    prod.tipoProductoTexto || '',
    prod.marca || '',
    prod.modelo || '',
    prod.controlPorSerial ? 'Sí' : 'No',
    prod.serial || '',
    prod.placa || '',
    prod.estado || 'Disponible',
    Number(prod.stock ?? 0),
    Number(prod.stockMinimo ?? 0),
    prod.activo ? 'Sí' : 'No',
  ]);

  const ws = XLSX.utils.aoa_to_sheet([headers, ...filas]);
  configurarHojaExcel(
    ws,
    [28, 18, 16, 22, 16, 18, 14, 15, 10, 14, 10],
    filas.length + 1,
    headers.length,
    [5, 6]
  );

  // Asegurar que Stock y Stock mínimo queden como número real en Excel
  for (let r = 1; r <= filas.length; r += 1) {
    for (const colNum of [8, 9]) {
      const ref = XLSX.utils.encode_cell({ r, c: colNum });
      const cell = ws[ref] as XLSX.CellObject | undefined;
      if (cell) {
        cell.t = 'n';
        cell.v = Number(cell.v ?? 0);
      }
    }
  }

  return ws;
}

function construirHojaResumen(
  productos: ProductoStock[],
  opciones: OpcionesExportarInventario
): XLSX.WorkSheet {
  const sesion = leerSesion();
  const ahora = new Date();
  const fechaHoraTexto = ahora.toLocaleString('es-CO', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });

  const usuarioExporto = sesion
    ? `${sesion.nombre} (${sesion.usuario || sesion.rol})`
    : 'Usuario autenticado';

  const descripcionFiltros =
    opciones.modo === 'todo'
      ? 'Todo el inventario (sin filtros)'
      : [
          `Categoría: ${opciones.categoriaFiltro || 'Todas'}`,
          opciones.busquedaTexto ? `Búsqueda: "${opciones.busquedaTexto}"` : null,
          opciones.estadoStockFiltro
            ? `Estado stock: ${opciones.estadoStockFiltro}`
            : null,
          opciones.activoFiltro ? `Vigencia: ${opciones.activoFiltro}` : null,
        ]
          .filter(Boolean)
          .join(' · ');

  const totalPorCategoria = {
    'Equipo de Cómputo': 0,
    Periférico: 0,
    Red: 0,
    Otro: 0,
  };

  const totalPorEstado = {
    Disponible: 0,
    Entregado: 0,
    'En Reparación': 0,
    Baja: 0,
  };

  for (const p of productos) {
    if (sonCategoriasIguales(p.categoria, 'Equipo de Cómputo')) {
      totalPorCategoria['Equipo de Cómputo'] += 1;
    } else if (sonCategoriasIguales(p.categoria, 'Red')) {
      totalPorCategoria.Red += 1;
    } else if (sonCategoriasIguales(p.categoria, 'Otro')) {
      totalPorCategoria.Otro += 1;
    } else {
      totalPorCategoria.Periférico += 1;
    }

    if (sonEstadosIguales(p.estado, 'Entregado')) {
      totalPorEstado.Entregado += 1;
    } else if (sonEstadosIguales(p.estado, 'En Reparación')) {
      totalPorEstado['En Reparación'] += 1;
    } else if (sonEstadosIguales(p.estado, 'Baja')) {
      totalPorEstado.Baja += 1;
    } else {
      totalPorEstado.Disponible += 1;
    }
  }

  const alertasStockMinimo = productos.filter(
    (p) => p.activo && !p.controlPorSerial && p.stock <= p.stockMinimo
  );

  const filasResumen: (string | number)[][] = [
    ['Campo de resumen', 'Detalle / Valor', '', ''],
    ['Fecha y hora de exportación', fechaHoraTexto, '', ''],
    ['Exportado por', usuarioExporto, '', ''],
    ['Alcance / Filtros aplicados', descripcionFiltros, '', ''],
    ['Total registros exportados', productos.length, '', ''],
    ['', '', '', ''],
    ['TOTAL POR CATEGORÍA', 'Cantidad', '', ''],
    ['Equipo de Cómputo', totalPorCategoria['Equipo de Cómputo'], '', ''],
    ['Periférico', totalPorCategoria.Periférico, '', ''],
    ['Red', totalPorCategoria.Red, '', ''],
    ['Otro', totalPorCategoria.Otro, '', ''],
    ['', '', '', ''],
    ['TOTAL POR ESTADO', 'Cantidad', '', ''],
    ['Disponible', totalPorEstado.Disponible, '', ''],
    ['Entregado', totalPorEstado.Entregado, '', ''],
    ['En Reparación', totalPorEstado['En Reparación'], '', ''],
    ['Baja', totalPorEstado.Baja, '', ''],
    ['', '', '', ''],
    [
      'ARTÍCULOS CON STOCK <= STOCK MÍNIMO',
      'Categoría / Tipo',
      'Stock actual',
      'Stock mínimo',
    ],
  ];

  if (alertasStockMinimo.length === 0) {
    filasResumen.push([
      'Sin alertas de stock mínimo',
      '—',
      0,
      0,
    ]);
  } else {
    for (const item of alertasStockMinimo) {
      filasResumen.push([
        item.nombreProducto,
        `${item.categoria} · ${item.tipoProductoTexto}`,
        item.stock,
        item.stockMinimo,
      ]);
    }
  }

  const ws = XLSX.utils.aoa_to_sheet(filasResumen);
  configurarHojaExcel(ws, [36, 36, 16, 16], filasResumen.length, 4);
  return ws;
}

function sanitizarSegmentoNombreArchivo(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export async function exportarInventario(
  opciones: OpcionesExportarInventario
): Promise<void> {
  let productosParaExportar: ProductoStock[] = [];
  let entregasParaCruzar: EntregaEquipo[] = opciones.entregasCargadas ?? [];

  if (opciones.modo === 'todo') {
    // PASO 7.6: Lee TODOS los registros de Inventario_Stock con paginación
    const [resStock, resEntregas] = await Promise.all([
      listarProductosStockPaginado(),
      entregasParaCruzar.length > 0
        ? Promise.resolve({ items: entregasParaCruzar, parcial: false })
        : getAllDeliveriesPaginado(),
    ]);
    productosParaExportar = resStock.items;
    entregasParaCruzar = resEntregas.items;
  } else {
    productosParaExportar = opciones.productosVistaActual ?? [];
    if (entregasParaCruzar.length === 0) {
      const resEntregas = await getAllDeliveriesPaginado();
      entregasParaCruzar = resEntregas.items;
    }
  }

  if (productosParaExportar.length === 0) {
    throw new Error('No hay artículos para exportar');
  }

  const indicesEntregas = construirIndicesEntregas(entregasParaCruzar);
  const wb = XLSX.utils.book_new();

  const equipos = productosParaExportar.filter((p) =>
    sonCategoriasIguales(p.categoria, 'Equipo de Cómputo')
  );
  const perifericos = productosParaExportar.filter((p) =>
    sonCategoriasIguales(p.categoria, 'Periférico')
  );
  const red = productosParaExportar.filter((p) =>
    sonCategoriasIguales(p.categoria, 'Red')
  );
  const otros = productosParaExportar.filter((p) =>
    sonCategoriasIguales(p.categoria, 'Otro')
  );

  const incluirTodasLasHojas =
    opciones.modo === 'todo' ||
    !opciones.categoriaFiltro ||
    opciones.categoriaFiltro === 'Todos';

  if (
    incluirTodasLasHojas ||
    sonCategoriasIguales(opciones.categoriaFiltro, 'Equipo de Cómputo')
  ) {
    XLSX.utils.book_append_sheet(
      wb,
      construirHojaEquipos(equipos, indicesEntregas),
      'Equipos'
    );
  }
  if (
    incluirTodasLasHojas ||
    sonCategoriasIguales(opciones.categoriaFiltro, 'Periférico')
  ) {
    XLSX.utils.book_append_sheet(
      wb,
      construirHojaCategoriaGeneral(perifericos),
      'Perifericos'
    );
  }
  if (
    incluirTodasLasHojas ||
    sonCategoriasIguales(opciones.categoriaFiltro, 'Red')
  ) {
    XLSX.utils.book_append_sheet(
      wb,
      construirHojaCategoriaGeneral(red),
      'Red'
    );
  }
  if (
    incluirTodasLasHojas ||
    sonCategoriasIguales(opciones.categoriaFiltro, 'Otro')
  ) {
    XLSX.utils.book_append_sheet(
      wb,
      construirHojaCategoriaGeneral(otros),
      'Otros'
    );
  }

  XLSX.utils.book_append_sheet(
    wb,
    construirHojaResumen(productosParaExportar, opciones),
    'Resumen'
  );

  const hoy = new Date().toISOString().slice(0, 10);
  const nombreArchivo =
    opciones.modo === 'vista_actual' &&
    opciones.categoriaFiltro &&
    opciones.categoriaFiltro !== 'Todos'
      ? `Inventario_ContosoTIC_${sanitizarSegmentoNombreArchivo(opciones.categoriaFiltro)}_${hoy}.xlsx`
      : `Inventario_ContosoTIC_${hoy}.xlsx`;

  XLSX.writeFile(wb, nombreArchivo);
}

/**
 * Re-exporta utilidades de lectura puntual para componentes que lo requieran.
 */
export async function obtenerRegistroInventarioActual(
  id: string
): Promise<ProductoStock | null> {
  const res = await Inventario_StockService.get(id);
  if (!res.success || !res.data) return null;
  return mapearProductoStock(res.data as Inventario_StockRead);
}
