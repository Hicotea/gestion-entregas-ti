/**
 * Servicio de gestión del Acta de Devolución:
 * - Construcción de datos para devoluciones trazables (R1, R2...) y antiguas sin trazabilidad
 * - Generación y descarga local del PDF con <a download> y URL.revokeObjectURL
 * - Guardado opcional de copia generada en Actas_Devolucion (sin bloquear la descarga)
 * - Subida de acta firmada (.pdf, .jpg, .jpeg, .png <= 20 MB), confirmación de reemplazo,
 *   actualización de metadatos con soporte de "Reintentar metadatos", actualización de
 *   RelacionEntregas y descarga del acta firmada por el conector como Blob.
 */
import { exigirPermiso } from '../auth/permisos';
import { leerSesion } from '../auth/sesion';
import {
  construirNumeroActaDevolucion,
  extraerMetadatosDeObservacionesDevolucion,
  formatearFechaColombia,
  generarActaDevolucion,
  type ActaDevolucionDatos,
  type ArticuloDevueltoActa,
  type ArticuloPendienteActa,
} from '../data/actaDevolucionPdf';
import type {
  CondicionDevolucion,
  EntregaEquipo,
  EstadoActaDevolucion,
  ItemInventarioEntrega,
} from '../data/types';
import { Relacion_EntregasService } from '../generated/services/Relacion_EntregasService';
import { SharePointService } from '../generated/services/SharePointService';
import { base64ToBlob } from './actasFirmadasService';
import { extraerDetalleErrorConector } from './errorConector';

const SHAREPOINT_SITE_URL =
  'https://contoso.sharepoint.example.com/sites/ContosoTIC';
const SITE_RELATIVE_PREFIX = '/sites/ContosoTIC';
export const ACTAS_DEVOLUCION_LIBRARY = 'Actas_Devolucion';

/**
 * Columnas que actualmente aún no figuran en relacion_entregas.Schema.json.
 * Si el conector las rechaza o no están en el esquema, se informa con aviso discreto
 * sin bloquear la devolución ni el acta.
 */
const COLUMNAS_ESQUEMA_RELACION_ENTREGAS_FALTANTES = [
  'ActaDevolucionEstado',
  'ActaDevolucionUrl',
] as const;

export const MAX_ACTA_FIRMADA_BYTES = 20 * 1024 * 1024; // 20 MB

const STORAGE_ACTAS_DEVOLUCION_KEY = 'contoso_actas_devolucion_v1';

export interface OperacionDevolucionResumen {
  numeroDevolucion: number;
  numeroActa: string;
  etiqueta: string;
  fechaDevolucion?: string;
  tipoDevolucion: 'Total' | 'Parcial';
  articulosDevueltos: ArticuloDevueltoActa[];
  articulosPendientes: ArticuloPendienteActa[];
  motivo?: string;
  verificacionTecnica: string[];
  observaciones: string;
}

export interface RegistroActaDevolucionLocal {
  entregaId: string;
  numeroActa: string;
  numeroDevolucion: number;
  estado: EstadoActaDevolucion;
  nombreArchivo?: string;
  rutaServidor?: string;
  itemIdBiblioteca?: number;
  mimeType?: string;
  fechaActualizacion: string;
  subidoPor?: string;
  pendienteMetadatos?: boolean;
}

export interface ContextoReintentoMetadatosDevolucion {
  itemId: number;
  entregaId: string;
  numeroActa: string;
  placa: string;
  serial: string;
  rutaServidor: string;
}

export interface ResultadoSubidaActaDevolucion {
  exito: boolean;
  requiereConfirmacionReemplazo?: boolean;
  nombreExistente?: string;
  estado: EstadoActaDevolucion;
  nombreArchivo?: string;
  rutaServidor?: string;
  avisosColumnasFaltantes: string[];
  pendienteReintentoMetadatos?: ContextoReintentoMetadatosDevolucion;
  mensajeError?: string;
}

type ListenerActasDevolucion = () => void;
const listeners = new Set<ListenerActasDevolucion>();

export function suscribirCambiosActasDevolucion(
  listener: ListenerActasDevolucion
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notificarCambiosActasDevolucion(): void {
  listeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // Ignorar errores en listeners individuales
    }
  });
}

function leerRegistrosLocales(): Record<string, RegistroActaDevolucionLocal> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_ACTAS_DEVOLUCION_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as Record<string, RegistroActaDevolucionLocal>;
  } catch {
    return {};
  }
}

function guardarRegistroLocal(reg: RegistroActaDevolucionLocal): void {
  if (typeof window === 'undefined') return;
  try {
    const mapa = leerRegistrosLocales();
    mapa[`${reg.entregaId}:${reg.numeroActa}`] = reg;
    mapa[`${reg.entregaId}:ultimo`] = reg;
    window.localStorage.setItem(
      STORAGE_ACTAS_DEVOLUCION_KEY,
      JSON.stringify(mapa)
    );
    notificarCambiosActasDevolucion();
  } catch {
    // Ignorar fallo de cuota en localStorage
  }
}

export function obtenerEstadoActaDevolucion(
  entrega: EntregaEquipo,
  numeroActa?: string
): {
  estado: EstadoActaDevolucion;
  url?: string;
  registroLocal?: RegistroActaDevolucionLocal;
} {
  const mapa = leerRegistrosLocales();
  const regEspecifico = numeroActa
    ? mapa[`${entrega.id}:${numeroActa}`]
    : undefined;
  const regUltimo = mapa[`${entrega.id}:ultimo`];
  const reg = regEspecifico ?? regUltimo;

  if (entrega.actaDevolucionEstado === 'Firmada' || reg?.estado === 'Firmada') {
    return {
      estado: 'Firmada',
      url: entrega.actaDevolucionUrl || reg?.rutaServidor,
      registroLocal: reg,
    };
  }
  if (
    entrega.actaDevolucionEstado === 'Generada' ||
    reg?.estado === 'Generada'
  ) {
    return {
      estado: 'Generada',
      url: entrega.actaDevolucionUrl || reg?.rutaServidor,
      registroLocal: reg,
    };
  }
  return {
    estado: 'Pendiente',
    url: entrega.actaDevolucionUrl || reg?.rutaServidor,
    registroLocal: reg,
  };
}

export function avisoColumnaFaltante(nombreColumna: string): string {
  return `Falta la columna ${nombreColumna} en SharePoint: el estado del acta no se guardará.`;
}

function esMonitorItem(item: ItemInventarioEntrega): boolean {
  const texto = `${item.tipoProducto || ''} ${item.nombre || ''}`.toLowerCase();
  return texto.includes('monitor') || texto.includes('pantalla');
}

function extraerTamanoMonitor(nombre: string): string {
  const m = /(\d{2}(?:\.\d)?)\s*(?:in|"|''|pulgadas)/i.exec(nombre);
  return m ? `${m[1]} in` : '24 in';
}

function etiquetaElementoPeriferico(item: ItemInventarioEntrega): string {
  const tipo = (item.tipoProducto || '').trim();
  const nombreLow = `${tipo} ${item.nombre}`.toLowerCase();
  if (nombreLow.includes('combo')) return 'Combo teclado + mouse (caja)';
  if (nombreLow.includes('diadema') || nombreLow.includes('headset')) {
    return 'Diadema';
  }
  if (nombreLow.includes('teclado')) return 'Teclado';
  if (nombreLow.includes('mouse') || nombreLow.includes('ratón')) return 'Mouse';
  if (nombreLow.includes('base') || nombreLow.includes('dock')) {
    return 'Base para portátil';
  }
  if (nombreLow.includes('cargador') || nombreLow.includes('malet')) {
    return 'Cargador y maletín';
  }
  return tipo || item.nombre || 'Periférico';
}

function clasificarItemEnArticuloActa(
  item: ItemInventarioEntrega,
  entrega: EntregaEquipo,
  cantidadDevuelta: number,
  condicion: CondicionDevolucion
): ArticuloDevueltoActa {
  const esComputo =
    item.categoria === 'Equipo de Cómputo' ||
    item.categoria === 'Equipo de cómputo';
  if (esComputo) {
    return {
      elemento: entrega.equipoNombre || item.nombre || 'Equipo de Cómputo',
      descripcion:
        [entrega.marca, entrega.modelo].filter(Boolean).join(' ') ||
        item.nombre,
      categoria: 'Equipo de Cómputo',
      serie: item.serial || entrega.serialEquipo || '—',
      placa: item.placa || entrega.placaActivo || '—',
      marca: entrega.marca || item.nombre.split(' ')[0] || '—',
      modelo: entrega.modelo || item.nombre || '—',
      cantidad: cantidadDevuelta,
      condicion,
    };
  }

  if (esMonitorItem(item)) {
    const placaMon =
      item.placa ||
      (entrega.placaActivo ? `${entrega.placaActivo}-M` : '—');
    return {
      elemento: 'Pantalla / Monitor',
      descripcion: item.nombre,
      categoria: 'Monitor',
      marca: item.nombre.split(' ')[0] || item.nombre,
      modelo: item.nombre,
      serie: item.serial || '—',
      placa: placaMon,
      tamano: extraerTamanoMonitor(item.nombre),
      cantidad: cantidadDevuelta,
      condicion,
    };
  }

  return {
    elemento: etiquetaElementoPeriferico(item),
    descripcion: item.nombre,
    categoria:
      item.categoria === 'Red'
        ? 'Red'
        : item.categoria === 'Otro'
          ? 'Otro'
          : 'Periférico',
    serie: item.serial || '—',
    placa: item.placa,
    cantidad: cantidadDevuelta,
    condicion,
  };
}

function extraerBloqueObservacionesPorOperacion(
  observacionesDevolucion: string | undefined,
  numeroDevolucion: number,
  totalOperaciones: number
): string {
  const raw = (observacionesDevolucion || '').trim();
  if (!raw) return '';

  const bloques = raw
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  if (bloques.length === 0) return '';

  // Buscar bloque que mencione explícitamente R<N> o Devolución #N
  const regexExplicito = new RegExp(
    `(?:Devoluci[oó]n\\s*(?:parcial|total)?\\s*(?:R|#)?\\s*${numeroDevolucion}\\b|\\bR${numeroDevolucion}\\b)`,
    'i'
  );
  const explicito = bloques.find((b) => regexExplicito.test(b));
  if (explicito) {
    return limpiarEncabezadoBloqueObservacion(explicito);
  }

  if (totalOperaciones <= 1) {
    return limpiarEncabezadoBloqueObservacion(raw);
  }

  const idx = Math.min(bloques.length - 1, Math.max(0, numeroDevolucion - 1));
  return limpiarEncabezadoBloqueObservacion(bloques[idx] ?? raw);
}

function limpiarEncabezadoBloqueObservacion(bloque: string): string {
  // Quita el prefijo "[dd/mm/yyyy - Devolución...]: " dejando las líneas internas intactas
  return bloque
    .replace(/^\[[^\]]*Devoluci[oó]n[^\]]*\]:\s*/i, '')
    .replace(/^\[[^\]]*Anulaci[oó]n[^\]]*\]:\s*/i, '')
    .trim();
}

/**
 * Calcula el siguiente consecutivo de devolución (1, 2, ...) para una entrega
 * antes de confirmar una nueva operación en ModalDevolucion.
 */
export function calcularSiguienteNumeroDevolucion(
  itemsActuales?: ItemInventarioEntrega[]
): number {
  if (!itemsActuales || itemsActuales.length === 0) return 1;
  let maxNum = 0;
  let hayAlgunDevueltoPrevio = false;
  for (const it of itemsActuales) {
    if ((it.cantidadDevuelta ?? 0) > 0 || it.devuelto) {
      hayAlgunDevueltoPrevio = true;
    }
    if (typeof it.numeroDevolucion === 'number' && it.numeroDevolucion > maxNum) {
      maxNum = it.numeroDevolucion;
    }
    if (Array.isArray(it.devoluciones)) {
      for (const d of it.devoluciones) {
        if (d.numeroDevolucion > maxNum) {
          maxNum = d.numeroDevolucion;
        }
      }
    }
  }
  if (maxNum > 0) return maxNum + 1;
  return hayAlgunDevueltoPrevio ? 2 : 1;
}

/**
 * Lista todas las operaciones de devolución registradas en una entrega (R1, R2...).
 * Soporta tanto entregas con trazabilidad (ItemsInventario) como entregas antiguas sin trazabilidad.
 */
export function listarOperacionesDevolucion(
  entrega: EntregaEquipo,
  condicionPorDefecto: CondicionDevolucion = 'Buen estado'
): OperacionDevolucionResumen[] {
  const items = entrega.itemsInventario ?? [];

  if (items.length === 0) {
    // Caso 6: Entregas antiguas sin trazabilidad (ItemsInventario vacío)
    const articulosLegacy: ArticuloDevueltoActa[] = [];
    const tieneEquipo = Boolean(
      (entrega.placaActivo && entrega.placaActivo !== '—') ||
        (entrega.serialEquipo && entrega.serialEquipo !== '—') ||
        (entrega.marca && entrega.marca !== '—') ||
        (entrega.modelo && entrega.modelo !== '—')
    );

    if (tieneEquipo) {
      articulosLegacy.push({
        elemento: entrega.equipoNombre || 'Equipo de Cómputo',
        descripcion:
          [entrega.marca, entrega.modelo].filter(Boolean).join(' ') ||
          entrega.equipoNombre ||
          'Equipo de Cómputo',
        categoria: 'Equipo de Cómputo',
        serie: entrega.serialEquipo || '—',
        placa: entrega.placaActivo || '—',
        marca: entrega.marca || '—',
        modelo: entrega.modelo || '—',
        cantidad: 1,
        condicion: condicionPorDefecto,
      });
    }

    if (entrega.comboEntregado?.trim()) {
      articulosLegacy.push({
        elemento: 'Combo teclado + mouse (caja)',
        descripcion: entrega.comboEntregado.trim(),
        categoria: 'Periférico',
        serie: entrega.serieCaja || entrega.serieTeclado || '—',
        cantidad: 1,
        condicion: condicionPorDefecto,
      });
    }

    for (const p of entrega.perifericos) {
      if (
        entrega.comboEntregado?.trim() &&
        (p.categoria === 'teclado' || p.categoria === 'mouse')
      ) {
        continue;
      }
      const et =
        p.categoria === 'diadema'
          ? 'Diadema'
          : p.categoria === 'teclado'
            ? 'Teclado'
            : p.categoria === 'mouse'
              ? 'Mouse'
              : 'Base para portátil';
      articulosLegacy.push({
        elemento: et,
        descripcion: p.nombre || 'Incluido',
        categoria: 'Periférico',
        serie: p.serial || '—',
        cantidad: 1,
        condicion: condicionPorDefecto,
      });
    }

    const obsRaw = limpiarEncabezadoBloqueObservacion(
      entrega.observacionesDevolucion || ''
    );
    const meta = extraerMetadatosDeObservacionesDevolucion(obsRaw);
    const numeroActa = construirNumeroActaDevolucion(
      entrega.placaActivo,
      entrega.id,
      1
    );

    return [
      {
        numeroDevolucion: 1,
        numeroActa,
        etiqueta: `R1 (${formatearFechaColombia(entrega.fechaDevolucion)})`,
        fechaDevolucion: entrega.fechaDevolucion,
        tipoDevolucion:
          entrega.estadoEntrega === 'Devuelta parcial' ? 'Parcial' : 'Total',
        articulosDevueltos: articulosLegacy,
        articulosPendientes: [],
        motivo: meta.motivo,
        verificacionTecnica: meta.verificacionTecnica,
        observaciones: meta.observacionesLimpias,
      },
    ];
  }

  // Recolectar números de operación distintos en ItemsInventario
  const numerosSet = new Set<number>();
  for (const it of items) {
    const cantDev = it.cantidadDevuelta ?? (it.devuelto ? it.cantidad : 0);
    if (cantDev <= 0) continue;
    if (Array.isArray(it.devoluciones) && it.devoluciones.length > 0) {
      it.devoluciones.forEach((d) => numerosSet.add(d.numeroDevolucion));
    } else {
      numerosSet.add(it.numeroDevolucion ?? 1);
    }
  }

  if (numerosSet.size === 0) {
    numerosSet.add(1);
  }

  const numerosOrdenados = Array.from(numerosSet).sort((a, b) => a - b);
  const operaciones: OperacionDevolucionResumen[] = [];

  for (const numOp of numerosOrdenados) {
    const devueltosOp: ArticuloDevueltoActa[] = [];
    const pendientesHastaOp: ArticuloPendienteActa[] = [];
    let fechaOp = entrega.fechaDevolucion;

    for (const it of items) {
      let cantEnEstaOp = 0;
      let condEnEstaOp: CondicionDevolucion =
        it.condicion ?? condicionPorDefecto;
      let cantAcumuladaHastaEstaOp = 0;

      if (Array.isArray(it.devoluciones) && it.devoluciones.length > 0) {
        for (const d of it.devoluciones) {
          if (d.numeroDevolucion <= numOp) {
            cantAcumuladaHastaEstaOp += d.cantidad;
          }
          if (d.numeroDevolucion === numOp) {
            cantEnEstaOp += d.cantidad;
            condEnEstaOp = d.condicion;
            if (d.fechaDevolucion) fechaOp = d.fechaDevolucion;
          }
        }
      } else {
        const cantTotalDev =
          it.cantidadDevuelta ?? (it.devuelto ? it.cantidad : 0);
        const opItem = it.numeroDevolucion ?? 1;
        if (opItem === numOp && cantTotalDev > 0) {
          cantEnEstaOp = cantTotalDev;
          if (it.fechaDevolucion) fechaOp = it.fechaDevolucion;
        }
        if (opItem <= numOp) {
          cantAcumuladaHastaEstaOp = cantTotalDev;
        }
      }

      if (cantEnEstaOp > 0) {
        devueltosOp.push(
          clasificarItemEnArticuloActa(
            it,
            entrega,
            cantEnEstaOp,
            condEnEstaOp
          )
        );
      }

      const cantPendiente = Math.max(
        0,
        it.cantidad - cantAcumuladaHastaEstaOp
      );
      if (cantPendiente > 0) {
        pendientesHastaOp.push({
          elemento: etiquetaElementoPeriferico(it),
          descripcion: it.nombre,
          serie: it.serial || undefined,
          placa: it.placa || undefined,
          cantidadPendiente: cantPendiente,
        });
      }
    }

    const bloqueObs = extraerBloqueObservacionesPorOperacion(
      entrega.observacionesDevolucion,
      numOp,
      numerosOrdenados.length
    );
    const meta = extraerMetadatosDeObservacionesDevolucion(bloqueObs);
    const placaRef =
      entrega.placaActivo ||
      devueltosOp.find((a) => a.placa && a.placa !== '—')?.placa;
    const numeroActa = construirNumeroActaDevolucion(
      placaRef,
      entrega.id,
      numOp
    );
    const tipoDevolucion: 'Total' | 'Parcial' =
      pendientesHastaOp.length > 0 ? 'Parcial' : 'Total';

    operaciones.push({
      numeroDevolucion: numOp,
      numeroActa,
      etiqueta: `R${numOp} · ${tipoDevolucion} (${formatearFechaColombia(fechaOp)})`,
      fechaDevolucion: fechaOp,
      tipoDevolucion,
      articulosDevueltos: devueltosOp,
      articulosPendientes: pendientesHastaOp,
      motivo: meta.motivo,
      verificacionTecnica: meta.verificacionTecnica,
      observaciones: meta.observacionesLimpias,
    });
  }

  return operaciones;
}

/**
 * Construye el objeto tipado ActaDevolucionDatos para una entrega y número de operación.
 */
export function construirDatosActaDevolucionDesdeEntrega(
  entrega: EntregaEquipo,
  opciones?: {
    numeroDevolucion?: number;
    motivoOverride?: string;
    verificacionOverride?: string[];
    observacionesOverride?: string;
    condicionLegacyOverride?: CondicionDevolucion;
  }
): ActaDevolucionDatos {
  const operaciones = listarOperacionesDevolucion(
    entrega,
    opciones?.condicionLegacyOverride ?? 'Buen estado'
  );
  const op =
    (opciones?.numeroDevolucion
      ? operaciones.find(
          (o) => o.numeroDevolucion === opciones.numeroDevolucion
        )
      : undefined) ??
    operaciones[operaciones.length - 1] ??
    operaciones[0];

  const sesion = leerSesion();
  const usuarioActual =
    sesion?.usuario?.split('@')[0] ||
    sesion?.nombre ||
    entrega.devueltoPor ||
    'contoso.tic';

  const placaLimpia = (entrega.placaActivo || '')
    .trim()
    .replace(/^(sin\s+placa|s\/p|n\/a|—|-)$/i, '');
  const codigoActaEntrega = placaLimpia
    ? `ACTA-${placaLimpia.replace(/[^A-Za-z0-9-]/g, '').toUpperCase()}-R1`
    : `ACTA-${entrega.id || '0'}`;

  return {
    entregaId: entrega.id,
    codigoActaEntrega,
    fechaEntrega: entrega.fechaEntrega,
    consecutivoDevolucion: op.numeroDevolucion,
    numeroActa: op.numeroActa,
    responsable: entrega.responsable,
    cc: entrega.cedula,
    cargo: entrega.cargo,
    area: '—',
    centroOperativo: entrega.centroOperativo,
    ubicacion: entrega.ubicacion,
    correo: entrega.correo,
    telefono: entrega.celular,
    propietario: entrega.propietario,
    nombreEquipo: entrega.equipoNombre,
    placa: entrega.placaActivo,
    serial: entrega.serialEquipo,
    marca: entrega.marca,
    modelo: entrega.modelo,
    procesador: entrega.procesador,
    almacenamiento: entrega.almacenamiento,
    ram: entrega.memoriaRam,
    articulosDevueltos: op.articulosDevueltos,
    articulosPendientes: op.articulosPendientes,
    tipoDevolucion: op.tipoDevolucion,
    motivo: opciones?.motivoOverride ?? op.motivo,
    verificacionTecnica:
      opciones?.verificacionOverride ?? op.verificacionTecnica,
    observaciones: opciones?.observacionesOverride ?? op.observaciones,
    fechaHoraDevolucion: op.fechaDevolucion || entrega.fechaDevolucion,
    generadoPor: usuarioActual,
  };
}

/** Dispara una descarga directa en el navegador mediante <a download> y revoca el ObjectURL. */
export function dispararDescargaBlob(blob: Blob, nombreArchivo: string): void {
  if (typeof document === 'undefined') return;
  const url = URL.createObjectURL(blob);
  try {
    const a = document.createElement('a');
    a.href = url;
    a.download = nombreArchivo;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  } finally {
    window.setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 1500);
  }
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result || '');
      const comma = res.indexOf(',');
      resolve(comma >= 0 ? res.slice(comma + 1) : res);
    };
    reader.onerror = (err) => reject(err);
    reader.readAsDataURL(blob);
  });
}

function textoCrudoError(err: unknown): string {
  const det = extraerDetalleErrorConector(err);
  const base = `${det.codigoHttp} ${det.tipoError} ${det.mensajeUsuario}`;
  if (err instanceof Error) {
    return `${base} ${err.message}`;
  }
  if (typeof err === 'string') {
    return `${base} ${err}`;
  }
  if (typeof err === 'object' && err !== null) {
    try {
      return `${base} ${JSON.stringify(err)}`;
    } catch {
      return base;
    }
  }
  return base;
}

function detectarColumnaInexistenteEnError(
  err: unknown,
  candidatas: readonly string[]
): string[] {
  const detalle = textoCrudoError(err).toLowerCase();
  const encontradas: string[] = [];
  for (const col of candidatas) {
    if (detalle.includes(col.toLowerCase())) {
      encontradas.push(col);
    }
  }
  if (
    encontradas.length === 0 &&
    (detalle.includes('does not exist') ||
      detalle.includes('no existe') ||
      detalle.includes('invalid property') ||
      detalle.includes('column'))
  ) {
    return [...candidatas];
  }
  return encontradas;
}

/**
 * Genera el PDF del Acta de Devolución, dispara la descarga local inmediatamente
 * y de forma opcional y no bloqueante intenta registrar la copia "Generada" en SharePoint.
 */
export async function descargarActaDevolucion(
  entrega: EntregaEquipo,
  opciones?: {
    numeroDevolucion?: number;
    motivoOverride?: string;
    verificacionOverride?: string[];
    observacionesOverride?: string;
    condicionLegacyOverride?: CondicionDevolucion;
  }
): Promise<{
  nombreArchivo: string;
  numeroActa: string;
  avisosColumnasFaltantes: string[];
}> {
  const datos = construirDatosActaDevolucionDesdeEntrega(entrega, opciones);
  const { blob, nombreArchivo, numeroActa } =
    await generarActaDevolucion(datos);

  // 1. Descarga local inmediata (nunca bloqueada por SharePoint)
  dispararDescargaBlob(blob, nombreArchivo);

  const estadoActual = obtenerEstadoActaDevolucion(entrega, numeroActa).estado;
  if (estadoActual !== 'Firmada') {
    guardarRegistroLocal({
      entregaId: entrega.id,
      numeroActa,
      numeroDevolucion: datos.consecutivoDevolucion ?? 1,
      estado: 'Generada',
      nombreArchivo,
      mimeType: 'application/pdf',
      fechaActualizacion: new Date().toISOString(),
      subidoPor: datos.generadoPor,
    });
  }

  // 2. Guardado opcional en SharePoint (no bloqueante)
  const avisosColumnasFaltantes = await intentarGuardarCopiaGeneradaSharePoint(
    entrega,
    numeroActa,
    nombreArchivo,
    blob,
    estadoActual === 'Firmada'
  );

  return {
    nombreArchivo,
    numeroActa,
    avisosColumnasFaltantes,
  };
}

/**
 * Sube un archivo a Actas_Devolucion con CreateFile y, si falla, busca su Id
 * con GetFileMetadataByPath (con y sin "/" inicial) para sobrescribirlo con UpdateFile.
 */
async function subirOActualizarArchivoActasDevolucion(
  nombreArchivo: string,
  base64: string
): Promise<{ itemId?: number }> {
  const folderPath = `/${ACTAS_DEVOLUCION_LIBRARY}`;
  let errorCreacion: unknown;

  try {
    const createRes = await SharePointService.CreateFile(
      SHAREPOINT_SITE_URL,
      folderPath,
      nombreArchivo,
      base64
    );
    if (createRes.success) {
      return { itemId: createRes.data?.ItemId };
    }
    errorCreacion = createRes.error;
  } catch (err) {
    errorCreacion = err;
  }

  let existente: Awaited<
    ReturnType<typeof SharePointService.GetFileMetadataByPath>
  > | null = null;
  let errorConsulta: unknown;

  for (const ruta of [
    `/${ACTAS_DEVOLUCION_LIBRARY}/${nombreArchivo}`,
    `${ACTAS_DEVOLUCION_LIBRARY}/${nombreArchivo}`,
  ]) {
    try {
      const consulta = await SharePointService.GetFileMetadataByPath(
        SHAREPOINT_SITE_URL,
        ruta
      );
      if (consulta.success && consulta.data?.Id) {
        existente = consulta;
        break;
      }
      if (consulta.error) {
        errorConsulta = consulta.error;
      }
    } catch (err) {
      errorConsulta = err;
    }
  }

  if (!existente?.data?.Id) {
    const detalleCreacion = textoCrudoError(errorCreacion).toLowerCase();
    const faltaBiblioteca =
      detalleCreacion.includes('not found') ||
      detalleCreacion.includes('404') ||
      detalleCreacion.includes('no existe');
    if (faltaBiblioteca && errorCreacion) {
      throw errorCreacion;
    }
    const detalle = textoCrudoError(errorCreacion ?? errorConsulta).trim();
    throw new Error(
      `No se pudo crear ni localizar el archivo "${nombreArchivo}" en la biblioteca "${ACTAS_DEVOLUCION_LIBRARY}" para actualizarlo.${detalle ? ` (${detalle})` : ''}`
    );
  }

  const updateRes = await SharePointService.UpdateFile(
    SHAREPOINT_SITE_URL,
    existente.data.Id,
    base64
  );
  if (!updateRes.success) {
    throw (
      updateRes.error ??
      new Error(
        `No se pudo sobrescribir el archivo "${nombreArchivo}" en la biblioteca "${ACTAS_DEVOLUCION_LIBRARY}".`
      )
    );
  }

  return { itemId: existente.data.ItemId };
}

async function intentarGuardarCopiaGeneradaSharePoint(
  entrega: EntregaEquipo,
  numeroActa: string,
  nombreArchivo: string,
  blob: Blob,
  yaEstaFirmada: boolean
): Promise<string[]> {
  const avisos = new Set<string>();

  try {
    const base64 = await blobToBase64(blob);
    const { itemId } = await subirOActualizarArchivoActasDevolucion(
      nombreArchivo,
      base64
    );
    if (itemId) {
      await intentarActualizarMetadatosBiblioteca(
        itemId,
        {
          EntregaId: Number(entrega.id) || 0,
          NumeroActa: numeroActa,
          TipoDocumento: 'Generada',
          Placa: entrega.placaActivo || '',
          Serial: entrega.serialEquipo || '',
        },
        avisos
      );
    }
  } catch (err) {
    // Si la biblioteca Actas_Devolucion aún no existe, no bloquear la descarga local
    console.warn(
      'No se pudo guardar la copia generada del acta de devolución en SharePoint:',
      err
    );
  }

  if (!yaEstaFirmada) {
    // Verificar si ActaDevolucionEstado está en el esquema de Relacion_Entregas
    for (const col of COLUMNAS_ESQUEMA_RELACION_ENTREGAS_FALTANTES) {
      if (col === 'ActaDevolucionEstado') {
        avisos.add(avisoColumnaFaltante(col));
      }
    }
  }

  return Array.from(avisos);
}

async function intentarActualizarMetadatosBiblioteca(
  itemId: number,
  datos: {
    EntregaId: number;
    NumeroActa: string;
    TipoDocumento: 'Generada' | 'Firmada';
    Placa: string;
    Serial: string;
  },
  avisos: Set<string>
): Promise<{ exito: boolean; errorConector?: unknown }> {
  try {
    const payload: Record<string, unknown> = {
      EntregaId: datos.EntregaId,
      NumeroActa: datos.NumeroActa,
      TipoDocumento: { Value: datos.TipoDocumento },
      Placa: datos.Placa,
      Serial: datos.Serial,
    };
    const res = await SharePointService.PatchFileItem(
      SHAREPOINT_SITE_URL,
      ACTAS_DEVOLUCION_LIBRARY,
      itemId,
      payload
    );
    if (!res.success) {
      const cols = detectarColumnaInexistenteEnError(res.error, [
        'EntregaId',
        'NumeroActa',
        'TipoDocumento',
        'Placa',
        'Serial',
      ]);
      cols.forEach((c) => avisos.add(avisoColumnaFaltante(c)));
      return { exito: cols.length > 0, errorConector: res.error };
    }
    return { exito: true };
  } catch (err) {
    const cols = detectarColumnaInexistenteEnError(err, [
      'EntregaId',
      'NumeroActa',
      'TipoDocumento',
      'Placa',
      'Serial',
    ]);
    cols.forEach((c) => avisos.add(avisoColumnaFaltante(c)));
    return { exito: cols.length > 0, errorConector: err };
  }
}

export function validarArchivoActaDevolucionFirmada(file: File): {
  valido: boolean;
  extension: 'pdf' | 'jpg' | 'jpeg' | 'png';
  mimeType: string;
  mensajeError?: string;
} {
  if (file.size <= 0) {
    return {
      valido: false,
      extension: 'pdf',
      mimeType: 'application/pdf',
      mensajeError: 'El archivo seleccionado está vacío.',
    };
  }
  if (file.size > MAX_ACTA_FIRMADA_BYTES) {
    return {
      valido: false,
      extension: 'pdf',
      mimeType: 'application/pdf',
      mensajeError:
        'El archivo supera el tamaño máximo permitido de 20 MB. Comprime el documento e inténtalo de nuevo.',
    };
  }

  const nombreLow = file.name.toLowerCase().trim();
  const mimeLow = (file.type || '').toLowerCase().trim();

  if (nombreLow.endsWith('.pdf') || mimeLow === 'application/pdf') {
    return { valido: true, extension: 'pdf', mimeType: 'application/pdf' };
  }
  if (nombreLow.endsWith('.png') || mimeLow === 'image/png') {
    return { valido: true, extension: 'png', mimeType: 'image/png' };
  }
  if (
    nombreLow.endsWith('.jpg') ||
    nombreLow.endsWith('.jpeg') ||
    mimeLow === 'image/jpeg'
  ) {
    const ext = nombreLow.endsWith('.jpeg') ? 'jpeg' : 'jpg';
    return { valido: true, extension: ext, mimeType: 'image/jpeg' };
  }

  return {
    valido: false,
    extension: 'pdf',
    mimeType: 'application/pdf',
    mensajeError:
      'Formato de archivo no válido. Solo se permiten archivos PDF, JPG o PNG (máximo 20 MB).',
  };
}

/**
 * Verifica si ya existe un acta firmada para ese número de acta antes de reemplazarla.
 */
export async function verificarActaDevolucionFirmadaExistente(
  entrega: EntregaEquipo,
  numeroActa: string
): Promise<{ existe: boolean; nombreExistente?: string }> {
  const actual = obtenerEstadoActaDevolucion(entrega, numeroActa);
  if (actual.estado === 'Firmada') {
    return {
      existe: true,
      nombreExistente:
        actual.registroLocal?.nombreArchivo ||
        `Acta_Devolucion_Firmada_${numeroActa}.pdf`,
    };
  }

  const limpiar = (s: string) =>
    s.trim().replace(/[^A-Za-z0-9.-]+/g, '_');
  const candidatos = ['pdf', 'jpg', 'jpeg', 'png'].map(
    (ext) => `Acta_Devolucion_Firmada_${limpiar(numeroActa)}.${ext}`
  );

  for (const cand of candidatos) {
    try {
      const meta = await SharePointService.GetFileMetadataByPath(
        SHAREPOINT_SITE_URL,
        `/${ACTAS_DEVOLUCION_LIBRARY}/${cand}`
      );
      if (meta.success && meta.data) {
        return { existe: true, nombreExistente: cand };
      }
    } catch {
      // Continuar verificando otras extensiones
    }
  }

  return { existe: false };
}

/**
 * Sube el acta de devolución firmada a la raíz de Actas_Devolucion,
 * actualiza sus metadatos y el estado en RelacionEntregas.
 */
export async function subirActaDevolucionFirmada(
  entrega: EntregaEquipo,
  file: File,
  opciones?: {
    numeroDevolucion?: number;
    reemplazarConfirmado?: boolean;
  }
): Promise<ResultadoSubidaActaDevolucion> {
  exigirPermiso('editarEntrega');

  const validacion = validarArchivoActaDevolucionFirmada(file);
  if (!validacion.valido) {
    return {
      exito: false,
      estado: obtenerEstadoActaDevolucion(entrega).estado,
      avisosColumnasFaltantes: [],
      mensajeError: validacion.mensajeError,
    };
  }

  const numDev = opciones?.numeroDevolucion ?? 1;
  const datosActa = construirDatosActaDevolucionDesdeEntrega(entrega, {
    numeroDevolucion: numDev,
  });
  const numeroActa =
    datosActa.numeroActa ||
    construirNumeroActaDevolucion(entrega.placaActivo, entrega.id, numDev);

  if (!opciones?.reemplazarConfirmado) {
    const verif = await verificarActaDevolucionFirmadaExistente(
      entrega,
      numeroActa
    );
    if (verif.existe) {
      return {
        exito: false,
        requiereConfirmacionReemplazo: true,
        nombreExistente: verif.nombreExistente,
        estado: 'Firmada',
        avisosColumnasFaltantes: [],
      };
    }
  }

  const limpiar = (s: string) =>
    s.trim().replace(/[^A-Za-z0-9.-]+/g, '_');
  const nombreArchivo = `Acta_Devolucion_Firmada_${limpiar(numeroActa)}.${validacion.extension}`;
  const rutaServidor = `${SITE_RELATIVE_PREFIX}/${ACTAS_DEVOLUCION_LIBRARY}/${nombreArchivo}`;

  const avisosSet = new Set<string>();
  const base64 = await blobToBase64(file);

  let itemIdBiblioteca: number | undefined;
  let subidaExitosa = false;
  let errorSubida: unknown;

  try {
    const resSubida = await subirOActualizarArchivoActasDevolucion(
      nombreArchivo,
      base64
    );
    subidaExitosa = true;
    itemIdBiblioteca = resSubida.itemId;
  } catch (err) {
    errorSubida = err;
  }

  if (!subidaExitosa) {
    const detalleLow = textoCrudoError(errorSubida).toLowerCase();
    const faltaBib =
      detalleLow.includes('not found') ||
      detalleLow.includes('404') ||
      detalleLow.includes('no existe');
    if (faltaBib) {
      throw new Error(
        `No se encontró la biblioteca "${ACTAS_DEVOLUCION_LIBRARY}" en SharePoint. Créala en el sitio ContosoTIC para almacenar las actas de devolución firmadas.`
      );
    }
    throw (
      errorSubida ??
      new Error('No fue posible subir el archivo a Actas_Devolucion.')
    );
  }

  let pendienteReintentoMetadatos:
    | ContextoReintentoMetadatosDevolucion
    | undefined;

  if (typeof itemIdBiblioteca === 'number') {
    const resMeta = await intentarActualizarMetadatosBiblioteca(
      itemIdBiblioteca,
      {
        EntregaId: Number(entrega.id) || 0,
        NumeroActa: numeroActa,
        TipoDocumento: 'Firmada',
        Placa: entrega.placaActivo || '',
        Serial: entrega.serialEquipo || '',
      },
      avisosSet
    );
    if (!resMeta.exito) {
      pendienteReintentoMetadatos = {
        itemId: itemIdBiblioteca,
        entregaId: entrega.id,
        numeroActa,
        placa: entrega.placaActivo || '',
        serial: entrega.serialEquipo || '',
        rutaServidor,
      };
    }
  }

  // Actualizar RelacionEntregas si las columnas existen en el esquema
  await intentarActualizarEstadoEnRelacionEntregas(
    entrega.id,
    'Firmada',
    rutaServidor,
    avisosSet
  );

  const sesion = leerSesion();
  guardarRegistroLocal({
    entregaId: entrega.id,
    numeroActa,
    numeroDevolucion: numDev,
    estado: 'Firmada',
    nombreArchivo,
    rutaServidor,
    itemIdBiblioteca,
    mimeType: validacion.mimeType,
    fechaActualizacion: new Date().toISOString(),
    subidoPor: sesion?.nombre || sesion?.usuario || 'contoso.tic',
    pendienteMetadatos: Boolean(pendienteReintentoMetadatos),
  });

  return {
    exito: true,
    estado: 'Firmada',
    nombreArchivo,
    rutaServidor,
    avisosColumnasFaltantes: Array.from(avisosSet),
    pendienteReintentoMetadatos,
  };
}

/**
 * Reintenta actualizar los metadatos del archivo ya subido en Actas_Devolucion
 * sin volver a subir el binario.
 */
export async function reintentarMetadatosActaDevolucion(
  ctx: ContextoReintentoMetadatosDevolucion
): Promise<{ exito: boolean; avisosColumnasFaltantes: string[] }> {
  exigirPermiso('editarEntrega');
  const avisosSet = new Set<string>();
  const res = await intentarActualizarMetadatosBiblioteca(
    ctx.itemId,
    {
      EntregaId: Number(ctx.entregaId) || 0,
      NumeroActa: ctx.numeroActa,
      TipoDocumento: 'Firmada',
      Placa: ctx.placa,
      Serial: ctx.serial,
    },
    avisosSet
  );
  if (res.exito) {
    const mapa = leerRegistrosLocales();
    const existente = mapa[`${ctx.entregaId}:${ctx.numeroActa}`];
    if (existente) {
      guardarRegistroLocal({
        ...existente,
        pendienteMetadatos: false,
      });
    }
  }
  return {
    exito: res.exito,
    avisosColumnasFaltantes: Array.from(avisosSet),
  };
}

async function intentarActualizarEstadoEnRelacionEntregas(
  entregaId: string,
  estado: 'Generada' | 'Firmada',
  rutaServidor: string,
  avisos: Set<string>
): Promise<void> {
  // Si las columnas aún no existen en el esquema generado, informar sin provocar un 400 innecesario,
  // pero si el usuario ya las creó en SharePoint, intentar el update capturando cualquier 400 de columna faltante.
  try {
    const payload = {
      ActaDevolucionEstado: { Value: estado },
      ActaDevolucionUrl: rutaServidor,
    } as unknown as Parameters<typeof Relacion_EntregasService.update>[1];

    const res = await Relacion_EntregasService.update(entregaId, payload);
    if (!res.success) {
      const cols = detectarColumnaInexistenteEnError(
        res.error,
        COLUMNAS_ESQUEMA_RELACION_ENTREGAS_FALTANTES
      );
      if (cols.length > 0) {
        cols.forEach((c) => avisos.add(avisoColumnaFaltante(c)));
      } else {
        COLUMNAS_ESQUEMA_RELACION_ENTREGAS_FALTANTES.forEach((c) =>
          avisos.add(avisoColumnaFaltante(c))
        );
      }
    }
  } catch (err) {
    const cols = detectarColumnaInexistenteEnError(
      err,
      COLUMNAS_ESQUEMA_RELACION_ENTREGAS_FALTANTES
    );
    if (cols.length > 0) {
      cols.forEach((c) => avisos.add(avisoColumnaFaltante(c)));
    } else {
      COLUMNAS_ESQUEMA_RELACION_ENTREGAS_FALTANTES.forEach((c) =>
        avisos.add(avisoColumnaFaltante(c))
      );
    }
  }
}

function inferirMimePorNombre(nombreORuta: string): string {
  const low = nombreORuta.toLowerCase();
  if (low.endsWith('.png')) return 'image/png';
  if (low.endsWith('.jpg') || low.endsWith('.jpeg')) return 'image/jpeg';
  return 'application/pdf';
}

function convertirRespuestaConectorABlob(
  respuesta: unknown,
  mimeType: string
): Blob {
  if (respuesta instanceof Blob) {
    return respuesta.type === mimeType
      ? respuesta
      : new Blob([respuesta], { type: mimeType });
  }
  if (respuesta instanceof Uint8Array || respuesta instanceof ArrayBuffer) {
    return new Blob([respuesta as BlobPart], { type: mimeType });
  }
  if (ArrayBuffer.isView(respuesta)) {
    return new Blob([respuesta.buffer as BlobPart], { type: mimeType });
  }
  if (typeof respuesta === 'object' && respuesta !== null) {
    const obj = respuesta as Record<string, unknown>;
    if (obj.data instanceof Uint8Array || obj.data instanceof ArrayBuffer) {
      return new Blob([obj.data as BlobPart], { type: mimeType });
    }
    if (typeof obj.$content === 'string') {
      const limpia = obj.$content
        .replace(/^data:[^;]+;base64,/, '')
        .replace(/\s+/g, '');
      return base64ToBlob(limpia, mimeType);
    }
    if (typeof obj.body === 'string') {
      return convertirRespuestaConectorABlob(obj.body, mimeType);
    }
    if (typeof obj.content === 'string') {
      return convertirRespuestaConectorABlob(obj.content, mimeType);
    }
  }
  if (typeof respuesta === 'string') {
    const str = respuesta.trim();
    if (str.startsWith('{') && str.endsWith('}')) {
      try {
        return convertirRespuestaConectorABlob(JSON.parse(str), mimeType);
      } catch {
        // Continuar
      }
    }
    try {
      const limpia = str
        .replace(/^data:[^;]+;base64,/, '')
        .replace(/\s+/g, '');
      return base64ToBlob(limpia, mimeType);
    } catch {
      const bytes = new Uint8Array(str.length);
      for (let i = 0; i < str.length; i++) {
        bytes[i] = str.charCodeAt(i) & 0xff;
      }
      return new Blob([bytes], { type: mimeType });
    }
  }
  throw new Error('No se pudo interpretar el contenido del archivo firmado.');
}

/**
 * Descarga el acta de devolución firmada desde SharePoint mediante el conector
 * (sin navegar ni abrir download.aspx en el iframe) y dispara <a download>.
 */
export async function descargarActaDevolucionFirmada(
  entrega: EntregaEquipo,
  numeroActa?: string
): Promise<void> {
  const numActaFinal =
    numeroActa ||
    construirNumeroActaDevolucion(entrega.placaActivo, entrega.id, 1);
  const info = obtenerEstadoActaDevolucion(entrega, numActaFinal);
  const limpiar = (s: string) =>
    s.trim().replace(/[^A-Za-z0-9.-]+/g, '_');

  const candidatosRuta: { ruta: string; nombre: string }[] = [];
  if (info.url) {
    const sinPrefijoSitio = info.url.startsWith(SITE_RELATIVE_PREFIX)
      ? info.url.slice(SITE_RELATIVE_PREFIX.length)
      : info.url;
    const nombreExtraido =
      sinPrefijoSitio.split('/').filter(Boolean).pop() ||
      info.registroLocal?.nombreArchivo ||
      `Acta_Devolucion_Firmada_${limpiar(numActaFinal)}.pdf`;
    candidatosRuta.push({
      ruta: sinPrefijoSitio,
      nombre: nombreExtraido,
    });
  }

  for (const ext of ['pdf', 'jpg', 'jpeg', 'png']) {
    const nombre = `Acta_Devolucion_Firmada_${limpiar(numActaFinal)}.${ext}`;
    candidatosRuta.push({
      ruta: `/${ACTAS_DEVOLUCION_LIBRARY}/${nombre}`,
      nombre,
    });
  }

  let ultimoError: unknown;
  for (const cand of candidatosRuta) {
    try {
      const res = await SharePointService.GetFileContentByPath(
        SHAREPOINT_SITE_URL,
        cand.ruta,
        false
      );
      if (res.success && res.data !== undefined && res.data !== null) {
        const mime =
          info.registroLocal?.mimeType || inferirMimePorNombre(cand.nombre);
        const blob = convertirRespuestaConectorABlob(res.data, mime);
        dispararDescargaBlob(blob, cand.nombre);
        return;
      }
      if (res.error) ultimoError = res.error;
    } catch (err) {
      ultimoError = err;
    }
  }

  throw (
    ultimoError ??
    new Error(
      `No se encontró el archivo firmado de ${numActaFinal} en la biblioteca ${ACTAS_DEVOLUCION_LIBRARY}.`
    )
  );
}
