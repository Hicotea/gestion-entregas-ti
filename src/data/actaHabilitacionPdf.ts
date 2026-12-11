/**
 * Generador PDF oficial (hoja Carta) para el
 * "Acta de Habilitación de Puertos USB y/o Bluetooth y Aceptación de Responsabilidades"
 * (Política SEG-TIC-01 — Contoso TIC S.A.).
 *
 * - Usa exclusivamente LOGO_ACTA_HABILITACION_DATA_URI (logoActaHabilitacion.ts).
 * - Encabezado oficial: Logo, Título, Consecutivo, Fecha (dd/mm/aaaa) y Página.
 * - Genera el acta SIN firmas embebidas: tres espacios en blanco con línea para firma y fecha
 *   manuscrita (Colaborador, Jefe inmediato que autoriza, Dirección TIC que habilita).
 */
import { PDFDocument, StandardFonts, type PDFImage, type PDFPage } from 'pdf-lib';
import {
  C,
  Lienzo,
  PH,
  PW,
  dibujarCajaObservaciones,
  hex,
  rectRedondeado,
} from './actaPdfComun';
import { descargarPdf } from './actaPdf';
import { LOGO_ACTA_HABILITACION_DATA_URI } from './logoActaHabilitacion';
import {
  CLAUSULAS_RESPONSABILIDAD_HABILITACION,
  FORMATO_ACTA_HABILITACION,
  PERMISOS_HABILITACION_OPCIONES,
  PERMISO_OTRO,
  RESPONSABLE_TIC_ACTA_HABILITACION,
  obtenerCargoResponsableTic,
  type ActaHabilitacion,
} from './actaHabilitacionConstantes';
import { formatearFechaCreacionActa } from '../services/actaHabilitacionService';

function limpiarWinAnsi(texto: string): string {
  return (texto || '')
    .replace(/\u2013/g, '-')
    .replace(/\u2014/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x20-\x7E\xA0-\xFF\n]/g, '');
}

function dataUrlABytes(dataUrl: string): Uint8Array {
  const b64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function formatearFechaVigencia(iso: string): string {
  if (!iso?.trim()) return '—';
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  return iso;
}

function dibujarEncabezadoFormatoContoso(
  pag: PDFPage,
  logoImg: PDFImage | null,
  bold: Awaited<ReturnType<PDFDocument['embedFont']>>,
  reg: Awaited<ReturnType<PDFDocument['embedFont']>>,
  consecutivo: string,
  fechaEmision: string,
  paginaActual: number,
  totalPaginas: number
): void {
  const m = 34;
  const cw = PW - m * 2; // 544 pt
  const headerH = 66;
  const yTop = PH - 24;
  const yBot = yTop - headerH;

  // Franja verde superior institucional
  pag.drawRectangle({
    x: 0,
    y: PH - 6,
    width: PW,
    height: 6,
    color: C.verde,
  });

  // Caja exterior del encabezado
  pag.drawRectangle({
    x: m,
    y: yBot,
    width: cw,
    height: headerH,
    color: C.blanco,
    borderColor: C.grisBorde,
    borderWidth: 0.75,
  });

  const logoColW = 96;
  const metaColW = 162;
  const titleColW = cw - logoColW - metaColW; // 286 pt

  // Separadores verticales
  pag.drawLine({
    start: { x: m + logoColW, y: yBot },
    end: { x: m + logoColW, y: yTop },
    thickness: 0.6,
    color: C.grisBorde,
  });
  pag.drawLine({
    start: { x: m + logoColW + titleColW, y: yBot },
    end: { x: m + logoColW + titleColW, y: yTop },
    thickness: 0.6,
    color: C.grisBorde,
  });

  // Logo nuevo del acta manteniendo su proporción natural (sin estirar)
  if (logoImg) {
    const escala = Math.min(
      (logoColW - 14) / logoImg.width,
      (headerH - 12) / logoImg.height
    );
    const lw = logoImg.width * escala;
    const lh = logoImg.height * escala;
    pag.drawImage(logoImg, {
      x: m + (logoColW - lw) / 2,
      y: yBot + (headerH - lh) / 2,
      width: lw,
      height: lh,
    });
  } else {
    pag.drawText('CONTOSO TIC', {
      x: m + 18,
      y: yBot + 26,
      size: 13,
      font: bold,
      color: C.verdeOsc,
    });
  }

  // Título centrado en columna media
  const centroX = m + logoColW + titleColW / 2;
  const subtituloEmpresa = limpiarWinAnsi(FORMATO_ACTA_HABILITACION.proceso);
  const subW = reg.widthOfTextAtSize(subtituloEmpresa, 6.6);
  pag.drawText(subtituloEmpresa, {
    x: centroX - subW / 2,
    y: yTop - 15,
    size: 6.6,
    font: reg,
    color: C.grisTexto,
  });

  const lineasTitulo = [
    'ACTA DE HABILITACION DE PUERTOS USB Y/O BLUETOOTH',
    'Y ACEPTACION DE RESPONSABILIDADES',
  ];
  lineasTitulo.forEach((linea, i) => {
    const l = limpiarWinAnsi(linea);
    const w = bold.widthOfTextAtSize(l, 8.4);
    pag.drawText(l, {
      x: centroX - w / 2,
      y: yTop - 31 - i * 12,
      size: 8.4,
      font: bold,
      color: C.negro,
    });
  });

  const refPol = limpiarWinAnsi(FORMATO_ACTA_HABILITACION.referenciaPolitica);
  const refW = reg.widthOfTextAtSize(refPol, 6.1);
  pag.drawText(refPol, {
    x: centroX - refW / 2,
    y: yBot + 7,
    size: 6.1,
    font: reg,
    color: C.verdeOsc,
  });

  // Tabla derecha: Consecutivo, Fecha y Página
  const filasMeta: Array<[string, string]> = [
    ['Consecutivo:', consecutivo],
    ['Fecha:', formatearFechaCreacionActa(fechaEmision)],
    ['Página:', `${paginaActual} de ${totalPaginas}`],
  ];
  const rowH = headerH / filasMeta.length; // 22 pt
  const metaX = m + logoColW + titleColW;
  const labelW = 60;

  filasMeta.forEach(([k, v], idx) => {
    const ry = yTop - (idx + 1) * rowH;
    if (idx > 0) {
      pag.drawLine({
        start: { x: metaX, y: yTop - idx * rowH },
        end: { x: metaX + metaColW, y: yTop - idx * rowH },
        thickness: 0.5,
        color: C.grisBorde,
      });
    }
    pag.drawRectangle({
      x: metaX + 0.5,
      y: ry + 0.5,
      width: labelW - 1,
      height: rowH - 1,
      color: C.grisClarito,
    });
    pag.drawText(limpiarWinAnsi(k), {
      x: metaX + 5,
      y: ry + 8,
      size: 7.2,
      font: bold,
      color: C.grisTexto,
    });
    pag.drawText(limpiarWinAnsi(v), {
      x: metaX + labelW + 6,
      y: ry + 8,
      size: 7.6,
      font: bold,
      color: C.negro,
    });
  });

  // Línea vertical interna de la tabla derecha
  pag.drawLine({
    start: { x: metaX + labelW, y: yBot },
    end: { x: metaX + labelW, y: yTop },
    thickness: 0.5,
    color: C.grisBorde,
  });
}

function dibujarPiePagina(
  pag: PDFPage,
  reg: Awaited<ReturnType<PDFDocument['embedFont']>>,
  consecutivo: string,
  paginaActual: number,
  totalPaginas: number
): void {
  const m = 34;
  pag.drawLine({
    start: { x: m, y: 30 },
    end: { x: PW - m, y: 30 },
    thickness: 0.5,
    color: C.grisClaro,
  });
  const izq = limpiarWinAnsi(
    `CONTOSO TIC S.A. · ${FORMATO_ACTA_HABILITACION.referenciaPolitica} · Consecutivo ${consecutivo}`
  );
  pag.drawText(izq, {
    x: m,
    y: 19,
    size: 6.5,
    font: reg,
    color: C.grisTexto,
  });
  const der = `Página ${paginaActual} de ${totalPaginas}`;
  const dw = reg.widthOfTextAtSize(der, 6.5);
  pag.drawText(der, {
    x: PW - m - dw,
    y: 19,
    size: 6.5,
    font: reg,
    color: C.grisTexto,
  });
}

/**
 * Genera los bytes del PDF oficial del Acta de Habilitación (hoja Carta, sin firmas embebidas).
 */
export async function generarActaHabilitacionPdfBytes(
  acta: ActaHabilitacion
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const reg = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const mono = await doc.embedFont(StandardFonts.Courier);

  let logoImg: PDFImage | null = null;
  try {
    logoImg = await doc.embedPng(
      dataUrlABytes(LOGO_ACTA_HABILITACION_DATA_URI)
    );
  } catch {
    logoImg = null;
  }

  const consecutivoMostrar = acta.consecutivo.trim() || 'ACT-USB-000001';

  const L = new Lienzo(doc, reg, bold, mono, {
    margen: 34,
    yInicial: PH - 102,
    margenInferiorReservado: 40,
  });

  // Banda de Consecutivo
  const bandaH = 22;
  const bandaY = L.y - bandaH;
  rectRedondeado(L.pag, L.m, bandaY, L.cw, bandaH, 4, C.verdeFondo);
  L.pag.drawRectangle({
    x: L.m,
    y: bandaY,
    width: L.cw,
    height: bandaH,
    borderColor: C.verdeOsc,
    borderWidth: 0.6,
  });
  L.pag.drawText(limpiarWinAnsi(`CONSECUTIVO: ${consecutivoMostrar}`), {
    x: L.m + 8,
    y: bandaY + 7.5,
    size: 8.6,
    font: bold,
    color: C.verdeOsc,
  });
  const refDerTxt = limpiarWinAnsi('CONTOSO TIC S.A. · POLÍTICA SEG-TIC-01');
  const refDerW = bold.widthOfTextAtSize(refDerTxt, 7.6);
  L.pag.drawText(refDerTxt, {
    x: L.m + L.cw - refDerW - 8,
    y: bandaY + 7.5,
    size: 7.6,
    font: bold,
    color: C.negro,
  });
  L.y = bandaY - 8;

  // 1. Datos del colaborador
  L.seccion('1. Datos del Colaborador', 52);
  L.celdas(
    [
      { k: 'Nombre completo', v: limpiarWinAnsi(acta.colaborador) },
      { k: 'Cédula / CC', v: limpiarWinAnsi(acta.cedula) },
      { k: 'Correo corporativo', v: limpiarWinAnsi(acta.correoColaborador) },
      { k: 'Cargo', v: limpiarWinAnsi(acta.cargo) },
      { k: 'Área / Departamento', v: limpiarWinAnsi(acta.area) },
      { k: 'Sede', v: limpiarWinAnsi(acta.sede) },
    ],
    3,
    22
  );
  L.y -= 4;

  // 2. Datos del equipo (opcional: solo Equipo y Serial)
  L.seccion('2. Datos del Equipo', 30);
  L.celdas(
    [
      { k: 'Nombre del equipo', v: limpiarWinAnsi(acta.equipo) },
      { k: 'Serial / Placa', v: limpiarWinAnsi(acta.serial) },
    ],
    2,
    22
  );
  L.y -= 4;

  // 3. Permisos solicitados y vigencia
  L.seccion('3. Permisos Solicitados y Vigencia', 58);
  const casillasPermisos = PERMISOS_HABILITACION_OPCIONES.map((op) => {
    const marcado = acta.permisos.includes(op);
    const etiqueta =
      op === PERMISO_OTRO && marcado && acta.otroPermiso.trim()
        ? `Otro: ${acta.otroPermiso.trim()}`
        : op;
    return {
      etiqueta: limpiarWinAnsi(L.ajustar(etiqueta, reg, 7.6, L.cw / 2 - 22)),
      marcado,
    };
  });
  L.casillas(casillasPermisos, 2);

  const textoVigencia =
    acta.tipoVigencia === 'Temporal'
      ? `Temporal — Desde ${formatearFechaVigencia(acta.fechaInicio)} hasta ${formatearFechaVigencia(acta.fechaFin)}`
      : 'Indefinida mientras ocupe el cargo';
  L.celdas(
    [
      { k: 'Tipo de vigencia', v: limpiarWinAnsi(acta.tipoVigencia) },
      { k: 'Detalle de vigencia', v: limpiarWinAnsi(textoVigencia) },
      {
        k: 'Jefe inmediato que autoriza',
        v: limpiarWinAnsi(
          [acta.jefeNombre, acta.jefeCorreo ? `(${acta.jefeCorreo})` : '']
            .filter(Boolean)
            .join(' ')
        ),
      },
    ],
    3,
    22
  );
  L.y -= 4;

  // 4. Justificación
  L.seccion('4. Justificación de la Solicitud', 34);
  dibujarCajaObservaciones(
    L,
    limpiarWinAnsi(acta.justificacion),
    'Sin justificación registrada.'
  );
  L.y -= 4;

  // 5. Cláusulas de responsabilidad (Política SEG-TIC-01)
  L.seccion('5. Aceptación de Responsabilidades (Política SEG-TIC-01)', 60);
  const intro = limpiarWinAnsi(
    'Yo, el colaborador identificado en este documento, declaro que comprendo las restricciones de seguridad establecidas en la Política SEG-TIC-01 de Contoso TIC y acepto expresamente las siguientes responsabilidades:'
  );
  const introLineas = L.partir(intro, bold, 7.3, L.cw - 8);
  for (const linea of introLineas) {
    L.asegurar(10);
    L.pag.drawText(linea, {
      x: L.m + 2,
      y: L.y - 8,
      size: 7.3,
      font: bold,
      color: C.negro,
    });
    L.y -= 9.5;
  }
  L.y -= 3;

  for (const cl of CLAUSULAS_RESPONSABILIDAD_HABILITACION) {
    const lineas = L.partir(limpiarWinAnsi(cl.texto), reg, 7.2, L.cw - 20);
    const bloqueH = Math.max(1, lineas.length) * 9.2 + 2.5;
    L.asegurar(bloqueH);
    L.pag.drawText(cl.literal, {
      x: L.m + 4,
      y: L.y - 8,
      size: 7.2,
      font: bold,
      color: C.verdeOsc,
    });
    lineas.forEach((linea, idx) => {
      L.pag.drawText(linea, {
        x: L.m + 18,
        y: L.y - 8 - idx * 9.2,
        size: 7.2,
        font: reg,
        color: C.negro,
      });
    });
    L.y -= bloqueH;
  }
  L.y -= 6;

  // 6. Bloque de firmas (3 espacios en blanco con línea para firma y fecha a mano)
  L.seccion('6. Firmas de Aceptación, Autorización y Habilitación', 118);
  const boxH = 110;
  L.asegurar(boxH + 8);
  const gap = 8;
  const colW = (L.cw - gap * 2) / 3;
  const yTop = L.y;
  const yBot = yTop - boxH;

  const nombreTic =
    acta.responsableTIC.trim() || RESPONSABLE_TIC_ACTA_HABILITACION.nombre;
  const cargoTic = obtenerCargoResponsableTic(nombreTic);
  const cargoJefe = acta.jefeCargo.trim();

  const bloques: Array<{
    titulo: string;
    linea1: string;
    linea2: string;
  }> = [
    {
      titulo: 'COLABORADOR',
      linea1: acta.colaborador || '—',
      linea2: `C.C.: ${acta.cedula || '—'}`,
    },
    {
      titulo: 'JEFE INMEDIATO QUE AUTORIZA',
      linea1: acta.jefeNombre || '—',
      linea2: cargoJefe ? `Cargo: ${cargoJefe}` : '',
    },
    {
      titulo: 'DIRECCIÓN TIC QUE HABILITA',
      linea1: nombreTic,
      linea2: `Cargo: ${cargoTic}`,
    },
  ];

  bloques.forEach((b, idx) => {
    const bx = L.m + idx * (colW + gap);
    L.pag.drawRectangle({
      x: bx,
      y: yBot,
      width: colW,
      height: boxH,
      color: C.blanco,
      borderColor: C.grisBorde,
      borderWidth: 0.6,
    });
    // Franja título
    L.pag.drawRectangle({
      x: bx,
      y: yTop - 15,
      width: colW,
      height: 15,
      color: C.verdeFondo,
    });
    L.pag.drawText(limpiarWinAnsi(b.titulo), {
      x: bx + 6,
      y: yTop - 10.5,
      size: 6.4,
      font: bold,
      color: C.verdeOsc,
    });

    // Espacio en blanco superior + línea para firma manuscrita
    const yLineaFirma = yBot + 42;
    L.pag.drawLine({
      start: { x: bx + 10, y: yLineaFirma },
      end: { x: bx + colW - 10, y: yLineaFirma },
      thickness: 0.6,
      color: hex('#666666'),
    });
    const txtFirma = 'Firma';
    const fw = reg.widthOfTextAtSize(txtFirma, 6);
    L.pag.drawText(txtFirma, {
      x: bx + (colW - fw) / 2,
      y: yLineaFirma - 7.5,
      size: 6,
      font: reg,
      color: C.grisTexto,
    });

    // Nombre y cédula/cargo impresos (omitir línea de cargo si está vacía sin dejar espacio raro)
    const l1 = L.ajustar(limpiarWinAnsi(b.linea1), bold, 6.8, colW - 12);
    L.pag.drawText(l1, {
      x: bx + 6,
      y: yBot + 24,
      size: 6.8,
      font: bold,
      color: C.negro,
    });
    const tieneLinea2 = Boolean(b.linea2.trim());
    if (tieneLinea2) {
      const l2 = L.ajustar(limpiarWinAnsi(b.linea2), reg, 6.6, colW - 12);
      L.pag.drawText(l2, {
        x: bx + 6,
        y: yBot + 14.5,
        size: 6.6,
        font: reg,
        color: C.grisTexto,
      });
    }

    // Línea de Fecha para llenar a mano
    const yFecha = tieneLinea2 ? yBot + 5.5 : yBot + 14.5;
    const yLineaFecha = tieneLinea2 ? yBot + 5 : yBot + 14;
    const lblFecha = 'Fecha:';
    L.pag.drawText(lblFecha, {
      x: bx + 6,
      y: yFecha,
      size: 6.6,
      font: reg,
      color: C.grisTexto,
    });
    const lblW = reg.widthOfTextAtSize(lblFecha, 6.6);
    L.pag.drawLine({
      start: { x: bx + 6 + lblW + 3, y: yLineaFecha },
      end: { x: bx + colW - 8, y: yLineaFecha },
      thickness: 0.5,
      color: hex('#888888'),
    });
  });

  // Estampar encabezado oficial Contoso TIC y pie de página con conteo real de páginas
  const paginas = doc.getPages();
  const totalPaginas = paginas.length;
  paginas.forEach((pag, idx) => {
    dibujarEncabezadoFormatoContoso(
      pag,
      logoImg,
      bold,
      reg,
      consecutivoMostrar,
      acta.fechaEmision,
      idx + 1,
      totalPaginas
    );
    dibujarPiePagina(pag, reg, consecutivoMostrar, idx + 1, totalPaginas);
  });

  return doc.save();
}

export async function descargarActaHabilitacionPdf(
  acta: ActaHabilitacion
): Promise<Uint8Array> {
  const bytes = await generarActaHabilitacionPdfBytes(acta);
  const nombreSeguro = (acta.colaborador || 'Colaborador')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 40);
  const nombreArchivo = `${acta.consecutivo || 'ACT-USB'}_${nombreSeguro || 'CONTOSO'}.pdf`;
  descargarPdf(bytes, nombreArchivo);
  return bytes;
}
