import { Relacion_EntregasService } from '../generated/services/Relacion_EntregasService';
import { SharePointService } from '../generated/services/SharePointService';
import type {
  Relacion_EntregasRead,
  Relacion_EntregasWrite,
} from '../generated/models/Relacion_EntregasModel';
import {
  correoValido,
  datosEntregaBloqueados,
  normalizarEstadoFirma,
  operacionDevolucionPermitida,
} from './firma';
import {
   normalizarCategoriaInventario,
  leerTexto,
  normalizarSerie,
  type ResultadoPaginado,
} from './stock';
import type {
  AsignacionCombo,
  CategoriaPeriferico,
  CondicionDevolucion,
  EntregaEquipo,
  EstadoActaDevolucion,
  EstadoEntrega,
  ItemInventarioEntrega,
  RegistroDevolucionParcialItem,
} from './types';
import {
  sincronizarCentrosOperativosConRegistros,
  sincronizarUbicacionesFisicasConRegistros,
} from './catalogosFormulario';
import {
  valorColumnaPeriferico,
  valorColumnaSerie,
  type AsignacionesEntrega,
} from './entregasStock';
import {
  ErrorConector,
  extraerDetalleErrorConector,
  sanitizarTextoSensible,
} from '../services/errorConector';

/**
 * Nombres INTERNOS de las columnas de directorio en la lista RelacionEntregas.
 * Nota: el nombre visible del correo del jefe es "JefeCorreo", pero su nombre interno es "CorreoJefe".
 */
export const COLUMNAS_DIRECTORIO_RELACION_ENTREGAS = [
  'ResponsableEntraId',
  'ResponsableUPN',
  'Departamento',
  'Sede',
  'JefeNombre',
  'CorreoJefe',
] as const;

export type PayloadEntregaSharePoint = Omit<Relacion_EntregasWrite, 'ID'>;

/**
 * Elimina cualquier clave interna `#Id` o `#Claims` antes de escribir en SharePoint.
 */
export function sanitizarPayloadSharePoint<T extends Record<string, unknown>>(
  payload: T
): T {
  const limpio: Record<string, unknown> = {};
  for (const [clave, valor] of Object.entries(payload)) {
    if (clave.endsWith('#Id') || clave.endsWith('#Claims')) {
      continue;
    }
    if (valor !== undefined) {
      limpio[clave] = valor;
    }
  }
  return limpio as T;
}

/**
 * Determina si una entrega representa un equipo actualmente activo en poder del colaborador.
 */
export function esEntregaActiva(entrega: EntregaEquipo): boolean {
  const estado = entrega.estadoEntrega || 'Activa';
  if (estado === 'Devuelta' || estado === 'Anulada') {
    return false;
  }
  if (estado === 'Devuelta parcial') {
    const equipoPrincipalItem = entrega.itemsInventario?.find(
      (it) =>
        (it.categoria === 'Equipo de Cómputo' ||
          it.categoria === 'Equipo de cómputo') &&
        it.controlPorSerial
    );
    if (equipoPrincipalItem?.devuelto) {
      return false;
    }
  }
  return true;
}

/**
 * Busca entregas activas de un colaborador por ResponsableEntraId o, si no hay coincidencia/valor, por CORREO.
 */
export function buscarEntregasActivasPorPersona(
  entregas: EntregaEquipo[],
  criterio: {
    entraId?: string;
    correo?: string;
    excluirEntregaId?: string;
  }
): EntregaEquipo[] {
  const entraIdNorm = (criterio.entraId ?? '').trim().toLowerCase();
  const correoNorm = (criterio.correo ?? '').trim().toLowerCase();
  const excluirId = (criterio.excluirEntregaId ?? '').trim();

  if (!entraIdNorm && !correoNorm) {
    return [];
  }

  const activas = entregas.filter(
    (e) =>
      esEntregaActiva(e) && (!excluirId || String(e.id).trim() !== excluirId)
  );

  const coincidenciasPorId: EntregaEquipo[] = [];
  const coincidenciasPorCorreo: EntregaEquipo[] = [];
  const idsVistos = new Set<string>();

  if (entraIdNorm) {
    for (const entrega of activas) {
      const entregaEntraId = (entrega.responsableEntraId ?? '')
        .trim()
        .toLowerCase();
      if (entregaEntraId && entregaEntraId === entraIdNorm) {
        coincidenciasPorId.push(entrega);
        idsVistos.add(entrega.id);
      }
    }
  }

  if (correoNorm) {
    for (const entrega of activas) {
      if (idsVistos.has(entrega.id)) continue;
      const entregaEntraId = (entrega.responsableEntraId ?? '')
        .trim()
        .toLowerCase();
      // Si ambos tienen EntraId distinto, no cruzar personas distintas por correo.
      if (entraIdNorm && entregaEntraId && entregaEntraId !== entraIdNorm) {
        continue;
      }
      const correoEntrega = (entrega.correo || entrega.correoColaborador || '')
        .trim()
        .toLowerCase();
      const upnEntrega = (entrega.responsableUPN || '').trim().toLowerCase();
      if (correoEntrega === correoNorm || upnEntrega === correoNorm) {
        coincidenciasPorCorreo.push(entrega);
        idsVistos.add(entrega.id);
      }
    }
  }

  return [...coincidenciasPorId, ...coincidenciasPorCorreo];
}

const SHAREPOINT_SITE_URL =
  'https://contoso.sharepoint.example.com/sites/ContosoTIC';
const ACTAS_LIBRARY_PATH = 'Actas';

const CATEGORY_DETAILS: Record<
  CategoriaPeriferico,
  { etiqueta: string; icono: string }
> = {
  diadema: { etiqueta: 'Diadema', icono: 'headphones' },
  mouse: { etiqueta: 'Mouse', icono: 'mouse' },
  teclado: { etiqueta: 'Teclado', icono: 'keyboard' },
  dock: { etiqueta: 'Base', icono: 'dock' },
};

export function operationError(error: unknown, fallback: string): Error {
  if (error instanceof ErrorConector) {
    return error;
  }
  const detalle = extraerDetalleErrorConector(error, fallback);
  if (error instanceof Error && error.message.trim()) {
    const limpio = sanitizarTextoSensible(error.message.trim());
    if (limpio && !limpio.startsWith('{')) {
      return new ErrorConector({
        ...detalle,
        mensajeUsuario: limpio,
      });
    }
  }
  return new ErrorConector(detalle);
}

/** Extrae el texto de una columna Choice de SharePoint (`{ Value: "..." }` o string). */
export function leerChoiceSharePoint(
  campo: { Value?: string } | string | null | undefined
): string {
  if (typeof campo === 'string') return campo.trim();
  if (typeof campo === 'object' && campo !== null && 'Value' in campo) {
    return typeof campo.Value === 'string' ? campo.Value.trim() : '';
  }
  return leerTexto(campo);
}

/** Devuelve el valor de texto limpio para columnas Choice de SharePoint (serializado por el servicio generado). */
export function valorChoiceSharePoint(valor: string): string {
  return valor.trim();
}

/** Construye la URL absoluta de SharePoint para abrir el PDF almacenado en RutaPDF. */
export function construirUrlRutaPdf(
  rutaPdf: string | null | undefined
): string {
  const limpia = (rutaPdf ?? '').trim();
  if (!limpia) return '';
  if (/^https?:\/\//i.test(limpia)) return limpia;
  const conSlash = limpia.startsWith('/') ? limpia : `/${limpia}`;
  const rutaCodificada = conSlash
    .split('/')
    .map((segmento) => encodeURIComponent(segmento))
    .join('/');
  if (conSlash.toLowerCase().startsWith('/sites/')) {
    const origin = new URL(SHAREPOINT_SITE_URL).origin;
    return `${origin}${rutaCodificada}`;
  }
  return `${SHAREPOINT_SITE_URL}${rutaCodificada}`;
}

function initials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0] ?? '')
      .join('')
      .toUpperCase() || 'TI'
  );
}

const REGEX_SERIE_LEGADA = /^(.*?)\s*\(S\/N:\s*(.*?)\)\s*$/i;

/**
 * Registros antiguos guardaban "Marca Modelo (S/N: XXXX)" dentro de DIADEMA, MOUSE, TECLADO o BASE.
 * Separa el nombre limpio de la serie con una expresión regular.
 */
export function separarSerieLegada(valor: string): {
  nombre: string;
  serie: string;
  legado: boolean;
} {
  const texto = valor.trim();
  const match = texto.match(REGEX_SERIE_LEGADA);
  if (!match) return { nombre: texto, serie: '', legado: false };
  return {
    nombre: (match[1] || '').trim(),
    serie: (match[2] || '').trim(),
    legado: true,
  };
}

function peripheralFromValue(
  value: string | undefined,
  category: CategoriaPeriferico,
  serieColumna: string
) {
  if (!value || value.trim().toLowerCase() === 'no incluye') return null;
  const separado = separarSerieLegada(value);
  if (!separado.nombre) return null;
  return {
    categoria: category,
    icono: CATEGORY_DETAILS[category].icono,
    nombre: separado.nombre,
    // La base no lleva serie.
    serial:
      category === 'dock' ? '' : separado.serie.toUpperCase() || serieColumna,
    legado: separado.legado,
  };
}

function formatCreatedDate(value?: string): string {
  if (!value) return '';
  const dateOnly = value.match(/^(\d{4}-\d{2}-\d{2})/);
  if (dateOnly) return dateOnly[1];
  const localizedDate = value.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  const date = localizedDate
    ? new Date(
        Number(localizedDate[3]),
        Number(localizedDate[2]) - 1,
        Number(localizedDate[1])
      )
    : new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toISOString().slice(0, 10);
}

function centroCode(value: string): string {
  if (!value.trim()) return '';
  const normalized = value.toLowerCase();
  if (normalized.includes('norte')) return 'sede-norte';
  if (normalized.includes('sur')) return 'sede-sur';
  if (normalized.includes('remoto')) return 'remoto';
  return 'sede-norte';
}

function ubicacionCode(value: string): string {
  if (!value.trim()) return '';
  const normalized = value.toLowerCase();
  if (normalized.includes('piso 3')) return 'p2';
  if (normalized.includes('piso 5')) return 'p5';
  if (normalized.includes('administrativo')) return 'admin';
  if (normalized.includes('home')) return 'home';
  if (normalized.includes('laboratorio')) return 'lab';
  return 'p4';
}

export function normalizarEstadoEntrega(valor: unknown): EstadoEntrega {
  const texto = leerChoiceSharePoint(
    valor as { Value?: string } | string | null | undefined
  ).toLowerCase();
  if (texto.includes('parcial')) return 'Devuelta parcial';
  if (texto.includes('devuelta')) return 'Devuelta';
  if (texto.includes('anulad')) return 'Anulada';
  return 'Activa';
}

function normalizarCondicionDevolucion(
  valor: unknown
): CondicionDevolucion | undefined {
  const texto = leerTexto(valor).toLowerCase();
  if (!texto) return undefined;
  if (texto.includes('reparac')) return 'En reparación';
  if (texto.includes('dañ') || texto.includes('dan') || texto.includes('baja')) {
    return 'Dañado / Baja';
  }
  return 'Buen estado';
}

export function parsearItemsInventario(raw: unknown): ItemInventarioEntrega[] {
  const texto = leerTexto(raw);
  if (!texto) return [];
  try {
    const parsed: unknown = JSON.parse(texto);
    if (!Array.isArray(parsed)) return [];
    const resultado: ItemInventarioEntrega[] = [];
    for (const elem of parsed) {
      if (typeof elem !== 'object' || elem === null) continue;
      const obj = elem as Record<string, unknown>;
      const idInventario = leerTexto(obj.idInventario);
      const nombre = leerTexto(obj.nombre);
      if (!idInventario && !nombre) continue;
      const cantidadNum = Number(obj.cantidad ?? 1);
      const cantidad =
        Number.isFinite(cantidadNum) && cantidadNum > 0
          ? Math.trunc(cantidadNum)
          : 1;
      const cantidadDevNum = Number(obj.cantidadDevuelta ?? 0);
      const cantidadDevuelta =
        Number.isFinite(cantidadDevNum) && cantidadDevNum >= 0
          ? Math.trunc(cantidadDevNum)
          : 0;
      const item: ItemInventarioEntrega = {
        idInventario,
        nombre: nombre || 'Artículo de inventario',
        categoria: normalizarCategoriaInventario(obj.categoria),
        serial: leerTexto(obj.serial),
        cantidad,
      };
      const tipoProducto = leerTexto(obj.tipoProducto);
      if (tipoProducto) item.tipoProducto = tipoProducto;
      const placa = leerTexto(obj.placa);
      if (placa) item.placa = placa;
      if (typeof obj.controlPorSerial === 'boolean') {
        item.controlPorSerial = obj.controlPorSerial;
      }
      if (obj.devuelto === true) {
        item.devuelto = true;
      }
      if (cantidadDevuelta > 0 || obj.devuelto === true) {
        item.cantidadDevuelta = cantidadDevuelta;
      }
      const condicion = normalizarCondicionDevolucion(obj.condicion);
      if (condicion) item.condicion = condicion;
      const fechaDevolucion = leerTexto(obj.fechaDevolucion);
      if (fechaDevolucion) item.fechaDevolucion = fechaDevolucion;
      const numDev = Number(obj.numeroDevolucion);
      if (Number.isFinite(numDev) && numDev >= 1) {
        item.numeroDevolucion = Math.trunc(numDev);
      }
      if (Array.isArray(obj.devoluciones)) {
        const devs: RegistroDevolucionParcialItem[] = [];
        for (const rawDev of obj.devoluciones) {
          if (!rawDev || typeof rawDev !== 'object') continue;
          const dObj = rawDev as Record<string, unknown>;
          const dNum = Number(dObj.numeroDevolucion);
          const dCant = Number(dObj.cantidad);
          const dCond =
            normalizarCondicionDevolucion(dObj.condicion) ?? 'Buen estado';
          const dFecha = leerTexto(dObj.fechaDevolucion);
          if (
            Number.isFinite(dNum) &&
            dNum >= 1 &&
            Number.isFinite(dCant) &&
            dCant >= 1
          ) {
            devs.push({
              numeroDevolucion: Math.trunc(dNum),
              cantidad: Math.trunc(dCant),
              condicion: dCond,
              fechaDevolucion: dFecha,
            });
          }
        }
        if (devs.length > 0) {
          item.devoluciones = devs;
        }
      }
      resultado.push(item);
    }
    return resultado;
  } catch {
    return [];
  }
}

export function mapDelivery(record: Relacion_EntregasRead): EntregaEquipo {
  const responsable =
    leerTexto(record.RESPONSABLE) || leerTexto(record.Title) || 'Sin responsable';
  const comboEntregado = leerTexto(record.ComboEntregado);
  const serieCaja =
    leerTexto(record.SerieCaja) || leerTexto(record.SerieCaja_);
  const serieTeclado = leerTexto(record.SerieTeclado);
  const serieMouse = leerTexto(record.SerieMouse);

  const peripheralValues = [
    peripheralFromValue(
      leerTexto(record.DIADEMA),
      'diadema',
      leerTexto(record.SerieDiadema)
    ),
    peripheralFromValue(
      leerTexto(record.MOUSE),
      'mouse',
      serieMouse
    ),
    peripheralFromValue(
      leerTexto(record.TECLADO),
      'teclado',
      serieTeclado
    ),
    peripheralFromValue(leerTexto(record.BASE), 'dock', ''),
  ].filter((item): item is NonNullable<typeof item> => item !== null);
  const equipoNombre = leerTexto(record.NOMBREEQUIPO) || 'Equipo sin nombre';

  const rawRecord = record as unknown as Record<string, unknown>;
  const hasAttachmentsFlag =
    record['{HasAttachments}'] === true ||
    rawRecord.HasAttachments === true ||
    rawRecord.Attachments === true ||
    rawRecord.HasAttachments === 'true';

  const rawAttachments = (
    Array.isArray(record['{Attachments}'])
      ? record['{Attachments}']
      : Array.isArray(rawRecord.Attachments)
        ? rawRecord.Attachments
        : Array.isArray(rawRecord.AttachmentFiles)
          ? rawRecord.AttachmentFiles
          : []
  ) as Array<{
    Id?: string;
    DisplayName?: string;
    AbsoluteUri?: string;
    Name?: string;
    FileName?: string;
    ServerRelativeUrl?: string;
  }>;

  const adjuntos = rawAttachments.map((att) => ({
    id: att.Id ? String(att.Id) : undefined,
    nombreArchivo: att.DisplayName || att.Name || att.FileName || 'Acta_Firmada.pdf',
    url: att.AbsoluteUri || att.ServerRelativeUrl,
  }));

  const actaFirmadaRuta = leerTexto(record.ActaFirmadaRuta).trim();
  const tieneActaFirmada =
    hasAttachmentsFlag || adjuntos.length > 0 || Boolean(actaFirmadaRuta);
  const rutaPdf = leerTexto(record.RutaPDF).trim();
  const estadoEnvioLeido = leerChoiceSharePoint(record.EstadoEnvio);
  const estadoFirmaLeido = leerChoiceSharePoint(record.EstadoFirma);

  // Si EstadoEnvio o RutaPDF vienen vacíos/null desde SharePoint (o EstadoEnvio es Borrador),
  // tratar siempre el acta como "Borrador" y desbloquear la edición.
  const tieneEnvioActivo =
    Boolean(rutaPdf) &&
    Boolean(estadoEnvioLeido) &&
    estadoEnvioLeido !== 'Borrador';

  const estadoEnvio = tieneEnvioActivo ? estadoEnvioLeido : 'Borrador';
  const estadoFirma = tieneEnvioActivo
    ? normalizarEstadoFirma(
        estadoFirmaLeido && estadoFirmaLeido !== 'Borrador'
          ? estadoFirmaLeido
          : estadoEnvioLeido
      )
    : 'Borrador';
  const fechaEnvioFirma = tieneEnvioActivo
    ? leerTexto(record.FechaEnvioFirma) ||
      leerTexto(record.Modified) ||
      leerTexto(record.FECHA_ENTREGA)
    : '';

  return {
    id: String(record.ID ?? ''),
    iniciales: initials(responsable),
    avatarBgClass: 'bg-primary-container',
    avatarTextClass: 'text-on-primary',
    responsable,
    contrasena: leerTexto(record.Contrase_x00f1_a),
    cedula: leerTexto(record.CC),
    cargo: leerTexto(record.CARGO),
    correo: leerTexto(record.CORREO),
    celular: leerTexto(record.CONTACTO),
    centroOperativo: leerTexto(record.CENTRO_OPERATIVO),
    centroCodigo: centroCode(leerTexto(record.CENTRO_OPERATIVO)),
    centroIcono: 'location_city',
    ubicacion: leerTexto(record.UBICACION),
    ubicacionCodigo: ubicacionCode(leerTexto(record.UBICACION)),
    ubicacionIcono: 'meeting_room',
    equipoNombre,
    equipoIcono: 'laptop_windows',
    placaActivo: leerTexto(record.PLACA),
    serialEquipo: leerTexto(record.SERIAL),
    marcaModeloDetalle: [leerTexto(record.MARCA), leerTexto(record.MODELO)]
      .filter(Boolean)
      .join(' '),
    marca: leerTexto(record.MARCA),
    modelo: leerTexto(record.MODELO),
    propietario: leerTexto(record.PROPIETARIO),
    adquisicionIcono: 'apartment',
    procesador: leerTexto(record.PROCESADOR),
    memoriaRam: leerTexto(record.RAM),
    almacenamiento: leerTexto(record.ALMACENAMIENTO),
    perifericos: peripheralValues,
    fechaEntrega: formatCreatedDate(leerTexto(record.FECHA_ENTREGA)),
    observaciones: leerTexto(record.OBSERVACIONES),
    estadoEnvio,
    estadoFirma,
    correoColaborador:
      leerTexto(record.CorreoColaborador) || leerTexto(record.CORREO),
    rutaPdf,
    generadoPor: leerTexto(record.GeneradoPor),
    fechaEnvioFirma,
    fechaFirma: leerTexto(record.FechaFirma),
    firmadoPor: leerTexto(record.FirmadoPor),
    comentarioFirma: leerTexto(record.ComentarioFirma),
    comboEntregado,
    serieCaja,
    serieTeclado,
    serieMouse,
    tieneActaFirmada,
    actaFirmadaRuta,
    adjuntos,
    itemsInventario: parsearItemsInventario(record.ItemsInventario),
    estadoEntrega: normalizarEstadoEntrega(record.EstadoEntrega),
    fechaDevolucion: leerTexto(record.FechaDevolucion),
    observacionesDevolucion: leerTexto(record.ObservacionesDevolucion),
    devueltoPor: leerTexto(record.DevueltoPor),
    actaDevolucionEstado: normalizarEstadoActaDevolucion(
      record.ActaDevolucionEstado
    ),
    actaDevolucionUrl: leerTexto(rawRecord.ActaDevolucionUrl) || undefined,
    responsableEntraId: leerTexto(record.ResponsableEntraId) || undefined,
    responsableUPN: leerTexto(record.ResponsableUPN) || undefined,
    departamento: leerTexto(record.Departamento) || undefined,
    sede: leerTexto(record.Sede) || undefined,
    jefeNombre: leerTexto(record.JefeNombre) || undefined,
    correoJefe: leerTexto(record.CorreoJefe) || undefined,
  };
}

function normalizarEstadoActaDevolucion(
  valor: unknown
): EstadoActaDevolucion | undefined {
  const txt = leerChoiceSharePoint(
    valor as string | { Value?: string } | null | undefined
  )
    .trim()
    .toLowerCase();
  if (txt === 'firmada') return 'Firmada';
  if (txt === 'generada') return 'Generada';
  if (txt === 'pendiente') return 'Pendiente';
  return undefined;
}

/**
 * Mapea los datos de una entrega al payload de escritura para SharePoint (Relacion_Entregas).
 * En modo combo:
 * - ComboEntregado = "Marca Modelo"
 * - SerieCaja = serie de la caja
 * - SerieTeclado = serie del teclado
 * - SerieMouse = serie del mouse
 * - TECLADO = "Marca Modelo (combo)"
 * - MOUSE = "Marca Modelo (combo)"
 */
export function construirPayloadEntrega(
  delivery: EntregaEquipo,
  asignaciones?: AsignacionesEntrega,
  combo?: AsignacionCombo | null
): PayloadEntregaSharePoint {
  const tieneCombo = Boolean(
    (combo && (combo.nombre?.trim() || combo.productoId)) ||
      (delivery.comboEntregado && delivery.comboEntregado.trim())
  );

  const nombreCombo = (
    combo?.nombre?.trim() ||
    delivery.comboEntregado?.trim() ||
    ''
  );

  const serieCaja = normalizarSerie(
    combo?.serieCaja ?? delivery.serieCaja ?? ''
  );
  const perifPorCategoria = (cat: CategoriaPeriferico) =>
    delivery.perifericos?.find((p) => p.categoria === cat);

  const serieTeclado = normalizarSerie(
    combo?.serieTeclado ??
      delivery.serieTeclado ??
      (valorColumnaSerie(asignaciones?.teclado) ||
        perifPorCategoria('teclado')?.serial ||
        '')
  );
  const serieMouse = normalizarSerie(
    combo?.serieMouse ??
      delivery.serieMouse ??
      (valorColumnaSerie(asignaciones?.mouse) ||
        perifPorCategoria('mouse')?.serial ||
        '')
  );
  const serieDiadema =
    valorColumnaSerie(asignaciones?.diadema) ||
    normalizarSerie(perifPorCategoria('diadema')?.serial || '');

  const resolverNombrePerif = (
    cat: CategoriaPeriferico,
    asigValor: string
  ): string => {
    if (asigValor && asigValor !== 'No incluye') return asigValor;
    const perif = perifPorCategoria(cat);
    return perif?.nombre?.trim() ? perif.nombre.trim() : 'No incluye';
  };

  const tecladoValor = tieneCombo
    ? `${nombreCombo} (combo)`
    : resolverNombrePerif('teclado', valorColumnaPeriferico(asignaciones?.teclado));
  const mouseValor = tieneCombo
    ? `${nombreCombo} (combo)`
    : resolverNombrePerif('mouse', valorColumnaPeriferico(asignaciones?.mouse));
  const diademaValor = resolverNombrePerif(
    'diadema',
    valorColumnaPeriferico(asignaciones?.diadema)
  );
  const baseValor = resolverNombrePerif(
    'dock',
    valorColumnaPeriferico(asignaciones?.dock)
  );

  const estadoFirmaValor = delivery.estadoFirma || 'Borrador';
  const estadoEnvioCandidato = delivery.estadoEnvio?.trim() || estadoFirmaValor;
  const estadoEnvioValor =
    estadoEnvioCandidato === 'Pendiente' || estadoEnvioCandidato === 'Enviado'
      ? estadoEnvioCandidato
      : 'Borrador';

  const payload: PayloadEntregaSharePoint = {
    Title: `${delivery.responsable} - ${delivery.placaActivo}`,
    EstadoEnvio: valorChoiceSharePoint(estadoEnvioValor),
    EstadoFirma: valorChoiceSharePoint(estadoFirmaValor),
    CorreoColaborador:
      delivery.correoColaborador?.trim() || delivery.correo.trim(),
    RESPONSABLE: delivery.responsable,
    CORREO: delivery.correo,
    Contrase_x00f1_a: delivery.contrasena,
    CARGO: delivery.cargo,
    CC: delivery.cedula,
    CENTRO_OPERATIVO: delivery.centroOperativo,
    UBICACION: delivery.ubicacion,
    CONTACTO: delivery.celular,
    ResponsableEntraId: delivery.responsableEntraId?.trim() ?? '',
    ResponsableUPN: delivery.responsableUPN?.trim() ?? '',
    Departamento: delivery.departamento?.trim() ?? '',
    Sede: delivery.sede?.trim() ?? '',
    JefeNombre: delivery.jefeNombre?.trim() ?? '',
    CorreoJefe: delivery.correoJefe?.trim() ?? '',
    PLACA: delivery.placaActivo,
    NOMBREEQUIPO: delivery.equipoNombre,
    MARCA: delivery.marca,
    MODELO: delivery.modelo,
    SERIAL: delivery.serialEquipo,
    PROCESADOR: delivery.procesador,
    ALMACENAMIENTO: delivery.almacenamiento,
    RAM: delivery.memoriaRam,
    FECHA_ENTREGA: delivery.fechaEntrega,
    OBSERVACIONES: delivery.observaciones,
    PROPIETARIO: delivery.propietario,
    DIADEMA: diademaValor,
    MOUSE: mouseValor,
    TECLADO: tecladoValor,
    BASE: baseValor,
    SerieDiadema: serieDiadema,
    SerieMouse: serieMouse,
    SerieTeclado: serieTeclado,
    ComboEntregado: tieneCombo ? nombreCombo : '',
    SerieCaja: tieneCombo ? serieCaja : '',
    SerieCaja_: tieneCombo ? serieCaja : '',
    ItemsInventario: JSON.stringify(delivery.itemsInventario ?? []),
    EstadoEntrega: valorChoiceSharePoint(delivery.estadoEntrega || 'Activa'),
  };

  if (delivery.fechaDevolucion) {
    payload.FechaDevolucion = delivery.fechaDevolucion;
  }
  if (delivery.observacionesDevolucion !== undefined) {
    payload.ObservacionesDevolucion = delivery.observacionesDevolucion;
  }
  if (delivery.devueltoPor !== undefined) {
    payload.DevueltoPor = delivery.devueltoPor;
  }

  return sanitizarPayloadSharePoint(payload as Record<string, unknown>) as PayloadEntregaSharePoint;
}

/**
 * Registra una nueva entrega en SharePoint sin enviar claves `#Id` ni `#Claims`.
 */
export async function crearEntregaSharePoint(
  payload: PayloadEntregaSharePoint
): Promise<Relacion_EntregasRead> {
  const payloadLimpio = sanitizarPayloadSharePoint(
    payload as Record<string, unknown>
  ) as PayloadEntregaSharePoint;

  try {
    const result = await Relacion_EntregasService.create(payloadLimpio);
    if (!result.success || !result.data) {
      throw operationError(
        result.error,
        'No se pudo registrar la entrega en SharePoint.'
      );
    }
    return result.data;
  } catch (error) {
    throw operationError(
      error,
      'No se pudo registrar la entrega en SharePoint.'
    );
  }
}

/**
 * Campos exclusivos de operaciones de devolución que SÍ pueden actualizarse
 * aun cuando los datos de la entrega estén bloqueados por tener acta firmada.
 */
export const CAMPOS_PERMITIDOS_DEVOLUCION: ReadonlySet<string> = new Set([
  'ItemsInventario',
  'EstadoEntrega',
  'FechaDevolucion',
  'DevueltoPor',
  'ObservacionesDevolucion',
  'ActaDevolucionEstado',
  'ActaDevolucionUrl',
]);

/**
 * Devuelve la lista de campos en un payload que pertenecen a los datos propios de la entrega
 * (colaborador, equipo, periféricos o acta de entrega) y por tanto NO son campos de devolución.
 */
export function obtenerCamposDatosEntregaEnPayload(
  payload: Record<string, unknown>
): string[] {
  return Object.keys(payload).filter(
    (k) => payload[k] !== undefined && !CAMPOS_PERMITIDOS_DEVOLUCION.has(k)
  );
}

/**
 * Valida en la capa de servicio si una operación sobre una entrega está permitida:
 * - Si la entrega tiene datos bloqueados (acta firmada / enviada), RECHAZA cualquier edición
 *   de datos de la entrega (RESPONSABLE, CC, CARGO, MARCA, MODELO, SERIAL, PLACA, etc.).
 * - Si el payload contiene únicamente campos de devolución, lo PERMITE siempre que
 *   EstadoEntrega actual no sea ya "Devuelta" ni "Anulada".
 */
export function validarOperacionSobreEntrega(
  entregaActual: Pick<
    EntregaEquipo,
    | 'estadoFirma'
    | 'tieneActaFirmada'
    | 'actaFirmadaRuta'
    | 'adjuntos'
    | 'estadoEntrega'
  >,
  payload: Record<string, unknown>
): { permitida: boolean; esDevolucion: boolean; motivoRechazo?: string } {
  const camposDatos = obtenerCamposDatosEntregaEnPayload(payload);
  const esDevolucion =
    camposDatos.length === 0 && Object.keys(payload).length > 0;

  if (!esDevolucion) {
    if (datosEntregaBloqueados(entregaActual)) {
      return {
        permitida: false,
        esDevolucion: false,
        motivoRechazo:
          'Los datos de esta entrega están bloqueados porque ya cuenta con acta de entrega firmada (o en proceso de firma) y no pueden editarse ni reemplazarse.',
      };
    }
    return { permitida: true, esDevolucion: false };
  }

  if (!operacionDevolucionPermitida(entregaActual)) {
    return {
      permitida: false,
      esDevolucion: true,
      motivoRechazo: `No se puede registrar una nueva devolución porque la entrega ya se encuentra en estado "${entregaActual.estadoEntrega}".`,
    };
  }

  return { permitida: true, esDevolucion: true };
}

export interface PayloadDevolucionSharePoint {
  ItemsInventario: string;
  EstadoEntrega: string;
  FechaDevolucion: string;
  DevueltoPor: string;
  ObservacionesDevolucion: string;
}

/**
 * Diagnostica qué permiso de SharePoint falta cuando el conector rechaza la escritura
 * de los campos de devolución en un elemento de Relacion-Entregas.
 */
export function diagnosticarPermisoFaltanteDevolucion(error: unknown): string {
  const msg =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : JSON.stringify(error ?? '');
  const low = msg.toLowerCase();
  if (low.includes('401') || low.includes('unauthorized')) {
    return 'Falta sesión o token activo del conector de SharePoint Online (permiso de autenticación en el sitio ContosoTIC).';
  }
  if (
    low.includes('403') ||
    low.includes('forbidden') ||
    low.includes('access denied') ||
    low.includes('acceso denegado')
  ) {
    return 'Falta el permiso de Edición ("Colaborar" / "Editar elementos" - Contribute/Edit) sobre el elemento en la lista Relacion-Entregas de SharePoint (posible bloqueo de permisos a nivel de elemento al firmar el acta).';
  }
  return 'Verifica que el usuario tenga permiso "Colaborar" (Editar elementos) en la lista Relacion-Entregas y que el elemento no tenga herencia de permisos cortada en solo lectura en SharePoint.';
}

/**
 * Actualiza una entrega existente en SharePoint aplicando la regla de bloqueo en el servicio:
 * las ediciones de datos de una entrega bloqueada son rechazadas; las devoluciones son aceptadas.
 */
export async function actualizarEntregaSharePoint(
  id: string | number,
  payload: Partial<PayloadEntregaSharePoint>,
  entregaActual?: Pick<
    EntregaEquipo,
    | 'estadoFirma'
    | 'tieneActaFirmada'
    | 'actaFirmadaRuta'
    | 'adjuntos'
    | 'estadoEntrega'
  >
): Promise<Relacion_EntregasRead> {
  const payloadLimpio = sanitizarPayloadSharePoint(
    payload as Record<string, unknown>
  ) as Partial<PayloadEntregaSharePoint>;
  const payloadRecord = payloadLimpio as Record<string, unknown>;
  const camposDatos = obtenerCamposDatosEntregaEnPayload(payloadRecord);

  // Si intenta modificar campos de datos de la entrega, verificar bloqueo en el servicio
  if (camposDatos.length > 0) {
    let estadoParaValidar = entregaActual;
    if (!estadoParaValidar) {
      const actualRes = await Relacion_EntregasService.get(String(id));
      if (actualRes.success && actualRes.data) {
        estadoParaValidar = mapDelivery(actualRes.data);
      }
    }
    if (estadoParaValidar) {
      const val = validarOperacionSobreEntrega(
        estadoParaValidar,
        payloadRecord
      );
      if (!val.permitida) {
        throw new Error(val.motivoRechazo);
      }
    }
  }

  try {
    const result = await Relacion_EntregasService.update(
      String(id),
      payloadLimpio
    );
    if (!result.success || !result.data) {
      throw operationError(
        result.error,
        'No se pudo actualizar la entrega en SharePoint.'
      );
    }
    return result.data;
  } catch (error) {
    throw operationError(
      error,
      'No se pudo actualizar la entrega en SharePoint.'
    );
  }
}

/**
 * Registra exclusivamente los campos de devolución en Relacion-Entregas.
 * Garantiza que NUNCA se escriban ni modifiquen campos de datos de la entrega
 * (RESPONSABLE, CC, CARGO, MARCA, MODELO, SERIAL, PLACA, ActaFirmadaRuta, EstadoFirma, etc.)
 * y permite devolver entregas que ya tienen acta de entrega firmada.
 */
export async function registrarDevolucionSharePoint(
  id: string | number,
  payloadDevolucion: PayloadDevolucionSharePoint,
  entregaActual?: Pick<
    EntregaEquipo,
    | 'estadoFirma'
    | 'tieneActaFirmada'
    | 'actaFirmadaRuta'
    | 'adjuntos'
    | 'estadoEntrega'
  >
): Promise<Relacion_EntregasRead> {
  const payloadLimpio: Partial<Omit<Relacion_EntregasWrite, 'ID'>> = {
    ItemsInventario: payloadDevolucion.ItemsInventario,
    EstadoEntrega: payloadDevolucion.EstadoEntrega,
    FechaDevolucion: payloadDevolucion.FechaDevolucion,
    DevueltoPor: payloadDevolucion.DevueltoPor,
    ObservacionesDevolucion: payloadDevolucion.ObservacionesDevolucion,
  };

  const camposNoPermitidos = obtenerCamposDatosEntregaEnPayload(
    payloadDevolucion as unknown as Record<string, unknown>
  );
  if (camposNoPermitidos.length > 0) {
    throw new Error(
      `Operación rechazada: la devolución no puede modificar campos de datos de la entrega (${camposNoPermitidos.join(', ')}).`
    );
  }

  if (entregaActual) {
    const val = validarOperacionSobreEntrega(
      entregaActual,
      payloadLimpio as Record<string, unknown>
    );
    if (!val.permitida) {
      throw new Error(val.motivoRechazo);
    }
  }

  const result = await Relacion_EntregasService.update(
    String(id),
    payloadLimpio
  );
  if (result.success && result.data) {
    return result.data;
  }
  const permisoHint = diagnosticarPermisoFaltanteDevolucion(result.error);
  throw operationError(
    result.error,
    `No pudimos registrar la devolución en esta entrega. ${permisoHint}`
  );
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(
      ...bytes.subarray(offset, offset + chunkSize)
    );
  }
  return btoa(binary);
}

/** Nombre seguro del PDF a partir del código del acta (por ejemplo ACTA-AF123-R1.pdf). */
export function nombreArchivoActaFirma(codigoActa: string): string {
  const limpio = (codigoActa || 'ACTA-SINCODIGO')
    .trim()
    // eslint-disable-next-line no-control-regex
    .replace(/[\\/:*?"<>|\u0000-\u001F]/g, '-')
    .replace(/\s+/g, '_');
  return /\.pdf$/i.test(limpio) ? limpio : `${limpio}.pdf`;
}

export interface ResultadoEnvioActa {
  rutaPdf: string;
  entrega: EntregaEquipo;
}

interface EnvioActaParaFirmaParams {
  id: string | number;
  codigoActa: string;
  pdf: Uint8Array;
  generadoPor: string;
  correoColaborador: string;
}

/**
 * Genera el envío a firma: sube el PDF a la biblioteca Actas y solo después
 * guarda la ruta y los datos de envío. El EstadoFirma se actualiza al final.
 */
export async function enviarActaParaFirma({
  id,
  codigoActa,
  pdf,
  generadoPor,
  correoColaborador,
}: EnvioActaParaFirmaParams): Promise<ResultadoEnvioActa> {
  const itemId = Number(id);
  if (!Number.isSafeInteger(itemId) || itemId < 1) {
    throw new Error('El ID de la entrega no es válido para enviar el acta.');
  }

  const correo = correoColaborador.trim();
  if (!correo || !correoValido(correo)) {
    throw new Error(
      'El correo del colaborador no está registrado o no es válido. Actualice el correo de la entrega antes de enviar el acta.'
    );
  }

  const nombreArchivo = nombreArchivoActaFirma(codigoActa);
  const rutaPdf = `/${ACTAS_LIBRARY_PATH}/${nombreArchivo}`;
  const contenido = bytesToBase64(pdf);

  let subido = false;
  let errorCreacion: unknown;

  try {
    const creacion = await SharePointService.CreateFile(
      SHAREPOINT_SITE_URL,
      ACTAS_LIBRARY_PATH,
      nombreArchivo,
      contenido
    );
    if (creacion.success) {
      subido = true;
    } else {
      errorCreacion = creacion.error;
    }
  } catch (error) {
    errorCreacion = error;
  }

  if (!subido) {
    let existente: Awaited<
      ReturnType<typeof SharePointService.GetFileMetadataByPath>
    > | null = null;
    for (const ruta of [
      `/${ACTAS_LIBRARY_PATH}/${nombreArchivo}`,
      `${ACTAS_LIBRARY_PATH}/${nombreArchivo}`,
    ]) {
      const consulta = await SharePointService.GetFileMetadataByPath(
        SHAREPOINT_SITE_URL,
        ruta
      );
      if (consulta.success && consulta.data?.Id) {
        existente = consulta;
        break;
      }
    }
    if (!existente?.data?.Id) {
      throw operationError(
        errorCreacion,
        'No se pudo cargar el PDF en la biblioteca Actas.'
      );
    }
    const actualizacion = await SharePointService.UpdateFile(
      SHAREPOINT_SITE_URL,
      existente.data.Id,
      contenido
    );
    if (!actualizacion.success) {
      throw operationError(
        actualizacion.error,
        'No se pudo sobrescribir el PDF existente en la biblioteca Actas.'
      );
    }
  }

  const fechaEnvio = new Date().toISOString();
  const datosResult = await Relacion_EntregasService.update(String(itemId), {
    RutaPDF: rutaPdf,
    GeneradoPor: generadoPor,
    FechaEnvioFirma: fechaEnvio,
    CorreoColaborador: correo,
  });
  if (!datosResult.success || !datosResult.data) {
    throw operationError(
      datosResult.error,
      'El PDF se cargó, pero no se pudieron guardar los datos del acta en SharePoint.'
    );
  }

  // El estado se guarda al final: si algo falla antes, el acta sigue siendo editable.
  const estadoResult = await Relacion_EntregasService.update(String(itemId), {
    EstadoEnvio: valorChoiceSharePoint('Pendiente'),
    EstadoFirma: valorChoiceSharePoint('Pendiente'),
  });
  if (!estadoResult.success || !estadoResult.data) {
    throw operationError(
      estadoResult.error,
      'El PDF y los datos del acta se guardaron, pero no se pudo marcar como pendiente de firma. Intente enviarla nuevamente.'
    );
  }

  return {
    rutaPdf,
    entrega: {
      ...mapDelivery(estadoResult.data),
      id: String(itemId),
      estadoEnvio: 'Pendiente',
      estadoFirma: 'Pendiente',
      correoColaborador: correo,
      rutaPdf,
      generadoPor,
      fechaEnvioFirma: fechaEnvio,
    },
  };
}

/**
 * Consulta una entrega individual directamente en SharePoint sin usar caché.
 */
export async function obtenerEntregaSharePoint(
  id: string | number
): Promise<EntregaEquipo> {
  const result = await Relacion_EntregasService.get(String(id));
  if (!result.success || !result.data) {
    throw operationError(
      result.error,
      'No se pudo consultar la entrega en SharePoint.'
    );
  }
  return mapDelivery(result.data);
}

/**
 * Elimina una entrega en SharePoint.
 */
export async function eliminarEntregaSharePoint(
  id: string | number
): Promise<void> {
  const result = await Relacion_EntregasService.delete(String(id));
  if (!result.success) {
    throw operationError(result.error, 'No se pudo eliminar la entrega.');
  }
}

export interface OpcionesConsultaEntregas {
  select?: string[];
  filter?: string;
  orderBy?: string[];
}

export async function getAllDeliveriesPaginado(
  opciones?: OpcionesConsultaEntregas
): Promise<ResultadoPaginado<EntregaEquipo>> {
  const rows: Relacion_EntregasRead[] = [];
  let skipToken: string | undefined;
  let paginas = 0;
  const MAX_PAGINAS = 50;

  try {
    do {
      const result = await Relacion_EntregasService.getAll({
        maxPageSize: 500,
        ...(opciones?.select ? { select: opciones.select } : {}),
        ...(opciones?.filter ? { filter: opciones.filter } : {}),
        ...(opciones?.orderBy ? { orderBy: opciones.orderBy } : {}),
        ...(skipToken ? { skipToken } : {}),
      });
      if (!result.success) {
        if (rows.length > 0) {
          const itemsParciales = rows.map(mapDelivery);
          sincronizarCentrosOperativosConRegistros(
            itemsParciales.map((e) => e.centroOperativo)
          );
          sincronizarUbicacionesFisicasConRegistros(
            itemsParciales.map((e) => e.ubicacion)
          );
          return {
            items: itemsParciales,
            parcial: true,
            advertencia:
              'Resultado parcial: no se pudieron recuperar todas las páginas de Relacion_Entregas.',
          };
        }
        throw operationError(result.error, 'No se pudieron cargar las entregas.');
      }
      rows.push(...(result.data ?? []));
      skipToken = result.skipToken;
      paginas += 1;
    } while (skipToken && paginas < MAX_PAGINAS);
  } catch (err) {
    if (rows.length > 0) {
      const itemsParciales = rows.map(mapDelivery);
      sincronizarCentrosOperativosConRegistros(
        itemsParciales.map((e) => e.centroOperativo)
      );
      sincronizarUbicacionesFisicasConRegistros(
        itemsParciales.map((e) => e.ubicacion)
      );
      return {
        items: itemsParciales,
        parcial: true,
        advertencia:
          'Resultado parcial: se interrumpió la carga de páginas adicionales de entregas.',
      };
    }
    throw operationError(err, 'No se pudieron cargar las entregas.');
  }

  const items = rows.map(mapDelivery);
  sincronizarCentrosOperativosConRegistros(items.map((e) => e.centroOperativo));
  sincronizarUbicacionesFisicasConRegistros(items.map((e) => e.ubicacion));
  const parcial = Boolean(skipToken);
  return {
    items,
    parcial,
    advertencia: parcial
      ? 'Resultado parcial: existen más entregas en SharePoint de las mostradas.'
      : undefined,
  };
}

export async function getAllDeliveries(): Promise<EntregaEquipo[]> {
  const res = await getAllDeliveriesPaginado();
  return res.items;
}
