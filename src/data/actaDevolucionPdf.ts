/**
 * Generador nativo de Acta de Devolución en PDF (tamaño Carta) usando pdf-lib.
 * Formato corporativo del Acta de Devolución — Contoso TIC.
 */
import { PDFDocument, StandardFonts } from 'pdf-lib';
import type { PDFImage, PDFPage } from 'pdf-lib';
import logoMonogramaAsset from '../assets/logo-contoso.png?inline';
import logoCompletoAsset from '../assets/logo-contoso-completo.png?inline';
import { LOGO_CONTOSO_DATA_URI } from './logoContoso';
import {
  FIRMA_RESPONSABLE_TIC_DATA_URI,
  RESPONSABLE_TIC_CARGO,
  RESPONSABLE_TIC_NOMBRE,
} from './firmaResponsableTic';
import {
  C,
  Lienzo,
  PH,
  PW,
  cargarBytesPng,
  dibujarCajaDeclaracion,
  dibujarCajaObservaciones,
  dibujarCajasFirmas,
  mm,
  rectRedondeado,
} from './actaPdfComun';
import type { CondicionDevolucion } from './types';

export const MOTIVOS_DEVOLUCION = [
  'Renuncia',
  'Despido',
  'Terminación de contrato',
  'Cambio de equipo',
  'Cargo temporal o reemplazo',
  'Daño o falla',
  'Fin de préstamo',
  'Otro',
] as const;

export type MotivoDevolucion = (typeof MOTIVOS_DEVOLUCION)[number];

export const CASILLAS_VERIFICACION_TECNICA = [
  'Equipo enciende y funciona',
  'Respaldo de información',
  'Borrado / formateo seguro',
  'Retiro del dominio',
  'Cuenta O365 deshabilitada',
  'Licencias liberadas',
  'Sin daños físicos',
  'Cargador original',
  'Accesorios completos',
  'Etiqueta de activo',
  'Cierre de sesión OneDrive',
  'Reinstalado desde imagen',
] as const;

export type EtiquetaVerificacionTecnica =
  (typeof CASILLAS_VERIFICACION_TECNICA)[number];

export interface ArticuloDevueltoActa {
  elemento: string;
  descripcion: string;
  categoria: 'Equipo de Cómputo' | 'Monitor' | 'Periférico' | 'Red' | 'Otro';
  serie?: string;
  placa?: string;
  marca?: string;
  modelo?: string;
  tamano?: string;
  cantidad: number;
  condicion: CondicionDevolucion | '—';
  /** Si es una fila fija informativa con "No incluye" (ej. Base para portátil). */
  noIncluye?: boolean;
}

export interface ArticuloPendienteActa {
  elemento: string;
  descripcion: string;
  serie?: string;
  placa?: string;
  cantidadPendiente: number;
}

export interface ActaDevolucionDatos {
  // Referencia de la entrega
  entregaId: string;
  codigoActaEntrega?: string;
  fechaEntrega?: string;
  consecutivoDevolucion?: number;
  numeroActa?: string;
  // 1. Datos del usuario
  responsable: string;
  cc: string;
  cargo: string;
  area?: string;
  centroOperativo: string;
  ubicacion: string;
  correo: string;
  telefono: string;
  propietario: string;
  // 3. Datos del equipo principal de la entrega
  nombreEquipo?: string;
  placa?: string;
  serial?: string;
  marca?: string;
  modelo?: string;
  procesador?: string;
  almacenamiento?: string;
  ram?: string;
  tamanoPantalla?: string;
  // Artículos devueltos en ESTA devolución y pendientes
  articulosDevueltos: ArticuloDevueltoActa[];
  articulosPendientes?: ArticuloPendienteActa[];
  tipoDevolucion?: 'Total' | 'Parcial';
  // Datos de la devolución
  motivo?: string;
  observaciones?: string;
  verificacionTecnica?: string[] | Record<string, boolean>;
  fechaHoraDevolucion?: string | Date;
  generadoPor?: string;
  /** Bytes opcionales de respaldo para logo completo en pruebas fuera de Vite. */
  logoCompletoBytesOverride?: Uint8Array | string;
}

const M = mm(12); // 34.015748 pt
const CW = PW - M * 2; // 543.968504 pt

const DECLARACION_DEVOLUCION =
  'El colaborador declara haber entregado al área de Tecnología de Contoso TIC los elementos relacionados en esta acta, que le fueron asignados para el desempeño de sus funciones. El área TIC deja constancia del estado en que se reciben, según la columna "Condición". Con la firma de esta acta termina la responsabilidad del colaborador sobre los elementos devueltos en buen estado; los reportados como dañados quedan sujetos a la revisión que determine el área.';

const PREFIJO_MOTIVO = /^Motivo:\s*(.+)$/i;
const PREFIJO_VERIFICACION = /^Verificaci[oó]n\s+TI:\s*(.+)$/i;

/** Limpia cualquier valor vacío, null, undefined o NaN devolviendo "—". */
export function textoSeguroActa(valor: unknown): string {
  if (valor === null || valor === undefined) return '—';
  if (typeof valor === 'number') {
    return Number.isFinite(valor) ? String(valor) : '—';
  }
  const s = String(valor).trim();
  if (!s || s === 'undefined' || s === 'null' || s === 'NaN') return '—';
  return s;
}

/** Formatea una fecha a dd/MM/yyyy en zona horaria America/Bogota. */
export function formatearFechaColombia(valor?: string | Date): string {
  if (!valor) {
    return formatearFechaColombia(new Date());
  }
  if (typeof valor === 'string') {
    const limpio = valor.trim();
    const mCorta = /^(\d{2}\/\d{2}\/\d{4})(?:\s+\d{1,2}:\d{2}.*)?$/.exec(
      limpio
    );
    if (mCorta) return mCorta[1];
    const isoDateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(limpio);
    if (isoDateOnly) {
      return `${isoDateOnly[3]}/${isoDateOnly[2]}/${isoDateOnly[1]}`;
    }
  }
  const d = valor instanceof Date ? valor : new Date(valor);
  if (Number.isNaN(d.getTime())) {
    return typeof valor === 'string' && valor.trim() ? valor.trim() : '—';
  }
  const partes = new Intl.DateTimeFormat('es-CO', {
    timeZone: 'America/Bogota',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).formatToParts(d);
  const dia = partes.find((p) => p.type === 'day')?.value ?? '01';
  const mes = partes.find((p) => p.type === 'month')?.value ?? '01';
  const anio = partes.find((p) => p.type === 'year')?.value ?? '2026';
  return `${dia}/${mes}/${anio}`;
}

/** Formatea una fecha y hora a dd/MM/yyyy HH:mm en zona horaria America/Bogota. */
export function formatearFechaHoraColombia(valor?: string | Date): string {
  if (typeof valor === 'string') {
    const limpio = valor.trim();
    if (/^\d{2}\/\d{2}\/\d{4}\s+\d{2}:\d{2}$/.test(limpio)) return limpio;
  }
  const d =
    valor instanceof Date
      ? valor
      : valor
        ? new Date(valor)
        : new Date();
  const fechaValida = Number.isNaN(d.getTime()) ? new Date() : d;
  const partes = new Intl.DateTimeFormat('es-CO', {
    timeZone: 'America/Bogota',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(fechaValida);
  const dia = partes.find((p) => p.type === 'day')?.value ?? '01';
  const mes = partes.find((p) => p.type === 'month')?.value ?? '01';
  const anio = partes.find((p) => p.type === 'year')?.value ?? '2026';
  const horaRaw = partes.find((p) => p.type === 'hour')?.value ?? '00';
  const hora = horaRaw === '24' ? '00' : horaRaw.padStart(2, '0');
  const min = (partes.find((p) => p.type === 'minute')?.value ?? '00').padStart(
    2,
    '0'
  );
  return `${dia}/${mes}/${anio} ${hora}:${min}`;
}

/**
 * Calcula el número oficial del acta de devolución:
 * DEV-<PLACA principal>-R<N> o DEV-E<ID de entrega a 6 dígitos>-R<N> si no hay placa.
 */
export function construirNumeroActaDevolucion(
  placaPrincipal: string | undefined,
  entregaId: string | undefined,
  consecutivo = 1
): string {
  const n = Math.max(1, Math.trunc(consecutivo || 1));
  const placaLimpia = (placaPrincipal || '')
    .trim()
    .replace(/^(sin\s+placa|s\/p|n\/a|—|-)$/i, '')
    .replace(/[^A-Za-z0-9-]/g, '')
    .toUpperCase();

  if (placaLimpia) {
    return `DEV-${placaLimpia}-R${n}`;
  }

  const soloDigitos = (entregaId || '').replace(/\D/g, '');
  const idPad = (soloDigitos || '0').padStart(6, '0').slice(-6);
  return `DEV-E${idPad}-R${n}`;
}

/**
 * Construye el nombre de archivo estándar para descargar el PDF:
 * Acta_Devolucion_<número del acta>_<Placa o Serial>.pdf
 */
export function construirNombreArchivoActaDevolucion(
  numeroActa: string,
  placa?: string,
  serial?: string,
  entregaId?: string
): string {
  const limpiarToken = (s: string) =>
    s
      .trim()
      .replace(/[^A-Za-z0-9.-]+/g, '_')
      .replace(/^_+|_+$/g, '');

  const placaValida = (placa || '')
    .trim()
    .replace(/^(sin\s+placa|s\/p|n\/a|—|-)$/i, '');
  const serialValido = (serial || '')
    .trim()
    .replace(/^(sin\s+serie|s\/n|n\/a|—|-)$/i, '');

  const identificador =
    limpiarToken(placaValida) ||
    limpiarToken(serialValido) ||
    `E${(entregaId || '0').replace(/\D/g, '').padStart(6, '0')}`;

  return `Acta_Devolucion_${limpiarToken(numeroActa)}_${identificador}.pdf`;
}

/**
 * Extrae "Motivo: <valor>" y "Verificación TI: <etiqueta>; <etiqueta>..."
 * de un bloque de observaciones y devuelve las observaciones limpias para el PDF.
 */
export function extraerMetadatosDeObservacionesDevolucion(
  observacionesRaw?: string
): {
  motivo?: string;
  verificacionTecnica: string[];
  observacionesLimpias: string;
} {
  if (!observacionesRaw || !observacionesRaw.trim()) {
    return { verificacionTecnica: [], observacionesLimpias: '' };
  }

  let motivo: string | undefined;
  const verificacionSet = new Set<string>();
  const lineasLimpias: string[] = [];

  const lineas = observacionesRaw.replace(/\r/g, '').split('\n');
  for (const linea of lineas) {
    const trim = linea.trim();
    // Soportar líneas con prefijo "[fecha - Acción]: ..." o directas
    const sinEncabezadoFecha = trim.replace(/^\[[^\]]+\]:\s*/, '');

    const mMotivo = PREFIJO_MOTIVO.exec(sinEncabezadoFecha);
    if (mMotivo && ! trim.includes(' — ')) {
      motivo = mMotivo[1].trim();
      continue;
    }

    const mVerif = PREFIJO_VERIFICACION.exec(sinEncabezadoFecha);
    if (mVerif) {
      mVerif[1]
        .split(';')
        .map((s) => s.trim())
        .filter(Boolean)
        .forEach((et) => verificacionSet.add(et));
      continue;
    }

    lineasLimpias.push(linea);
  }

  return {
    motivo,
    verificacionTecnica: Array.from(verificacionSet),
    observacionesLimpias: lineasLimpias.join('\n').trim(),
  };
}

/**
 * Formatea el bloque de texto a guardar en ObservacionesDevolucion agregando
 * al final la línea "Motivo: <valor>" (y "Verificación TI: ..." si aplica).
 */
export function serializarObservacionesConMetadatosDevolucion(opciones: {
  motivo?: string;
  verificacionTecnica?: string[];
  observacionesUsuario?: string;
}): string {
  const partes: string[] = [];
  if (opciones.observacionesUsuario && opciones.observacionesUsuario.trim()) {
    partes.push(opciones.observacionesUsuario.trim());
  }
  if (opciones.verificacionTecnica && opciones.verificacionTecnica.length > 0) {
    partes.push(
      `Verificación TI: ${opciones.verificacionTecnica.map((s) => s.trim()).filter(Boolean).join('; ')}`
    );
  }
  if (opciones.motivo && opciones.motivo.trim()) {
    partes.push(`Motivo: ${opciones.motivo.trim()}`);
  }
  return partes.join('\n');
}

/**
 * Valida y resuelve el motivo de la devolución. Si el usuario selecciona "Otro",
 * el texto complementario es obligatorio.
 */
export function resolverMotivoDevolucion(
  motivoSeleccionado: string | undefined,
  motivoOtroDetalle?: string
): { valido: boolean; motivoFinal?: string; mensajeError?: string } {
  const sel = (motivoSeleccionado || '').trim();
  if (!sel) {
    return { valido: true, motivoFinal: undefined };
  }
  if (sel === 'Otro') {
    const detalle = (motivoOtroDetalle || '').trim();
    if (!detalle) {
      return {
        valido: false,
        mensajeError:
          'Debe especificar el motivo de la devolución cuando selecciona "Otro".',
      };
    }
    return { valido: true, motivoFinal: `Otro (${detalle})` };
  }
  return { valido: true, motivoFinal: sel };
}

/** Devuelve la fecha actual en zona horaria America/Bogota en formato YYYY-MM-DD. */
export function obtenerFechaHoyColombiaYmd(ahora: Date = new Date()): string {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Bogota',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(ahora);
  const y = partes.find((p) => p.type === 'year')?.value ?? '2026';
  const m = partes.find((p) => p.type === 'month')?.value ?? '01';
  const d = partes.find((p) => p.type === 'day')?.value ?? '01';
  return `${y}-${m}-${d}`;
}

/** Convierte una fecha en dd/MM/yyyy, dd-MM-yyyy o ISO a YYYY-MM-DD (o null si no es reconocible). */
export function normalizarFechaTextoAYmd(
  fechaTexto?: string | null
): string | null {
  const limpio = (fechaTexto || '').trim();
  if (!limpio || limpio === '—') return null;

  const mDmy = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/.exec(limpio);
  if (mDmy) {
    const d = mDmy[1].padStart(2, '0');
    const m = mDmy[2].padStart(2, '0');
    const y = mDmy[3];
    return `${y}-${m}-${d}`;
  }

  const mYmd = /^(\d{4})-(\d{2})-(\d{2})/.exec(limpio);
  if (mYmd) {
    return `${mYmd[1]}-${mYmd[2]}-${mYmd[3]}`;
  }

  const parsed = new Date(limpio);
  if (!Number.isNaN(parsed.getTime())) {
    return obtenerFechaHoyColombiaYmd(parsed);
  }
  return null;
}

/**
 * Valida la fecha de devolución:
 * - Por defecto hoy
 * - No puede ser futura (respecto a hoy en Colombia)
 * - No puede ser anterior a la fecha de entrega
 */
export function validarFechaDevolucion(
  fechaDevolucionYmd: string | undefined,
  fechaEntregaTexto?: string,
  ahora: Date = new Date()
): { valida: boolean; fechaIso: string; mensajeError?: string } {
  const hoyYmd = obtenerFechaHoyColombiaYmd(ahora);
  const ymd = (fechaDevolucionYmd || '').trim() || hoyYmd;

  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) {
    return {
      valida: false,
      fechaIso: ahora.toISOString(),
      mensajeError: 'La fecha de devolución no tiene un formato válido.',
    };
  }

  if (ymd > hoyYmd) {
    return {
      valida: false,
      fechaIso: ahora.toISOString(),
      mensajeError: 'La fecha de devolución no puede ser futura.',
    };
  }

  const entregaYmd = normalizarFechaTextoAYmd(fechaEntregaTexto);
  if (entregaYmd && ymd < entregaYmd) {
    const [ey, em, ed] = entregaYmd.split('-');
    return {
      valida: false,
      fechaIso: ahora.toISOString(),
      mensajeError: `La fecha de devolución no puede ser anterior a la fecha de entrega (${ed}/${em}/${ey}).`,
    };
  }

  if (ymd === hoyYmd) {
    return { valida: true, fechaIso: ahora.toISOString() };
  }

  // Si el técnico ajustó la fecha a un día anterior válido, conservar la hora actual de Colombia (-05:00)
  const partesHora = new Intl.DateTimeFormat('es-CO', {
    timeZone: 'America/Bogota',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(ahora);
  const hhRaw = partesHora.find((p) => p.type === 'hour')?.value ?? '12';
  const hh = (hhRaw === '24' ? '00' : hhRaw).padStart(2, '0');
  const mmStr = (
    partesHora.find((p) => p.type === 'minute')?.value ?? '00'
  ).padStart(2, '0');
  const ss = (
    partesHora.find((p) => p.type === 'second')?.value ?? '00'
  ).padStart(2, '0');
  const fechaAjustada = new Date(`${ymd}T${hh}:${mmStr}:${ss}-05:00`);
  return {
    valida: true,
    fechaIso: Number.isNaN(fechaAjustada.getTime())
      ? ahora.toISOString()
      : fechaAjustada.toISOString(),
  };
}

function normalizarMapaVerificacion(
  entrada?: string[] | Record<string, boolean>
): Set<string> {
  const marcados = new Set<string>();
  if (!entrada) return marcados;
  if (Array.isArray(entrada)) {
    entrada.forEach((et) => {
      if (et && et.trim()) marcados.add(et.trim().toLowerCase());
    });
  } else {
    Object.entries(entrada).forEach(([k, v]) => {
      if (v) marcados.add(k.trim().toLowerCase());
    });
  }
  return marcados;
}

/**
 * Genera los bytes del PDF del Acta de Devolución junto con su nombre de archivo y número.
 */
export async function generarActaDevolucionBytes(
  datos: ActaDevolucionDatos
): Promise<{ bytes: Uint8Array; nombreArchivo: string; numeroActa: string }> {
  const consecutivo = Math.max(
    1,
    Math.trunc(datos.consecutivoDevolucion ?? 1)
  );
  const revision = String(consecutivo);

  const equipoDevuelto = datos.articulosDevueltos.find(
    (a) => a.categoria === 'Equipo de Cómputo' && !a.noIncluye
  );
  const monitorDevuelto = datos.articulosDevueltos.find(
    (a) => a.categoria === 'Monitor' && !a.noIncluye
  );
  const perifericosDevueltos = datos.articulosDevueltos.filter(
    (a) => a.categoria !== 'Equipo de Cómputo' && a.categoria !== 'Monitor'
  );

  const placaPrincipal =
    datos.placa?.trim() ||
    equipoDevuelto?.placa?.trim() ||
    datos.articulosDevueltos.find((a) => a.placa && a.placa !== '—')?.placa;

  const serialPrincipal =
    datos.serial?.trim() ||
    equipoDevuelto?.serie?.trim() ||
    datos.articulosDevueltos.find((a) => a.serie && a.serie !== '—')?.serie;

  const numeroActa =
    datos.numeroActa?.trim() ||
    construirNumeroActaDevolucion(placaPrincipal, datos.entregaId, consecutivo);

  const nombreArchivo = construirNombreArchivoActaDevolucion(
    numeroActa,
    placaPrincipal,
    serialPrincipal,
    datos.entregaId
  );

  const fechaDevolucionCorta = formatearFechaColombia(
    datos.fechaHoraDevolucion
  );
  const fechaHoraGeneracion = formatearFechaHoraColombia(
    datos.fechaHoraDevolucion
  );
  const usuarioGenerador = textoSeguroActa(
    datos.generadoPor || 'contoso.tic'
  );

  const parsedObs = extraerMetadatosDeObservacionesDevolucion(
    datos.observaciones
  );
  const motivoFinal = textoSeguroActa(datos.motivo || parsedObs.motivo);
  const observacionesLimpias = parsedObs.observacionesLimpias;

  const verificacionEntrada =
    datos.verificacionTecnica &&
    (Array.isArray(datos.verificacionTecnica)
      ? datos.verificacionTecnica.length > 0
      : Object.keys(datos.verificacionTecnica).length > 0)
      ? datos.verificacionTecnica
      : parsedObs.verificacionTecnica;
  const setVerificacion = normalizarMapaVerificacion(verificacionEntrada);

  const pendientes = (datos.articulosPendientes ?? []).filter(
    (p) => p.cantidadPendiente > 0
  );
  const tipoDevolucion: 'Total' | 'Parcial' =
    datos.tipoDevolucion ?? (pendientes.length > 0 ? 'Parcial' : 'Total');

  const doc = await PDFDocument.create();
  doc.setTitle(
    `Acta de Devolución ${numeroActa} - ${textoSeguroActa(datos.responsable)}`
  );
  doc.setAuthor('Contoso TIC - Gestión TIC');
  doc.setSubject('Acta de Devolución de Equipos de Cómputo y Periféricos');

  const reg = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const mono = await doc.embedFont(StandardFonts.CourierBold);

  let logoMonogramaImg: PDFImage | null = null;
  try {
    const bytesMono = await cargarBytesPng(
      logoMonogramaAsset,
      LOGO_CONTOSO_DATA_URI
    );
    if (bytesMono) {
      logoMonogramaImg = await doc.embedPng(bytesMono);
    }
  } catch {
    logoMonogramaImg = null;
  }

  let logoCompletoImg: PDFImage | null = null;
  try {
    const bytesCompleto =
      datos.logoCompletoBytesOverride ??
      (await cargarBytesPng(logoCompletoAsset));
    if (bytesCompleto) {
      logoCompletoImg = await doc.embedPng(bytesCompleto);
    }
  } catch {
    logoCompletoImg = null;
  }

  let firmaRespImg: PDFImage | null = null;
  try {
    firmaRespImg = await doc.embedPng(FIRMA_RESPONSABLE_TIC_DATA_URI);
  } catch {
    firmaRespImg = null;
  }

  const dibujarEncabezado = (pag: PDFPage) => {
    const hHead = mm(24); // 68.0315 pt
    const yHead = PH - hHead;
    pag.drawRectangle({
      x: 0,
      y: yHead,
      width: PW,
      height: hHead,
      color: C.negro,
    });
    pag.drawRectangle({
      x: 0,
      y: yHead - 1.6,
      width: PW,
      height: 1.6,
      color: C.verde,
    });

    // Caja blanca redondeada 32 x 17 mm, radio 2.5 mm, centrada verticalmente en la banda de 24 mm
    const pW = mm(32);
    const pH = mm(17);
    const pX = M;
    const pY = yHead + (hHead - pH) / 2;
    rectRedondeado(pag, pX, pY, pW, pH, mm(2.5), C.blanco);

    if (logoMonogramaImg) {
      const pad = mm(3);
      const maxW = pW - pad * 2;
      const maxH = pH - pad * 2;
      const ratio = logoMonogramaImg.width / logoMonogramaImg.height;
      let lw = maxW;
      let lh = lw / ratio;
      if (lh > maxH) {
        lh = maxH;
        lw = lh * ratio;
      }
      pag.drawImage(logoMonogramaImg, {
        x: pX + (pW - lw) / 2,
        y: pY + (pH - lh) / 2,
        width: lw,
        height: lh,
      });
    } else {
      pag.drawText('EM', {
        x: pX + 22,
        y: pY + 16,
        size: 16,
        font: bold,
        color: C.negro,
      });
    }

    const tx = M + pW + mm(5); // 138.8976 pt
    pag.drawText('ACTA DE DEVOLUCIÓN', {
      x: tx,
      y: PH - mm(12.5),
      size: 15,
      font: bold,
      color: C.blanco,
    });
    pag.drawText(
      'Contoso TIC  ·  Servicios Corporativos de Tecnología',
      {
        x: tx,
        y: PH - mm(17.5),
        size: 7,
        font: reg,
        color: C.grisClaro,
      }
    );

    const rx = PW - M;
    const codW = bold.widthOfTextAtSize(numeroActa, 14);
    pag.drawText(numeroActa, {
      x: rx - codW,
      y: PH - mm(11.5),
      size: 14,
      font: bold,
      color: C.verde,
    });

    const fTxt = `Fecha de devolución: ${fechaDevolucionCorta}`;
    const fW = reg.widthOfTextAtSize(fTxt, 7.6);
    pag.drawText(fTxt, {
      x: rx - fW,
      y: PH - mm(16),
      size: 7.6,
      font: reg,
      color: C.blanco,
    });

    const rTxt = `Revisión ${revision}`;
    const rW = reg.widthOfTextAtSize(rTxt, 6.5);
    pag.drawText(rTxt, {
      x: rx - rW,
      y: PH - mm(19.5),
      size: 6.5,
      font: reg,
      color: C.grisClaro,
    });
  };

  const dibujarPieEnPagina = (pag: PDFPage) => {
    const yLinea = mm(17); // 48.18898 pt
    pag.drawLine({
      start: { x: M, y: yLinea },
      end: { x: PW - M, y: yLinea },
      thickness: 0.6,
      color: C.grisClaro,
    });

    const l1 = `${numeroActa}  ·  Revisión ${revision}  ·  Generada por ${usuarioGenerador} el ${fechaHoraGeneracion}`;
    pag.drawText(l1, {
      x: M,
      y: mm(12.5),
      size: 6.3,
      font: reg,
      color: C.grisTexto,
    });
    pag.drawText('Eda: Plataforma de Aplicaciones TIC', {
      x: M,
      y: mm(8.5),
      size: 6.3,
      font: reg,
      color: C.grisTexto,
    });

    const imgPie = logoCompletoImg ?? logoMonogramaImg;
    if (imgPie) {
      const fh = mm(13.5); // 38.26772 pt
      const fw = fh * (imgPie.width / imgPie.height);
      pag.drawImage(imgPie, {
        x: PW - M - fw,
        y: mm(3), // 8.503937 pt
        width: fw,
        height: fh,
      });
    }
  };

  const L = new Lienzo(doc, reg, bold, mono, {
    margen: M,
    yInicial: PH - mm(24) - mm(4.7),
    margenInferiorReservado: mm(8),
    onNuevaPagina: dibujarEncabezado,
  });

  let numSeccion = 1;
  const sigSeccion = (nombre: string) => `${numSeccion++}. ${nombre}`;

  // 1. DATOS DEL USUARIO
  L.seccion(sigSeccion('DATOS DEL USUARIO'));
  L.celdas([
    { k: 'NOMBRES Y APELLIDOS', v: textoSeguroActa(datos.responsable) },
    { k: 'CÉDULA', v: textoSeguroActa(datos.cc) },
    { k: 'CARGO', v: textoSeguroActa(datos.cargo) },
    { k: 'ÁREA / DEPENDENCIA', v: textoSeguroActa(datos.area) },
    { k: 'CENTRO OPERATIVO', v: textoSeguroActa(datos.centroOperativo) },
    { k: 'UBICACIÓN', v: textoSeguroActa(datos.ubicacion) },
    { k: 'CORREO', v: textoSeguroActa(datos.correo) },
    { k: 'TELÉFONO', v: textoSeguroActa(datos.telefono) },
    { k: 'PROPIETARIO DEL EQUIPO', v: textoSeguroActa(datos.propietario) },
  ]);

  // 2. REFERENCIA DE LA ENTREGA
  const codigoActaEntrega =
    datos.codigoActaEntrega?.trim() ||
    (placaPrincipal
      ? `ACTA-${placaPrincipal.replace(/[^A-Za-z0-9-]/g, '').toUpperCase()}-R1`
      : `ACTA-${textoSeguroActa(datos.entregaId)}`);

  L.seccion(sigSeccion('REFERENCIA DE LA ENTREGA'));
  L.celdas([
    { k: 'ACTA DE ENTREGA', v: textoSeguroActa(codigoActaEntrega) },
    {
      k: 'FECHA DE ENTREGA',
      v: datos.fechaEntrega
        ? formatearFechaColombia(datos.fechaEntrega)
        : '—',
    },
    { k: 'N.º DE ENTREGA', v: textoSeguroActa(datos.entregaId) },
    { k: 'TIPO DE DEVOLUCIÓN', v: tipoDevolucion },
    { k: 'MOTIVO', v: motivoFinal },
    { k: 'RECIBIDO POR', v: RESPONSABLE_TIC_NOMBRE },
  ]);

  // 3. EQUIPO DEVUELTO (solo si en ESTA devolución se devuelve un Equipo de Cómputo)
  if (equipoDevuelto) {
    L.seccion(sigSeccion('EQUIPO DEVUELTO'));
    L.celdas([
      {
        k: 'PLACA TIC / N.º ACTIVO',
        v: textoSeguroActa(equipoDevuelto.placa || datos.placa),
      },
      {
        k: 'NOMBRE DEL EQUIPO',
        v: textoSeguroActa(datos.nombreEquipo || equipoDevuelto.elemento),
      },
      {
        k: 'SERIE DEL EQUIPO',
        v: textoSeguroActa(equipoDevuelto.serie || datos.serial),
      },
      {
        k: 'MARCA',
        v: textoSeguroActa(equipoDevuelto.marca || datos.marca),
      },
      {
        k: 'REFERENCIA',
        v: textoSeguroActa(
          equipoDevuelto.modelo || datos.modelo || equipoDevuelto.descripcion
        ),
      },
      { k: 'PROCESADOR', v: textoSeguroActa(datos.procesador) },
      { k: 'DISCO DURO', v: textoSeguroActa(datos.almacenamiento) },
      { k: 'MEMORIA RAM', v: textoSeguroActa(datos.ram) },
      { k: 'CONDICIÓN', v: textoSeguroActa(equipoDevuelto.condicion) },
    ]);
  }

  // 4. PERIFÉRICOS Y ACCESORIOS DEVUELTOS
  L.seccion(sigSeccion('PERIFÉRICOS Y ACCESORIOS DEVUELTOS'));
  const filasPerifericos: {
    elemento: string;
    descripcion: string;
    serie: string;
    cant: string;
    condicion: string;
    noIncluye: boolean;
  }[] =
    perifericosDevueltos.length > 0
      ? perifericosDevueltos.map((p) => {
          const esNoIncluye =
            Boolean(p.noIncluye) ||
            p.descripcion.trim().toLowerCase() === 'no incluye';
          return {
            elemento: textoSeguroActa(p.elemento),
            descripcion: esNoIncluye
              ? 'No incluye'
              : textoSeguroActa(p.descripcion),
            serie: esNoIncluye ? '—' : textoSeguroActa(p.serie),
            cant: esNoIncluye ? '—' : textoSeguroActa(p.cantidad),
            condicion: esNoIncluye ? '—' : textoSeguroActa(p.condicion),
            noIncluye: esNoIncluye,
          };
        })
      : [
          {
            elemento: 'Sin periféricos devueltos en esta operación',
            descripcion: 'No incluye',
            serie: '—',
            cant: '—',
            condicion: '—',
            noIncluye: true,
          },
        ];

  dibujarTablaPerifericosDevolucion(L, filasPerifericos);

  // 5. PANTALLA / MONITOR (solo si se devuelve un monitor en ESTA devolución)
  if (monitorDevuelto) {
    L.seccion(sigSeccion('PANTALLA / MONITOR'));
    const placaMonitor = textoSeguroActa(monitorDevuelto.placa);
    L.celdas([
      {
        k: 'MARCA',
        v: textoSeguroActa(monitorDevuelto.marca || monitorDevuelto.descripcion),
      },
      { k: 'N.º ACTIVO', v: placaMonitor },
      {
        k: 'TAMAÑO',
        v: textoSeguroActa(monitorDevuelto.tamano || datos.tamanoPantalla),
      },
      { k: 'SERIE', v: textoSeguroActa(monitorDevuelto.serie) },
      { k: 'PLACA TIC', v: placaMonitor },
      { k: 'CONDICIÓN', v: textoSeguroActa(monitorDevuelto.condicion) },
    ]);
  }

  // 6. PENDIENTES POR DEVOLVER (solo cuando la devolución es Parcial)
  if (tipoDevolucion === 'Parcial' && pendientes.length > 0) {
    L.seccion(sigSeccion('PENDIENTES POR DEVOLVER'));
    dibujarTablaPendientesDevolucion(L, pendientes);
  }

  // 7. VERIFICACIÓN TÉCNICA (REVISADO POR TI) (solo si se devuelve Equipo de Cómputo)
  if (equipoDevuelto) {
    L.seccion(sigSeccion('VERIFICACIÓN TÉCNICA (REVISADO POR TI)'));
    const casillas = CASILLAS_VERIFICACION_TECNICA.map((etiqueta) => ({
      etiqueta,
      marcado: setVerificacion.has(etiqueta.toLowerCase()),
    }));
    L.casillas(casillas, 4);
  }

  // 8. OBSERVACIONES + Declaración
  const textoObsFinal =
    observacionesLimpias.trim() || 'Sin observaciones registradas.';
  const lineasObsPrevias = L.partir(textoObsFinal, L.reg, 8, L.cw - 12);
  const altoObsEstimado = Math.min(
    120,
    Math.max(25, lineasObsPrevias.length * 10 + 9)
  );
  L.seccion(sigSeccion('OBSERVACIONES'), altoObsEstimado + 10);
  dibujarCajaObservaciones(
    L,
    observacionesLimpias,
    'Sin observaciones registradas.'
  );
  dibujarCajaDeclaracion(L, DECLARACION_DEVOLUCION);

  // 9. FIRMAS (nunca se parten entre páginas)
  const ccTexto = textoSeguroActa(datos.cc);
  dibujarCajasFirmas(
    L,
    {
      titulo: 'QUIEN DEVUELVE',
      l1: textoSeguroActa(datos.responsable),
      l2: ccTexto === '—' ? 'C.C. —' : `C.C. ${ccTexto}`,
    },
    {
      titulo: 'RESPONSABLE TIC (RECIBE)',
      l1: RESPONSABLE_TIC_NOMBRE,
      l2: RESPONSABLE_TIC_CARGO,
      firmaImg: firmaRespImg,
    },
    mm(5)
  );

  // Dibujar pie corporativo con logo apilado en todas las páginas
  for (const pag of doc.getPages()) {
    dibujarPieEnPagina(pag);
  }

  const bytes = await doc.save();
  return { bytes, nombreArchivo, numeroActa };
}

/**
 * Genera el Acta de Devolución en PDF devolviendo { blob, nombreArchivo, numeroActa }.
 */
export async function generarActaDevolucion(
  datos: ActaDevolucionDatos
): Promise<{ blob: Blob; nombreArchivo: string; numeroActa: string }> {
  const { bytes, nombreArchivo, numeroActa } =
    await generarActaDevolucionBytes(datos);
  const copia = new Uint8Array(bytes.byteLength);
  copia.set(bytes);
  const blob = new Blob([copia.buffer], { type: 'application/pdf' });
  return { blob, nombreArchivo, numeroActa };
}

function dibujarTablaPerifericosDevolucion(
  L: Lienzo,
  filas: {
    elemento: string;
    descripcion: string;
    serie: string;
    cant: string;
    condicion: string;
    noIncluye: boolean;
  }[]
): void {
  const thH = 13.8;
  const lineH = 10;
  const baseRowH = 14.8;
  const colW = [CW * 0.3, CW * 0.26, CW * 0.16, CW * 0.08, CW * 0.2];
  const colX = [
    M,
    M + colW[0],
    M + colW[0] + colW[1],
    M + colW[0] + colW[1] + colW[2],
    M + colW[0] + colW[1] + colW[2] + colW[3],
  ];
  const headers = ['ELEMENTO', 'DESCRIPCIÓN', 'SERIE', 'CANT.', 'CONDICIÓN'];

  const dibujarCabeceraTabla = (yTop: number) => {
    L.pag.drawRectangle({
      x: M,
      y: yTop - thH,
      width: CW,
      height: thH,
      color: C.negro,
    });
    headers.forEach((h, i) => {
      L.pag.drawText(h, {
        x: colX[i] + 5,
        y: yTop - thH + 4.4,
        size: 7,
        font: L.bold,
        color: C.blanco,
      });
    });
  };

  L.asegurar(thH + baseRowH + 6);
  let ySegTop = L.y;
  dibujarCabeceraTabla(ySegTop);
  let yCursor = ySegTop - thH;

  filas.forEach((f, idx) => {
    const lineasEl = L.partir(f.elemento, L.bold, 8, colW[0] - 10);
    const lineasDesc = L.partir(f.descripcion, L.reg, 8, colW[1] - 10);
    const maxLineas = Math.max(1, lineasEl.length, lineasDesc.length);
    const rowH =
      maxLineas === 1 ? baseRowH : Math.max(baseRowH, maxLineas * lineH + 4.8);

    if (yCursor - rowH < L.m + L.margenInferiorReservado) {
      // Cerrar borde del segmento actual y continuar en nueva página
      L.pag.drawRectangle({
        x: M,
        y: yCursor,
        width: CW,
        height: ySegTop - yCursor,
        borderColor: C.grisBorde,
        borderWidth: 0.5,
      });
      L.nuevaPagina();
      ySegTop = L.y;
      dibujarCabeceraTabla(ySegTop);
      yCursor = ySegTop - thH;
    }

    const ry = yCursor - rowH;
    if (idx % 2 === 1) {
      L.pag.drawRectangle({
        x: M,
        y: ry,
        width: CW,
        height: rowH,
        color: C.grisClarito,
      });
    }

    L.pag.drawLine({
      start: { x: M, y: ry },
      end: { x: M + CW, y: ry },
      thickness: 0.5,
      color: C.grisBorde,
    });

    const elLines = lineasEl.length > 0 ? lineasEl : ['—'];
    elLines.forEach((ln, li) => {
      L.pag.drawText(ln, {
        x: colX[0] + 5,
        y: yCursor - 10.4 - li * lineH,
        size: 8,
        font: L.bold,
        color: C.negro,
      });
    });

    const descLines = lineasDesc.length > 0 ? lineasDesc : ['—'];
    descLines.forEach((ln, li) => {
      L.pag.drawText(ln, {
        x: colX[1] + 5,
        y: yCursor - 10.4 - li * lineH,
        size: 8,
        font: L.reg,
        color: f.noIncluye ? C.grisTexto : C.negro,
      });
    });

    const usaMono =
      !f.noIncluye &&
      f.serie !== '—' &&
      f.serie.toLowerCase() !== 'sin serie';
    L.pag.drawText(
      L.ajustar(f.serie, usaMono ? L.mono : L.reg, 8, colW[2] - 10),
      {
        x: colX[2] + 5,
        y: yCursor - 10.4,
        size: 8,
        font: usaMono ? L.mono : L.reg,
        color: C.negro,
      }
    );

    L.pag.drawText(L.ajustar(f.cant, L.reg, 8, colW[3] - 8), {
      x: colX[3] + 5,
      y: yCursor - 10.4,
      size: 8,
      font: L.reg,
      color: C.negro,
    });

    L.pag.drawText(L.ajustar(f.condicion, L.reg, 8, colW[4] - 10), {
      x: colX[4] + 5,
      y: yCursor - 10.4,
      size: 8,
      font: L.reg,
      color: C.negro,
    });

    yCursor = ry;
  });

  L.pag.drawRectangle({
    x: M,
    y: yCursor,
    width: CW,
    height: ySegTop - yCursor,
    borderColor: C.grisBorde,
    borderWidth: 0.5,
  });

  L.y = yCursor - 3;
}

function dibujarTablaPendientesDevolucion(
  L: Lienzo,
  pendientes: ArticuloPendienteActa[]
): void {
  const thH = 13.8;
  const baseRowH = 14.8;
  const colW = [CW * 0.34, CW * 0.32, CW * 0.2, CW * 0.14];
  const colX = [
    M,
    M + colW[0],
    M + colW[0] + colW[1],
    M + colW[0] + colW[1] + colW[2],
  ];
  const headers = ['ELEMENTO', 'DESCRIPCIÓN', 'SERIE / PLACA', 'PENDIENTE'];

  L.asegurar(thH + baseRowH + 6);
  const yTop = L.y;

  L.pag.drawRectangle({
    x: M,
    y: yTop - thH,
    width: CW,
    height: thH,
    color: C.negro,
  });
  headers.forEach((h, i) => {
    L.pag.drawText(h, {
      x: colX[i] + 5,
      y: yTop - thH + 4.4,
      size: 7,
      font: L.bold,
      color: C.blanco,
    });
  });

  let yCursor = yTop - thH;
  pendientes.forEach((p, idx) => {
    const ry = yCursor - baseRowH;
    if (idx % 2 === 1) {
      L.pag.drawRectangle({
        x: M,
        y: ry,
        width: CW,
        height: baseRowH,
        color: C.grisClarito,
      });
    }
    L.pag.drawLine({
      start: { x: M, y: ry },
      end: { x: M + CW, y: ry },
      thickness: 0.5,
      color: C.grisBorde,
    });

    L.pag.drawText(
      L.ajustar(textoSeguroActa(p.elemento), L.bold, 8, colW[0] - 10),
      {
        x: colX[0] + 5,
        y: ry + 4.4,
        size: 8,
        font: L.bold,
        color: C.negro,
      }
    );
    L.pag.drawText(
      L.ajustar(textoSeguroActa(p.descripcion), L.reg, 8, colW[1] - 10),
      {
        x: colX[1] + 5,
        y: ry + 4.4,
        size: 8,
        font: L.reg,
        color: C.negro,
      }
    );

    const serieOPlaca = textoSeguroActa(p.serie || p.placa);
    const usaMono =
      serieOPlaca !== '—' && serieOPlaca.toLowerCase() !== 'sin serie';
    L.pag.drawText(
      L.ajustar(serieOPlaca, usaMono ? L.mono : L.reg, 8, colW[2] - 10),
      {
        x: colX[2] + 5,
        y: ry + 4.4,
        size: 8,
        font: usaMono ? L.mono : L.reg,
        color: C.negro,
      }
    );

    L.pag.drawText(
      L.ajustar(textoSeguroActa(p.cantidadPendiente), L.bold, 8, colW[3] - 10),
      {
        x: colX[3] + 5,
        y: ry + 4.4,
        size: 8,
        font: L.bold,
        color: C.negro,
      }
    );

    yCursor = ry;
  });

  L.pag.drawRectangle({
    x: M,
    y: yCursor,
    width: CW,
    height: yTop - yCursor,
    borderColor: C.grisBorde,
    borderWidth: 0.5,
  });

  L.y = yCursor - 3;
}
