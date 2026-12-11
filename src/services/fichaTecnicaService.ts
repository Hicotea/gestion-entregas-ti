/**
 * Lógica de negocio y agregación para la página "Ficha técnica":
 * - Ficha técnica por equipo (buscando por placa o serial) con trazabilidad completa
 * - Ficha por persona (buscando por nombre o correo) con equipos asignados hoy e historial
 */
import { claveComparacionTexto, normalizarEspacios } from '../data/marcas';
import { esEntregaActiva } from '../data/sharepoint';
import { normalizarSerie, type ProductoStock } from '../data/stock';
import type {
  EntregaEquipo,
  EstadoActaDevolucion,
  EstadoEntrega,
  EstadoFirma,
} from '../data/types';
import {
  listarOperacionesDevolucion,
  obtenerEstadoActaDevolucion,
} from './actaDevolucionService';
import {
  coincideSerialConInventario,
  evaluarAlertasIntune,
  MENSAJE_INTUNE_NO_CONFIGURADO,
  normalizarSerialIntune,
  type AlertaIntune,
  type DispositivoIntune,
  type EstadoConfiguracionIntune,
  type ResultadoBusquedaIntune,
} from './intuneService';
import type { DetalleErrorConector } from './errorConector';

export interface OpcionBusquedaEquipo {
  clave: string;
  equipoId?: string;
  placa: string;
  serial: string;
  marca: string;
  modelo: string;
  nombreEquipo: string;
  estado: string;
  enInventario: boolean;
}

export interface OpcionBusquedaPersona {
  clave: string;
  nombre: string;
  correo: string;
  cargo: string;
  departamento: string;
  responsableEntraId?: string;
  equiposActivosCount: number;
  totalEntregas: number;
}

export interface DatosTecnicosEquipo {
  enInventario: boolean;
  idInventario?: string;
  nombreEquipo: string;
  marca: string;
  modelo: string;
  serial: string;
  placa: string;
  procesador: string;
  ram: string;
  almacenamiento: string;
  estado: string;
  propietario: string;
  condicion: string;
  categoria: string;
  tipoProducto: string;
}

export interface ResponsableActualEquipo {
  entregaId: string;
  nombre: string;
  correo: string;
  cargo: string;
  area: string;
  departamento: string;
  centroOperativo: string;
  sede: string;
  ubicacion: string;
  jefeNombre: string;
  correoJefe: string;
  responsableEntraId: string;
  responsableUPN: string;
  fechaEntrega: string;
  codigoActaEntrega: string;
  estadoFirma: EstadoFirma;
  tieneActaFirmada: boolean;
  rutaPdf: string;
  actaFirmadaRuta: string;
  entrega: EntregaEquipo;
}

export interface EventoHistorialEquipo {
  id: string;
  tipo: 'entrega' | 'devolucion' | 'anulacion';
  entregaId: string;
  responsable: string;
  correo: string;
  cargo: string;
  fecha: string;
  fechaEntrega: string;
  fechaDevolucion?: string;
  estado: EstadoEntrega;
  condicion: string;
  observaciones: string;
  equipoPlaca: string;
  equipoSerial: string;
  equipoResumen: string;
  actaEntrega: {
    disponible: boolean;
    codigoActa: string;
    estadoFirma: EstadoFirma;
    tieneFirmada: boolean;
    rutaPdf: string;
    actaFirmadaRuta: string;
    entrega: EntregaEquipo;
  };
  actaDevolucion?: {
    disponible: boolean;
    numeroActa: string;
    numeroDevolucion: number;
    estado: EstadoActaDevolucion;
    url?: string;
    entrega: EntregaEquipo;
  };
}

export interface FichaTecnicaEquipo {
  consulta: string;
  equipo: DatosTecnicosEquipo;
  productoInventario: ProductoStock | null;
  responsableActual: ResponsableActualEquipo | null;
  historial: EventoHistorialEquipo[];
  entregasRelacionadas: EntregaEquipo[];
  intune: {
    estado: EstadoConfiguracionIntune;
    dispositivo: DispositivoIntune | null;
    mensaje: string;
    errorDetalle?: DetalleErrorConector;
    alertas: AlertaIntune[];
  };
}

export interface EquipoAsignadoPersona {
  entregaId: string;
  placa: string;
  serial: string;
  nombreEquipo: string;
  marcaModelo: string;
  fechaEntrega: string;
  estadoEntrega: EstadoEntrega;
  estadoFirma: EstadoFirma;
  tieneActaFirmada: boolean;
  equipoIdInventario?: string;
  entrega: EntregaEquipo;
}

export interface FichaTecnicaPersona {
  consulta: string;
  nombre: string;
  correo: string;
  cargo: string;
  area: string;
  departamento: string;
  centroOperativo: string;
  sede: string;
  ubicacion: string;
  jefeNombre: string;
  correoJefe: string;
  responsableEntraId: string;
  responsableUPN: string;
  equiposAsignadosHoy: EquipoAsignadoPersona[];
  historial: EventoHistorialEquipo[];
}

export function normalizarIdentificadorEquipo(
  valor: string | null | undefined
): string {
  return normalizarEspacios(valor ?? '').toUpperCase();
}

export function construirCodigoActaEntrega(entrega: EntregaEquipo): string {
  const placaLimpia = (entrega.placaActivo || '')
    .trim()
    .replace(/^(sin\s+placa|s\/p|n\/a|—|-)$/i, '')
    .replace(/[^A-Za-z0-9-]/g, '')
    .toUpperCase();
  return placaLimpia
    ? `ACTA-${placaLimpia}-R1`
    : `ACTA-${entrega.id || '0'}`;
}

function timestampOrdenable(fechaTexto: string | undefined): number {
  const limpio = (fechaTexto ?? '').trim();
  if (!limpio) return 0;
  const isoDateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(limpio);
  if (isoDateOnly) {
    return Date.UTC(
      Number(isoDateOnly[1]),
      Number(isoDateOnly[2]) - 1,
      Number(isoDateOnly[3])
    );
  }
  const dmy = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/.exec(limpio);
  if (dmy) {
    return Date.UTC(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1]));
  }
  const ms = Date.parse(limpio);
  return Number.isFinite(ms) ? ms : 0;
}

function entregaCoincideConEquipo(
  entrega: EntregaEquipo,
  criterio: {
    equipoId?: string;
    serialNorm: string;
    placaNorm: string;
  }
): boolean {
  const idNorm = (criterio.equipoId ?? '').trim();
  if (idNorm && entrega.itemsInventario) {
    if (
      entrega.itemsInventario.some(
        (it) => String(it.idInventario).trim() === idNorm
      )
    ) {
      return true;
    }
  }

  if (criterio.serialNorm) {
    const serEntrega = normalizarSerialIntune(entrega.serialEquipo);
    if (serEntrega && serEntrega === criterio.serialNorm) {
      return true;
    }
    if (
      entrega.itemsInventario?.some(
        (it) =>
          Boolean(it.serial) &&
          normalizarSerialIntune(it.serial) === criterio.serialNorm
      )
    ) {
      return true;
    }
  }

  if (criterio.placaNorm) {
    const placaEntrega = normalizarIdentificadorEquipo(entrega.placaActivo);
    if (placaEntrega && placaEntrega === criterio.placaNorm) {
      return true;
    }
    if (
      entrega.itemsInventario?.some(
        (it) =>
          Boolean(it.placa) &&
          normalizarIdentificadorEquipo(it.placa) === criterio.placaNorm
      )
    ) {
      return true;
    }
  }

  return false;
}

function construirEventosDeEntrega(
  entrega: EntregaEquipo,
  equipoFiltro?: { equipoId?: string; serialNorm?: string; placaNorm?: string }
): EventoHistorialEquipo[] {
  const eventos: EventoHistorialEquipo[] = [];
  const estadoEntrega: EstadoEntrega = entrega.estadoEntrega || 'Activa';
  const codigoActa = construirCodigoActaEntrega(entrega);
  const equipoResumen =
    [entrega.marca, entrega.modelo].filter(Boolean).join(' ') ||
    entrega.equipoNombre ||
    'Equipo de cómputo';

  const actaEntregaInfo = {
    disponible: true,
    codigoActa,
    estadoFirma: entrega.estadoFirma,
    tieneFirmada: Boolean(
      entrega.tieneActaFirmada ||
        entrega.actaFirmadaRuta ||
        (entrega.adjuntos && entrega.adjuntos.length > 0) ||
        entrega.estadoFirma === 'Firmado'
    ),
    rutaPdf: entrega.rutaPdf,
    actaFirmadaRuta: entrega.actaFirmadaRuta ?? '',
    entrega,
  };

  // 1. Evento de entrega
  eventos.push({
    id: `entrega-${entrega.id}`,
    tipo: 'entrega',
    entregaId: entrega.id,
    responsable: entrega.responsable,
    correo: entrega.correo,
    cargo: entrega.cargo,
    fecha: entrega.fechaEntrega || '',
    fechaEntrega: entrega.fechaEntrega || '',
    estado: estadoEntrega,
    condicion: 'Entregado',
    observaciones: entrega.observaciones || '',
    equipoPlaca: entrega.placaActivo,
    equipoSerial: entrega.serialEquipo,
    equipoResumen,
    actaEntrega: actaEntregaInfo,
  });

  // 2. Eventos de devolución o anulación asociados a la entrega
  if (estadoEntrega === 'Anulada') {
    eventos.push({
      id: `anulacion-${entrega.id}`,
      tipo: 'anulacion',
      entregaId: entrega.id,
      responsable: entrega.responsable,
      correo: entrega.correo,
      cargo: entrega.cargo,
      fecha: entrega.fechaDevolucion || entrega.fechaEntrega || '',
      fechaEntrega: entrega.fechaEntrega || '',
      fechaDevolucion: entrega.fechaDevolucion || '',
      estado: 'Anulada',
      condicion: 'Anulada',
      observaciones: entrega.observacionesDevolucion || '',
      equipoPlaca: entrega.placaActivo,
      equipoSerial: entrega.serialEquipo,
      equipoResumen,
      actaEntrega: actaEntregaInfo,
    });
    return eventos;
  }

  if (
    estadoEntrega === 'Devuelta' ||
    estadoEntrega === 'Devuelta parcial' ||
    Boolean(entrega.fechaDevolucion)
  ) {
    const operaciones = listarOperacionesDevolucion(entrega);
    for (const op of operaciones) {
      // Si se filtra por un equipo específico y la devolución es parcial, verificar si el equipo
      // fue incluido en esa operación o si la entrega es legacy (sin itemsInventario).
      const tieneItems = (entrega.itemsInventario?.length ?? 0) > 0;
      let condicionEvento = 'Buen estado';

      if (tieneItems && equipoFiltro) {
        const artMatch = op.articulosDevueltos.find(
          (art) =>
            (equipoFiltro.serialNorm &&
              normalizarSerialIntune(art.serie) === equipoFiltro.serialNorm) ||
            (equipoFiltro.placaNorm &&
              normalizarIdentificadorEquipo(art.placa) ===
                equipoFiltro.placaNorm) ||
            art.categoria === 'Equipo de Cómputo'
        );
        if (!artMatch && op.tipoDevolucion === 'Parcial') {
          continue;
        }
        if (artMatch && artMatch.condicion !== '—') {
          condicionEvento = artMatch.condicion;
        }
      } else {
        const primerArt =
          op.articulosDevueltos.find(
            (a) => a.categoria === 'Equipo de Cómputo'
          ) ?? op.articulosDevueltos[0];
        if (primerArt && primerArt.condicion !== '—') {
          condicionEvento = primerArt.condicion;
        }
      }

      const estadoActaDev = obtenerEstadoActaDevolucion(entrega, op.numeroActa);

      eventos.push({
        id: `devolucion-${entrega.id}-R${op.numeroDevolucion}`,
        tipo: 'devolucion',
        entregaId: entrega.id,
        responsable: entrega.responsable,
        correo: entrega.correo,
        cargo: entrega.cargo,
        fecha: op.fechaDevolucion || entrega.fechaDevolucion || '',
        fechaEntrega: entrega.fechaEntrega || '',
        fechaDevolucion: op.fechaDevolucion || entrega.fechaDevolucion || '',
        estado: estadoEntrega,
        condicion: condicionEvento,
        observaciones: [
          op.motivo ? `Motivo: ${op.motivo}` : '',
          op.observaciones,
        ]
          .filter(Boolean)
          .join(' · '),
        equipoPlaca: entrega.placaActivo,
        equipoSerial: entrega.serialEquipo,
        equipoResumen,
        actaEntrega: actaEntregaInfo,
        actaDevolucion: {
          disponible: true,
          numeroActa: op.numeroActa,
          numeroDevolucion: op.numeroDevolucion,
          estado: estadoActaDev.estado,
          url: estadoActaDev.url,
          entrega,
        },
      });
    }
  }

  return eventos;
}

function ordenarEventosCronologicamente(
  eventos: EventoHistorialEquipo[]
): EventoHistorialEquipo[] {
  const pesoTipo = (tipo: EventoHistorialEquipo['tipo']): number =>
    tipo === 'entrega' ? 0 : 1;

  return [...eventos].sort((a, b) => {
    const tA = timestampOrdenable(a.fecha);
    const tB = timestampOrdenable(b.fecha);
    if (tA !== tB) return tA - tB;

    const idA = Number(a.entregaId || 0);
    const idB = Number(b.entregaId || 0);
    if (idA !== idB) return idA - idB;

    if (a.tipo !== b.tipo) return pesoTipo(a.tipo) - pesoTipo(b.tipo);

    return (
      (a.actaDevolucion?.numeroDevolucion ?? 0) -
      (b.actaDevolucion?.numeroDevolucion ?? 0)
    );
  });
}

function resolverCondicionEquipo(
  producto: ProductoStock | null,
  responsableActual: ResponsableActualEquipo | null,
  historial: EventoHistorialEquipo[]
): string {
  const estadoInv = (producto?.estado ?? '').trim().toLowerCase();
  if (estadoInv.includes('baja')) return 'Dañado / Baja';
  if (estadoInv.includes('reparac')) return 'En reparación';

  const ultimaDevolucion = [...historial]
    .reverse()
    .find((ev) => ev.tipo === 'devolucion');
  if (ultimaDevolucion && !responsableActual && ultimaDevolucion.condicion) {
    return ultimaDevolucion.condicion;
  }

  if (responsableActual || estadoInv.includes('entregad')) {
    return 'En uso · Buen estado';
  }
  return 'Buen estado';
}

/**
 * Construye el catálogo de equipos buscables por placa o serial
 * combinando Inventario_Stock y registros históricos de RelacionEntregas.
 */
export function listarEquiposParaBusqueda(
  productos: ProductoStock[],
  entregas: EntregaEquipo[]
): OpcionBusquedaEquipo[] {
  const opciones: OpcionBusquedaEquipo[] = [];
  const serialesVistos = new Set<string>();
  const placasVistas = new Set<string>();

  for (const prod of productos) {
    if (!prod.controlPorSerial && !prod.serial && !prod.placa) continue;
    const serialNorm = normalizarSerialIntune(prod.serial);
    const placaNorm = normalizarIdentificadorEquipo(prod.placa);
    if (!serialNorm && !placaNorm) continue;

    if (serialNorm) serialesVistos.add(serialNorm);
    if (placaNorm) placasVistas.add(placaNorm);

    opciones.push({
      clave: `inv-${prod.id}`,
      equipoId: prod.id,
      placa: prod.placa,
      serial: prod.serial ? normalizarSerie(prod.serial) : '',
      marca: prod.marca,
      modelo: prod.modelo,
      nombreEquipo: prod.nombreProducto || prod.titulo,
      estado: prod.estado,
      enInventario: true,
    });
  }

  for (const ent of entregas) {
    const serialNorm = normalizarSerialIntune(ent.serialEquipo);
    const placaNorm = normalizarIdentificadorEquipo(ent.placaActivo);
    if (!serialNorm && !placaNorm) continue;
    if (
      (serialNorm && serialesVistos.has(serialNorm)) ||
      (placaNorm && placasVistas.has(placaNorm))
    ) {
      continue;
    }

    if (serialNorm) serialesVistos.add(serialNorm);
    if (placaNorm) placasVistas.add(placaNorm);

    opciones.push({
      clave: `ent-${placaNorm || serialNorm}`,
      placa: ent.placaActivo,
      serial: ent.serialEquipo ? normalizarSerie(ent.serialEquipo) : '',
      marca: ent.marca,
      modelo: ent.modelo,
      nombreEquipo:
        ent.equipoNombre || [ent.marca, ent.modelo].filter(Boolean).join(' '),
      estado: esEntregaActiva(ent) ? 'Entregado' : 'Histórico',
      enInventario: false,
    });
  }

  return opciones.sort((a, b) =>
    (a.placa || a.serial).localeCompare(b.placa || b.serial, 'es', {
      sensitivity: 'base',
    })
  );
}

/**
 * Construye la ficha técnica completa de un equipo a partir de una consulta por placa o serial
 * (o ID de Inventario_Stock), incluyendo responsable actual, historial cronológico y estado de Intune.
 */
export function construirFichaEquipo(params: {
  consulta: string;
  equipoId?: string;
  productos: ProductoStock[];
  entregas: EntregaEquipo[];
  resultadoIntune?: ResultadoBusquedaIntune;
  ahora?: Date;
}): FichaTecnicaEquipo | null {
  const {
    consulta,
    equipoId,
    productos,
    entregas,
    resultadoIntune,
    ahora = new Date(),
  } = params;

  const consultaLimpia = normalizarEspacios(consulta);
  const consultaNorm = normalizarIdentificadorEquipo(consultaLimpia);
  const idBuscado = (equipoId ?? '').trim();

  if (!consultaNorm && !idBuscado && !resultadoIntune?.dispositivo) {
    return null;
  }

  // 1. Buscar equipo en Inventario_Stock
  let producto: ProductoStock | null = null;
  if (idBuscado) {
    producto =
      productos.find((p) => String(p.id).trim() === idBuscado) ?? null;
  }
  if (!producto && consultaNorm) {
    producto =
      productos.find(
        (p) =>
          normalizarIdentificadorEquipo(p.placa) === consultaNorm ||
          normalizarSerialIntune(p.serial) === consultaNorm
      ) ?? null;
  }
  if (!producto && resultadoIntune?.dispositivo?.serialNumber) {
    producto =
      productos.find((p) =>
        coincideSerialConInventario(
          resultadoIntune.dispositivo?.serialNumber,
          p.serial
        )
      ) ?? null;
  }

  // 2. Identificadores consolidados para buscar historial en RelacionEntregas
  const serialObjetivo = normalizarSerialIntune(
    producto?.serial ||
      resultadoIntune?.dispositivo?.serialNumber ||
      (consultaNorm &&
      entregas.some(
        (e) =>
          normalizarSerialIntune(e.serialEquipo) === consultaNorm ||
          e.itemsInventario?.some(
            (it) => normalizarSerialIntune(it.serial) === consultaNorm
          )
      )
        ? consultaNorm
        : '')
  );

  const placaObjetivo = normalizarIdentificadorEquipo(
    producto?.placa ||
      (consultaNorm &&
      entregas.some(
        (e) =>
          normalizarIdentificadorEquipo(e.placaActivo) === consultaNorm ||
          e.itemsInventario?.some(
            (it) => normalizarIdentificadorEquipo(it.placa) === consultaNorm
          )
      )
        ? consultaNorm
        : '')
  );

  const entregasRelacionadas = entregas.filter((ent) =>
    entregaCoincideConEquipo(ent, {
      equipoId: producto?.id || idBuscado || undefined,
      serialNorm: serialObjetivo,
      placaNorm: placaObjetivo,
    })
  );

  if (
    !producto &&
    entregasRelacionadas.length === 0 &&
    !resultadoIntune?.dispositivo
  ) {
    return null;
  }

  // Si aún faltaba el producto pero la entrega tenía serial o placa que sí existe en Inventario_Stock
  if (!producto && entregasRelacionadas.length > 0) {
    const primeraConDatos = entregasRelacionadas[0];
    const serRef = normalizarSerialIntune(primeraConDatos.serialEquipo);
    const plaRef = normalizarIdentificadorEquipo(primeraConDatos.placaActivo);
    producto =
      productos.find(
        (p) =>
          (serRef && normalizarSerialIntune(p.serial) === serRef) ||
          (plaRef && normalizarIdentificadorEquipo(p.placa) === plaRef)
      ) ?? null;
  }

  // 3. Responsable actual: la entrega activa más reciente
  const entregasActivasOrdenadas = entregasRelacionadas
    .filter(esEntregaActiva)
    .sort((a, b) => {
      const tA = timestampOrdenable(a.fechaEntrega);
      const tB = timestampOrdenable(b.fechaEntrega);
      if (tA !== tB) return tB - tA;
      return Number(b.id || 0) - Number(a.id || 0);
    });

  const entregaActiva = entregasActivasOrdenadas[0] ?? null;

  const responsableActual: ResponsableActualEquipo | null = entregaActiva
    ? {
        entregaId: entregaActiva.id,
        nombre: entregaActiva.responsable,
        correo: entregaActiva.correo || entregaActiva.correoColaborador,
        cargo: entregaActiva.cargo,
        area: entregaActiva.departamento || entregaActiva.centroOperativo,
        departamento: entregaActiva.departamento || '',
        centroOperativo: entregaActiva.centroOperativo,
        sede: entregaActiva.sede || entregaActiva.ubicacion,
        ubicacion: entregaActiva.ubicacion,
        jefeNombre: entregaActiva.jefeNombre || '',
        correoJefe: entregaActiva.correoJefe || '',
        responsableEntraId: entregaActiva.responsableEntraId || '',
        responsableUPN: entregaActiva.responsableUPN || '',
        fechaEntrega: entregaActiva.fechaEntrega,
        codigoActaEntrega: construirCodigoActaEntrega(entregaActiva),
        estadoFirma: entregaActiva.estadoFirma,
        tieneActaFirmada: Boolean(
          entregaActiva.tieneActaFirmada ||
            entregaActiva.actaFirmadaRuta ||
            entregaActiva.estadoFirma === 'Firmado'
        ),
        rutaPdf: entregaActiva.rutaPdf,
        actaFirmadaRuta: entregaActiva.actaFirmadaRuta ?? '',
        entrega: entregaActiva,
      }
    : null;

  // 4. Historial cronológico de entregas y devoluciones
  const filtroEquipo = {
    equipoId: producto?.id,
    serialNorm:
      serialObjetivo ||
      normalizarSerialIntune(entregasRelacionadas[0]?.serialEquipo),
    placaNorm:
      placaObjetivo ||
      normalizarIdentificadorEquipo(entregasRelacionadas[0]?.placaActivo),
  };

  const eventosSinOrdenar: EventoHistorialEquipo[] = [];
  for (const ent of entregasRelacionadas) {
    eventosSinOrdenar.push(...construirEventosDeEntrega(ent, filtroEquipo));
  }
  const historial = ordenarEventosCronologicamente(eventosSinOrdenar);

  // 5. Consolidar datos técnicos del equipo (priorizando Inventario_Stock)
  const ultimaEntrega = [...entregasRelacionadas].sort((a, b) => {
    const tA = timestampOrdenable(a.fechaEntrega);
    const tB = timestampOrdenable(b.fechaEntrega);
    if (tA !== tB) return tB - tA;
    return Number(b.id || 0) - Number(a.id || 0);
  })[0];

  const dispIntune = resultadoIntune?.dispositivo ?? null;

  const marca =
    producto?.marca || ultimaEntrega?.marca || dispIntune?.manufacturer || '';
  const modelo =
    producto?.modelo || ultimaEntrega?.modelo || dispIntune?.model || '';
  const serial =
    normalizarSerialIntune(
      producto?.serial ||
        ultimaEntrega?.serialEquipo ||
        dispIntune?.serialNumber
    ) || '';
  const placa =
    normalizarIdentificadorEquipo(
      producto?.placa || ultimaEntrega?.placaActivo
    ) || '';

  const equipo: DatosTecnicosEquipo = {
    enInventario: Boolean(producto),
    idInventario: producto?.id,
    nombreEquipo:
      ultimaEntrega?.equipoNombre ||
      producto?.nombreProducto ||
      dispIntune?.deviceName ||
      [marca, modelo].filter(Boolean).join(' ') ||
      placa ||
      serial,
    marca,
    modelo,
    serial,
    placa,
    procesador: producto?.procesador || ultimaEntrega?.procesador || '',
    ram: producto?.ram || ultimaEntrega?.memoriaRam || '',
    almacenamiento:
      producto?.almacenamiento || ultimaEntrega?.almacenamiento || '',
    estado:
      producto?.estado ||
      (responsableActual
        ? 'Entregado'
        : entregasRelacionadas.length > 0
          ? 'Disponible'
          : 'No registrado en inventario'),
    propietario: producto?.propietario || ultimaEntrega?.propietario || '',
    condicion: resolverCondicionEquipo(producto, responsableActual, historial),
    categoria: producto?.categoria || 'Equipo de Cómputo',
    tipoProducto: producto?.tipoProductoTexto || 'Portátil / Equipo',
  };

  // 6. Estado y alertas de Intune
  const estadoIntune: EstadoConfiguracionIntune =
    resultadoIntune?.estado ?? 'no_configurado';
  const mensajeIntune =
    resultadoIntune?.mensaje ??
    (estadoIntune === 'no_configurado' ? MENSAJE_INTUNE_NO_CONFIGURADO : '');
  const alertasIntune =
    estadoIntune === 'activo' && dispIntune
      ? evaluarAlertasIntune({
          dispositivo: dispIntune,
          entregaActiva,
          equipoEnInventario: producto,
          ahora,
        })
      : [];

  return {
    consulta: consultaLimpia || placa || serial,
    equipo,
    productoInventario: producto,
    responsableActual,
    historial,
    entregasRelacionadas,
    intune: {
      estado: estadoIntune,
      dispositivo: dispIntune,
      mensaje: mensajeIntune,
      errorDetalle: resultadoIntune?.errorDetalle,
      alertas: alertasIntune,
    },
  };
}

/**
 * Agrupa personas únicas desde RelacionEntregas para el autocompletado de "Ficha por persona".
 */
export function listarPersonasParaBusqueda(
  entregas: EntregaEquipo[]
): OpcionBusquedaPersona[] {
  const mapa = new Map<string, OpcionBusquedaPersona>();

  const ordenadasReciente = [...entregas].sort((a, b) => {
    const tA = timestampOrdenable(a.fechaEntrega);
    const tB = timestampOrdenable(b.fechaEntrega);
    if (tA !== tB) return tB - tA;
    return Number(b.id || 0) - Number(a.id || 0);
  });

  for (const ent of ordenadasReciente) {
    const entraId = (ent.responsableEntraId ?? '').trim().toLowerCase();
    const correo = (ent.correo || ent.correoColaborador || '')
      .trim()
      .toLowerCase();
    const nombreClave = claveComparacionTexto(ent.responsable);
    const clave = entraId
      ? `entra:${entraId}`
      : correo
        ? `mail:${correo}`
        : `nom:${nombreClave}`;

    if (!clave || clave === 'nom:') continue;

    const existente = mapa.get(clave);
    const activa = esEntregaActiva(ent);
    if (existente) {
      existente.totalEntregas += 1;
      if (activa) existente.equiposActivosCount += 1;
      if (!existente.correo && ent.correo) existente.correo = ent.correo;
      if (!existente.cargo && ent.cargo) existente.cargo = ent.cargo;
      if (!existente.departamento && ent.departamento) {
        existente.departamento = ent.departamento;
      }
    } else {
      mapa.set(clave, {
        clave,
        nombre: ent.responsable,
        correo: ent.correo || ent.correoColaborador || '',
        cargo: ent.cargo || '',
        departamento: ent.departamento || ent.centroOperativo || '',
        responsableEntraId: ent.responsableEntraId || undefined,
        equiposActivosCount: activa ? 1 : 0,
        totalEntregas: 1,
      });
    }
  }

  return Array.from(mapa.values()).sort((a, b) =>
    a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' })
  );
}

/**
 * Construye la ficha de una persona (buscando por nombre o correo),
 * listando todos los equipos que tiene asignados hoy y su historial cronológico.
 */
export function construirFichaPersona(params: {
  consulta: string;
  entregas: EntregaEquipo[];
  productos: ProductoStock[];
}): FichaTecnicaPersona | null {
  const { consulta, entregas, productos } = params;
  const limpia = normalizarEspacios(consulta);
  const clave = claveComparacionTexto(limpia);
  const correoNorm = limpia.toLowerCase();

  if (!clave) return null;

  // Buscar coincidencia exacta primero (por EntraId, correo o nombre), luego parcial
  const exactas = entregas.filter((e) => {
    const cCorreo = (e.correo || e.correoColaborador || '')
      .trim()
      .toLowerCase();
    const cUpn = (e.responsableUPN || '').trim().toLowerCase();
    const cEntra = (e.responsableEntraId || '').trim().toLowerCase();
    const cNombre = claveComparacionTexto(e.responsable);
    return (
      (cEntra && cEntra === correoNorm) ||
      (cCorreo && cCorreo === correoNorm) ||
      (cUpn && cUpn === correoNorm) ||
      cNombre === clave
    );
  });

  let entregasPersona = exactas;

  if (entregasPersona.length === 0) {
    const parciales = entregas.filter((e) => {
      const cCorreo = (e.correo || e.correoColaborador || '')
        .trim()
        .toLowerCase();
      const cUpn = (e.responsableUPN || '').trim().toLowerCase();
      const cNombre = claveComparacionTexto(e.responsable);
      return (
        cNombre.includes(clave) ||
        cCorreo.includes(correoNorm) ||
        cUpn.includes(correoNorm)
      );
    });
    if (parciales.length === 0) return null;

    // Agrupar alrededor de la persona principal más reciente coincidente
    const principal = [...parciales].sort(
      (a, b) =>
        timestampOrdenable(b.fechaEntrega) - timestampOrdenable(a.fechaEntrega)
    )[0];
    const pEntra = (principal.responsableEntraId || '').trim().toLowerCase();
    const pCorreo = (principal.correo || principal.correoColaborador || '')
      .trim()
      .toLowerCase();
    const pNombre = claveComparacionTexto(principal.responsable);

    entregasPersona = entregas.filter((e) => {
      const eEntra = (e.responsableEntraId || '').trim().toLowerCase();
      const eCorreo = (e.correo || e.correoColaborador || '')
        .trim()
        .toLowerCase();
      const eNombre = claveComparacionTexto(e.responsable);
      if (pEntra && eEntra) return eEntra === pEntra;
      if (pCorreo && eCorreo) return eCorreo === pCorreo;
      return eNombre === pNombre;
    });
  } else {
    // Expandir si existen entregas legadas sin EntraId pero mismo correo o nombre exacto
    const refEntra = entregasPersona
      .map((e) => (e.responsableEntraId || '').trim().toLowerCase())
      .find(Boolean);
    const refCorreo = entregasPersona
      .map((e) => (e.correo || e.correoColaborador || '').trim().toLowerCase())
      .find(Boolean);

    if (refEntra || refCorreo) {
      const ids = new Set(entregasPersona.map((e) => e.id));
      for (const e of entregas) {
        if (ids.has(e.id)) continue;
        const eEntra = (e.responsableEntraId || '').trim().toLowerCase();
        const eCorreo = (e.correo || e.correoColaborador || '')
          .trim()
          .toLowerCase();
        if (refEntra && eEntra && eEntra !== refEntra) continue;
        if (
          (refEntra && eEntra === refEntra) ||
          (refCorreo && eCorreo === refCorreo)
        ) {
          entregasPersona.push(e);
          ids.add(e.id);
        }
      }
    }
  }

  const ordenadasReciente = [...entregasPersona].sort((a, b) => {
    const tA = timestampOrdenable(a.fechaEntrega);
    const tB = timestampOrdenable(b.fechaEntrega);
    if (tA !== tB) return tB - tA;
    return Number(b.id || 0) - Number(a.id || 0);
  });

  const primera = ordenadasReciente[0];
  const buscarPrimerValor = (
    selector: (e: EntregaEquipo) => string | undefined
  ): string => {
    for (const ent of ordenadasReciente) {
      const val = (selector(ent) ?? '').trim();
      if (val) return val;
    }
    return '';
  };

  const equiposAsignadosHoy: EquipoAsignadoPersona[] = ordenadasReciente
    .filter(esEntregaActiva)
    .map((ent) => {
      const serNorm = normalizarSerialIntune(ent.serialEquipo);
      const plaNorm = normalizarIdentificadorEquipo(ent.placaActivo);
      const prod = productos.find(
        (p) =>
          (serNorm && normalizarSerialIntune(p.serial) === serNorm) ||
          (plaNorm && normalizarIdentificadorEquipo(p.placa) === plaNorm)
      );
      return {
        entregaId: ent.id,
        placa: ent.placaActivo || prod?.placa || '',
        serial: ent.serialEquipo || prod?.serial || '',
        nombreEquipo:
          ent.equipoNombre ||
          prod?.nombreProducto ||
          [ent.marca, ent.modelo].filter(Boolean).join(' ') ||
          'Equipo de cómputo',
        marcaModelo:
          [ent.marca || prod?.marca, ent.modelo || prod?.modelo]
            .filter(Boolean)
            .join(' ') || '',
        fechaEntrega: ent.fechaEntrega,
        estadoEntrega: ent.estadoEntrega || 'Activa',
        estadoFirma: ent.estadoFirma,
        tieneActaFirmada: Boolean(
          ent.tieneActaFirmada ||
            ent.actaFirmadaRuta ||
            ent.estadoFirma === 'Firmado'
        ),
        equipoIdInventario: prod?.id,
        entrega: ent,
      };
    });

  const eventos: EventoHistorialEquipo[] = [];
  for (const ent of entregasPersona) {
    eventos.push(...construirEventosDeEntrega(ent));
  }
  const historial = ordenarEventosCronologicamente(eventos);

  const departamento = buscarPrimerValor((e) => e.departamento);
  const centroOperativo = buscarPrimerValor((e) => e.centroOperativo);
  const sede = buscarPrimerValor((e) => e.sede);
  const ubicacion = buscarPrimerValor((e) => e.ubicacion);

  return {
    consulta: limpia,
    nombre: primera.responsable,
    correo: buscarPrimerValor((e) => e.correo || e.correoColaborador),
    cargo: buscarPrimerValor((e) => e.cargo),
    area: departamento || centroOperativo,
    departamento,
    centroOperativo,
    sede: sede || ubicacion,
    ubicacion,
    jefeNombre: buscarPrimerValor((e) => e.jefeNombre),
    correoJefe: buscarPrimerValor((e) => e.correoJefe),
    responsableEntraId: buscarPrimerValor((e) => e.responsableEntraId),
    responsableUPN: buscarPrimerValor((e) => e.responsableUPN),
    equiposAsignadosHoy,
    historial,
  };
}
