/**
 * Exportación a PDF de la Ficha Técnica de Equipo y Ficha de Persona.
 * Reutiliza las primitivas visuales y utilidades del generador de actas existente
 * (actaPdfComun.ts, logoContoso.ts y descargarPdf de actaPdf.ts) sin modificar el acta de entrega.
 */
import { PDFDocument, StandardFonts } from 'pdf-lib';
import type { PDFFont, PDFImage, PDFPage } from 'pdf-lib';
import logoMonogramaAsset from '../assets/logo-contoso.png?inline';
import logoCompletoAsset from '../assets/logo-contoso-completo.png?inline';
import {
  formatearFechaColombia,
  formatearFechaHoraColombia,
  textoSeguroActa,
} from './actaDevolucionPdf';
import { descargarPdf } from './actaPdf';
import {
  C,
  Lienzo,
  PH,
  PW,
  cargarBytesPng,
  dibujarCajaObservaciones,
  mm,
  rectRedondeado,
} from './actaPdfComun';
import { LOGO_CONTOSO_DATA_URI } from './logoContoso';
import type {
  EventoHistorialEquipo,
  FichaTecnicaEquipo,
  FichaTecnicaPersona,
} from '../services/fichaTecnicaService';
import {
  etiquetaCumplimientoIntune,
  MENSAJE_INTUNE_NO_CONFIGURADO,
} from '../services/intuneService';

const M = mm(12);
const CW = PW - M * 2;

const cacheCharset = new WeakMap<PDFFont, Set<number>>();

function caracteresSoportados(font: PDFFont): Set<number> {
  let set = cacheCharset.get(font);
  if (!set) {
    set = new Set(font.getCharacterSet());
    cacheCharset.set(font, set);
  }
  return set;
}

/** Limpia caracteres fuera del juego WinAnsi de las fuentes estándar PDF. */
function seguroPdf(font: PDFFont, valor: unknown): string {
  const texto = textoSeguroActa(valor);
  const set = caracteresSoportados(font);
  let out = '';
  // eslint-disable-next-line no-control-regex
  const base = texto.replace(/[\u200B-\u200D\uFEFF]/g, '').replace(/[\u0000-\u001F\u007F]+/g, ' ');
  for (const ch of base) {
    const cp = ch.codePointAt(0) ?? 63;
    if (set.has(cp)) {
      out += ch;
      continue;
    }
    const sinTilde = ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const ok =
      sinTilde !== '' &&
      sinTilde !== ch &&
      [...sinTilde].every((c) => set.has(c.codePointAt(0) ?? -1));
    out += ok ? sinTilde : '-';
  }
  return out.replace(/ {2,}/g, ' ').trim() || '—';
}

function limpiarTokenArchivo(valor: string): string {
  return valor
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export function nombreArchivoFichaEquipo(ficha: FichaTecnicaEquipo): string {
  const id =
    limpiarTokenArchivo(ficha.equipo.placa) ||
    limpiarTokenArchivo(ficha.equipo.serial) ||
    'Equipo';
  return `Ficha_Tecnica_${id}.pdf`;
}

export function nombreArchivoFichaPersona(ficha: FichaTecnicaPersona): string {
  const id = limpiarTokenArchivo(ficha.nombre || ficha.correo) || 'Colaborador';
  return `Ficha_Colaborador_${id}.pdf`;
}

function dibujarEncabezadoFicha(params: {
  pag: PDFPage;
  reg: PDFFont;
  bold: PDFFont;
  logoMonogramaImg: PDFImage | null;
  titulo: string;
  codigoDerecha: string;
  fechaGeneracion: string;
  subtituloDerecha: string;
}): void {
  const {
    pag,
    reg,
    bold,
    logoMonogramaImg,
    titulo,
    codigoDerecha,
    fechaGeneracion,
    subtituloDerecha,
  } = params;

  const hHead = mm(24);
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
    y: yHead - 1.8,
    width: PW,
    height: 1.8,
    color: C.verde,
  });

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

  const tx = M + pW + mm(5);
  pag.drawText(seguroPdf(bold, titulo), {
    x: tx,
    y: PH - mm(12.2),
    size: 13.5,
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
  const codTexto = seguroPdf(bold, codigoDerecha);
  let codSize = 12.5;
  while (codSize > 8 && bold.widthOfTextAtSize(codTexto, codSize) > 155) {
    codSize -= 0.5;
  }
  const codW = bold.widthOfTextAtSize(codTexto, codSize);
  pag.drawText(codTexto, {
    x: rx - codW,
    y: PH - mm(11.5),
    size: codSize,
    font: bold,
    color: C.verde,
  });

  const fTxt = seguroPdf(reg, `Emitida: ${fechaGeneracion}`);
  const fW = reg.widthOfTextAtSize(fTxt, 7.2);
  pag.drawText(fTxt, {
    x: rx - fW,
    y: PH - mm(16),
    size: 7.2,
    font: reg,
    color: C.blanco,
  });

  const sTxt = seguroPdf(reg, subtituloDerecha);
  const sW = reg.widthOfTextAtSize(sTxt, 6.5);
  pag.drawText(sTxt, {
    x: rx - sW,
    y: PH - mm(19.5),
    size: 6.5,
    font: reg,
    color: C.grisClaro,
  });
}

function dibujarPieFicha(params: {
  pag: PDFPage;
  reg: PDFFont;
  logoCompletoImg: PDFImage | null;
  logoMonogramaImg: PDFImage | null;
  codigo: string;
  generadoPor: string;
  fechaHora: string;
  pagina: number;
  totalPaginas: number;
}): void {
  const {
    pag,
    reg,
    logoCompletoImg,
    logoMonogramaImg,
    codigo,
    generadoPor,
    fechaHora,
    pagina,
    totalPaginas,
  } = params;

  const yLinea = mm(17);
  pag.drawLine({
    start: { x: M, y: yLinea },
    end: { x: PW - M, y: yLinea },
    thickness: 0.6,
    color: C.grisClaro,
  });

  const l1 = seguroPdf(
    reg,
    `${codigo}  ·  Generada por ${generadoPor} el ${fechaHora}  ·  Página ${pagina} de ${totalPaginas}`
  );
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
    const fh = mm(13);
    const fw = fh * (imgPie.width / imgPie.height);
    pag.drawImage(imgPie, {
      x: PW - M - fw,
      y: mm(3.2),
      width: fw,
      height: fh,
    });
  }
}

function dibujarTablaHistorialPdf(
  L: Lienzo,
  eventos: EventoHistorialEquipo[],
  incluirColumnaEquipo = false
): void {
  if (eventos.length === 0) {
    dibujarCajaObservaciones(
      L,
      '',
      'Sin entregas ni devoluciones registradas en el historial.'
    );
    return;
  }

  const thH = 14;
  const rowH = 16;
  const colW = incluirColumnaEquipo
    ? [CW * 0.13, CW * 0.14, CW * 0.25, CW * 0.16, CW * 0.15, CW * 0.17]
    : [CW * 0.14, CW * 0.14, CW * 0.26, CW * 0.15, CW * 0.14, CW * 0.17];
  const colX = colW.reduce<number[]>((acc, _w, i) => {
    acc.push(i === 0 ? M : acc[i - 1] + colW[i - 1]);
    return acc;
  }, []);
  const headers = incluirColumnaEquipo
    ? ['FECHA', 'EVENTO', 'EQUIPO / PLACA', 'ESTADO', 'CONDICIÓN', 'ACTA']
    : ['FECHA', 'EVENTO', 'RESPONSABLE', 'ESTADO', 'CONDICIÓN', 'ACTA'];

  const dibujarCabeceraTabla = () => {
    L.asegurar(thH + rowH + 6);
    const yTop = L.y;
    L.pag.drawRectangle({
      x: M,
      y: yTop - thH,
      width: CW,
      height: thH,
      color: C.negro,
    });
    headers.forEach((h, idx) => {
      L.pag.drawText(h, {
        x: colX[idx] + 4,
        y: yTop - thH + 4.4,
        size: 6.5,
        font: L.bold,
        color: C.blanco,
      });
    });
    L.y = yTop - thH;
  };

  dibujarCabeceraTabla();

  eventos.forEach((ev, idx) => {
    if (L.y - rowH < L.m + L.margenInferiorReservado) {
      L.nuevaPagina();
      dibujarCabeceraTabla();
    }

    const ry = L.y - rowH;
    L.pag.drawRectangle({
      x: M,
      y: ry,
      width: CW,
      height: rowH,
      color: idx % 2 === 0 ? C.blanco : C.grisClarito,
      borderColor: C.grisBorde,
      borderWidth: 0.4,
    });

    const tipoTexto =
      ev.tipo === 'entrega'
        ? 'Entrega'
        : ev.tipo === 'devolucion'
          ? `Devolución R${ev.actaDevolucion?.numeroDevolucion ?? 1}`
          : 'Anulación';

    const fechaTexto = ev.fecha ? formatearFechaColombia(ev.fecha) : '—';
    const col3Texto = incluirColumnaEquipo
      ? `${ev.equipoPlaca || ev.equipoSerial || '—'} · ${ev.equipoResumen}`
      : ev.responsable;
    const actaTexto =
      ev.tipo === 'devolucion' && ev.actaDevolucion
        ? `${ev.actaDevolucion.numeroActa} (${ev.actaDevolucion.estado})`
        : `${ev.actaEntrega.codigoActa} (${ev.actaEntrega.estadoFirma})`;

    const celdasTexto = [
      seguroPdf(L.reg, fechaTexto),
      seguroPdf(L.bold, tipoTexto),
      seguroPdf(L.reg, col3Texto),
      seguroPdf(L.reg, ev.estado),
      seguroPdf(L.reg, ev.condicion),
      seguroPdf(L.reg, actaTexto),
    ];

    celdasTexto.forEach((txt, cIdx) => {
      const font = cIdx === 1 ? L.bold : L.reg;
      const ajustado = L.ajustar(txt, font, 7.2, colW[cIdx] - 8);
      L.pag.drawText(ajustado, {
        x: colX[cIdx] + 4,
        y: ry + 4.8,
        size: 7.2,
        font,
        color: C.negro,
      });
    });

    L.y = ry;
  });

  L.y -= 5;
}

/**
 * Genera los bytes del PDF de la Ficha Técnica de un equipo con el diseño corporativo Contoso TIC.
 */
export async function generarFichaTecnicaEquipoPdf(
  ficha: FichaTecnicaEquipo,
  generadoPor = 'Contoso TIC'
): Promise<{ bytes: Uint8Array; nombreArchivo: string }> {
  const doc = await PDFDocument.create();
  const codigo =
    ficha.equipo.placa || ficha.equipo.serial || ficha.consulta || 'SIN-ID';
  const fechaHora = formatearFechaHoraColombia(new Date());
  const fechaCorta = formatearFechaColombia(new Date());

  doc.setTitle(`Ficha Técnica - ${codigo}`);
  doc.setAuthor('Contoso TIC - Gestión TIC');
  doc.setSubject('Ficha Técnica y Trazabilidad de Equipo de Cómputo');

  const reg = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const mono = await doc.embedFont(StandardFonts.CourierBold);

  let logoMonogramaImg: PDFImage | null = null;
  try {
    const bytesMono = await cargarBytesPng(
      logoMonogramaAsset,
      LOGO_CONTOSO_DATA_URI
    );
    if (bytesMono) logoMonogramaImg = await doc.embedPng(bytesMono);
  } catch {
    logoMonogramaImg = null;
  }

  let logoCompletoImg: PDFImage | null = null;
  try {
    const bytesCompleto = await cargarBytesPng(logoCompletoAsset);
    if (bytesCompleto) logoCompletoImg = await doc.embedPng(bytesCompleto);
  } catch {
    logoCompletoImg = null;
  }

  const L = new Lienzo(doc, reg, bold, mono, {
    margen: M,
    yInicial: PH - mm(24) - mm(5),
    margenInferiorReservado: mm(12),
    onNuevaPagina: (pag) =>
      dibujarEncabezadoFicha({
        pag,
        reg,
        bold,
        logoMonogramaImg,
        titulo: 'FICHA TÉCNICA DEL EQUIPO',
        codigoDerecha: codigo,
        fechaGeneracion: fechaCorta,
        subtituloDerecha: `Estado: ${ficha.equipo.estado}`,
      }),
  });

  // 1. DATOS DEL EQUIPO
  L.seccion('1. DATOS DEL EQUIPO');
  L.celdas([
    { k: 'MARCA', v: seguroPdf(bold, ficha.equipo.marca) },
    { k: 'MODELO', v: seguroPdf(bold, ficha.equipo.modelo) },
    { k: 'SERIAL', v: seguroPdf(bold, ficha.equipo.serial) },
    { k: 'PLACA ACTIVO', v: seguroPdf(bold, ficha.equipo.placa) },
    { k: 'PROCESADOR', v: seguroPdf(bold, ficha.equipo.procesador) },
    { k: 'MEMORIA RAM', v: seguroPdf(bold, ficha.equipo.ram) },
    { k: 'ALMACENAMIENTO', v: seguroPdf(bold, ficha.equipo.almacenamiento) },
    { k: 'ESTADO INVENTARIO', v: seguroPdf(bold, ficha.equipo.estado) },
    { k: 'PROPIETARIO', v: seguroPdf(bold, ficha.equipo.propietario) },
    { k: 'CONDICIÓN', v: seguroPdf(bold, ficha.equipo.condicion) },
    { k: 'NOMBRE DEL EQUIPO', v: seguroPdf(bold, ficha.equipo.nombreEquipo) },
    {
      k: 'ORIGEN INVENTARIO',
      v: ficha.equipo.enInventario
        ? 'Registrado en Inventario_Stock'
        : 'Solo en historial de entregas',
    },
  ]);

  // 2. RESPONSABLE ACTUAL
  L.seccion('2. RESPONSABLE ACTUAL');
  if (ficha.responsableActual) {
    const r = ficha.responsableActual;
    L.celdas([
      { k: 'RESPONSABLE', v: seguroPdf(bold, r.nombre) },
      { k: 'CORREO', v: seguroPdf(bold, r.correo) },
      { k: 'CARGO', v: seguroPdf(bold, r.cargo) },
      { k: 'ÁREA / DEPARTAMENTO', v: seguroPdf(bold, r.area) },
      { k: 'SEDE / UBICACIÓN', v: seguroPdf(bold, r.sede) },
      {
        k: 'JEFE DIRECTO',
        v: seguroPdf(
          bold,
          r.jefeNombre
            ? r.correoJefe
              ? `${r.jefeNombre} (${r.correoJefe})`
              : r.jefeNombre
            : '—'
        ),
      },
      {
        k: 'FECHA DE ENTREGA',
        v: seguroPdf(
          bold,
          r.fechaEntrega ? formatearFechaColombia(r.fechaEntrega) : '—'
        ),
      },
      { k: 'ACTA DE ENTREGA', v: seguroPdf(bold, r.codigoActaEntrega) },
      {
        k: 'ESTADO DE FIRMA',
        v: seguroPdf(
          bold,
          r.tieneActaFirmada ? `${r.estadoFirma} (Firmada)` : r.estadoFirma
        ),
      },
    ]);
  } else {
    dibujarCajaObservaciones(
      L,
      '',
      'Sin responsable activo actualmente. El equipo no tiene una entrega vigente.'
    );
  }

  // 3. HISTORIAL DE ENTREGAS Y DEVOLUCIONES
  L.seccion('3. HISTORIAL DE ENTREGAS Y DEVOLUCIONES');
  dibujarTablaHistorialPdf(L, ficha.historial, false);

  // 4. DATOS DE INTUNE (FASE 2)
  L.seccion('4. INTUNE (TELEMETRÍA MDM)');
  if (ficha.intune.estado === 'activo' && ficha.intune.dispositivo) {
    const d = ficha.intune.dispositivo;
    L.celdas([
      { k: 'NOMBRE EN INTUNE', v: seguroPdf(bold, d.deviceName) },
      { k: 'SERIAL INTUNE', v: seguroPdf(bold, d.serialNumber) },
      {
        k: 'SISTEMA OPERATIVO',
        v: seguroPdf(bold, `${d.operatingSystem} ${d.osVersion}`.trim()),
      },
      {
        k: 'CUMPLIMIENTO',
        v: seguroPdf(bold, etiquetaCumplimientoIntune(d.complianceState)),
      },
      {
        k: 'ÚLTIMA SINCRONIZACIÓN',
        v: seguroPdf(
          bold,
          d.lastSyncDateTime
            ? formatearFechaHoraColombia(d.lastSyncDateTime)
            : '—'
        ),
      },
      { k: 'USUARIO PRINCIPAL', v: seguroPdf(bold, d.userPrincipalName) },
      { k: 'FABRICANTE', v: seguroPdf(bold, d.manufacturer) },
      { k: 'MODELO', v: seguroPdf(bold, d.model) },
      {
        k: 'ALERTAS ACTIVAS',
        v: String(ficha.intune.alertas.length),
      },
    ]);

    if (ficha.intune.alertas.length > 0) {
      const resumenAlertas = ficha.intune.alertas
        .map((a) => `• ${a.titulo}: ${a.descripcion}`)
        .join('\n');
      dibujarCajaObservaciones(L, seguroPdf(reg, resumenAlertas));
    }
  } else {
    dibujarCajaObservaciones(
      L,
      seguroPdf(reg, ficha.intune.mensaje || MENSAJE_INTUNE_NO_CONFIGURADO)
    );
  }

  const paginas = doc.getPages();
  paginas.forEach((pag, idx) =>
    dibujarPieFicha({
      pag,
      reg,
      logoCompletoImg,
      logoMonogramaImg,
      codigo: `FICHA-${codigo}`,
      generadoPor,
      fechaHora,
      pagina: idx + 1,
      totalPaginas: paginas.length,
    })
  );

  const bytes = await doc.save();
  return {
    bytes,
    nombreArchivo: nombreArchivoFichaEquipo(ficha),
  };
}

/**
 * Genera los bytes del PDF de la ficha de un colaborador (equipos asignados hoy + historial).
 */
export async function generarFichaPersonaPdf(
  ficha: FichaTecnicaPersona,
  generadoPor = 'Contoso TIC'
): Promise<{ bytes: Uint8Array; nombreArchivo: string }> {
  const doc = await PDFDocument.create();
  const fechaHora = formatearFechaHoraColombia(new Date());
  const fechaCorta = formatearFechaColombia(new Date());

  doc.setTitle(`Ficha de Colaborador - ${ficha.nombre}`);
  doc.setAuthor('Contoso TIC - Gestión TIC');
  doc.setSubject('Equipos Asignados e Historial del Colaborador');

  const reg = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const mono = await doc.embedFont(StandardFonts.CourierBold);

  let logoMonogramaImg: PDFImage | null = null;
  try {
    const bytesMono = await cargarBytesPng(
      logoMonogramaAsset,
      LOGO_CONTOSO_DATA_URI
    );
    if (bytesMono) logoMonogramaImg = await doc.embedPng(bytesMono);
  } catch {
    logoMonogramaImg = null;
  }

  let logoCompletoImg: PDFImage | null = null;
  try {
    const bytesCompleto = await cargarBytesPng(logoCompletoAsset);
    if (bytesCompleto) logoCompletoImg = await doc.embedPng(bytesCompleto);
  } catch {
    logoCompletoImg = null;
  }

  const L = new Lienzo(doc, reg, bold, mono, {
    margen: M,
    yInicial: PH - mm(24) - mm(5),
    margenInferiorReservado: mm(12),
    onNuevaPagina: (pag) =>
      dibujarEncabezadoFicha({
        pag,
        reg,
        bold,
        logoMonogramaImg,
        titulo: 'FICHA DE COLABORADOR',
        codigoDerecha: `${ficha.equiposAsignadosHoy.length} ACTIVOS`,
        fechaGeneracion: fechaCorta,
        subtituloDerecha: `${ficha.historial.length} movimientos`,
      }),
  });

  L.seccion('1. DATOS DEL COLABORADOR');
  L.celdas([
    { k: 'NOMBRE COMPLETO', v: seguroPdf(bold, ficha.nombre) },
    { k: 'CORREO', v: seguroPdf(bold, ficha.correo) },
    { k: 'CARGO', v: seguroPdf(bold, ficha.cargo) },
    { k: 'ÁREA / DEPARTAMENTO', v: seguroPdf(bold, ficha.area) },
    { k: 'SEDE / UBICACIÓN', v: seguroPdf(bold, ficha.sede) },
    {
      k: 'JEFE DIRECTO',
      v: seguroPdf(
        bold,
        ficha.jefeNombre
          ? ficha.correoJefe
            ? `${ficha.jefeNombre} (${ficha.correoJefe})`
            : ficha.jefeNombre
          : '—'
      ),
    },
  ]);

  L.seccion('2. EQUIPOS ASIGNADOS HOY');
  if (ficha.equiposAsignadosHoy.length === 0) {
    dibujarCajaObservaciones(
      L,
      '',
      'Esta persona no tiene equipos asignados activos en este momento.'
    );
  } else {
    const resumenActivos = ficha.equiposAsignadosHoy
      .map(
        (eq) =>
          `• ${eq.placa || 'Sin placa'} | S/N: ${eq.serial || '—'} | ${eq.marcaModelo || eq.nombreEquipo} | Entrega: ${eq.fechaEntrega ? formatearFechaColombia(eq.fechaEntrega) : '—'} | Firma: ${eq.estadoFirma}`
      )
      .join('\n');
    dibujarCajaObservaciones(L, seguroPdf(reg, resumenActivos));
  }

  L.seccion('3. HISTORIAL DE ENTREGAS Y DEVOLUCIONES');
  dibujarTablaHistorialPdf(L, ficha.historial, true);

  const paginas = doc.getPages();
  paginas.forEach((pag, idx) =>
    dibujarPieFicha({
      pag,
      reg,
      logoCompletoImg,
      logoMonogramaImg,
      codigo: 'FICHA-COLABORADOR',
      generadoPor,
      fechaHora,
      pagina: idx + 1,
      totalPaginas: paginas.length,
    })
  );

  const bytes = await doc.save();
  return {
    bytes,
    nombreArchivo: nombreArchivoFichaPersona(ficha),
  };
}

export async function exportarFichaEquipoPdf(
  ficha: FichaTecnicaEquipo,
  generadoPor?: string
): Promise<string> {
  const { bytes, nombreArchivo } = await generarFichaTecnicaEquipoPdf(
    ficha,
    generadoPor
  );
  descargarPdf(bytes, nombreArchivo);
  return nombreArchivo;
}

export async function exportarFichaPersonaPdf(
  ficha: FichaTecnicaPersona,
  generadoPor?: string
): Promise<string> {
  const { bytes, nombreArchivo } = await generarFichaPersonaPdf(
    ficha,
    generadoPor
  );
  descargarPdf(bytes, nombreArchivo);
  return nombreArchivo;
}
