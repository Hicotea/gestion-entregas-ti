/**
 * Acta de Entrega en PDF, generada 100 % en el navegador con pdf-lib (JavaScript puro).
 * No usa WebAssembly, fetch, Web Workers, iframes ni recursos externos, por lo que
 * funciona bajo la CSP por defecto de las code apps de Power Apps.
 *
 * Solo fuentes integradas del PDF (Helvetica, Helvetica-Bold, Helvetica-Oblique, Courier-Bold).
 * El logo se recibe como data URI (import logo from '../assets/logo-contoso.png?inline').
 */
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import type { PDFFont, PDFImage, PDFPage } from 'pdf-lib';
import {
  FIRMA_RESPONSABLE_TIC_DATA_URI,
  RESPONSABLE_TIC_CARGO,
  RESPONSABLE_TIC_NOMBRE,
} from './firmaResponsableTic';

/* ======================================================================== */
/*  Tipos                                                                   */
/* ======================================================================== */

export const SIN_SERIE_TXT = 'Sin serie visible';

export interface FilaPeriferico {
  elemento: string; // "Mouse", "Teclado del combo"...
  descripcion: string; // producto, "No incluye" o "Incluido en el combo"
  serie: string; // '' si no aplica; SIN_SERIE_TXT si no hay serie visible
  marcado: boolean;
  sub?: boolean; // fila sangrada (parte de un combo)
}

export interface ItemCasilla {
  nombre: string;
  marcado: boolean;
  detalle?: string;
}

export interface ActaPdfData {
  codigo: string; // ACTA-{PLACA}-R{n}
  revision: number;
  fechaEntrega: string; // dd/MM/yyyy
  generadaPor: string;
  generadaEn: string; // dd/MM/yyyy HH:mm
  reimpresion?: boolean;
  usuario: {
    nombres: string;
    cedula: string;
    cargo: string;
    area: string;
    centroOperativo: string;
    ubicacion: string;
    correo: string;
    telefono: string;
    propietario: string;
  };
  equipo: {
    placa: string;
    nombreEquipo: string;
    serie: string;
    marca: string;
    referencia: string;
    procesador: string;
    disco: string;
    ram: string;
    tamanoPantalla: string;
  };
  perifericos: FilaPeriferico[];
  accesorios: ItemCasilla[];
  monitor: { marca: string; activo: string; tamano: string; serie: string; placa: string };
  software: ItemCasilla[];
  observaciones: string;
  declaracion: string;
  responsableTic: { nombre: string; cargo: string };
  recibe: { nombre: string; cedula: string };
}

/** Campos de Relacion-Entregas que intervienen en la sección de periféricos. */
export interface EntregaPerifericos {
  diadema?: string | null;
  mouse?: string | null;
  teclado?: string | null;  
  base?: string | null;
  serieDiadema?: string | null;
  serieMouse?: string | null;
  serieTeclado?: string | null;
  comboEntregado?: string | null;
  serieCaja?: string | null;
}

/* ======================================================================== */
/*  Reglas de periféricos                                                   */
/* ======================================================================== */

function vacio(v: string | null | undefined): boolean {
  return !v || v.trim() === '';
}

function sinProducto(v: string | null | undefined): boolean {
  return vacio(v) || /^no incluye$/i.test((v ?? '').trim());
}

function textoSerie(v: string | null | undefined): string {
  const s = (v ?? '').trim();
  if (s === '') return '';
  if (/^sin serie( visible)?$/i.test(s)) return SIN_SERIE_TXT;
  return s;
}

function fila(elemento: string, producto: string | null | undefined, serie: string | null | undefined): FilaPeriferico {
  if (sinProducto(producto)) return { elemento, descripcion: 'No incluye', serie: '', marcado: false };
  return { elemento, descripcion: (producto ?? '').trim(), serie: textoSerie(serie), marcado: true };
}

/** Construye las filas de la tabla de periféricos según las reglas del acta. */
export function construirFilasPerifericos(e: EntregaPerifericos): FilaPeriferico[] {
  const filas: FilaPeriferico[] = [];
  if (!vacio(e.comboEntregado)) {
    filas.push({
      elemento: 'Combo teclado + mouse (caja)',
      descripcion: (e.comboEntregado ?? '').trim(),
      serie: textoSerie(e.serieCaja),
      marcado: true,
    });
    filas.push({
      elemento: 'Teclado del combo',
      descripcion: 'Incluido en el combo',
      serie: textoSerie(e.serieTeclado),
      marcado: true,
      sub: true,
    });
    filas.push({
      elemento: 'Mouse del combo',
      descripcion: 'Incluido en el combo',
      serie: textoSerie(e.serieMouse),
      marcado: true,
      sub: true,
    });
  } else {
    filas.push(fila('Teclado', e.teclado, e.serieTeclado));
    filas.push(fila('Mouse', e.mouse, e.serieMouse));
  }
  filas.push(fila('Diadema', e.diadema, e.serieDiadema));
  filas.push(fila('Base para portátil', e.base, null)); // la base no lleva serie
  return filas;
}

/* ======================================================================== */
/*  Utilidades de texto y archivo                                           */
/* ======================================================================== */

export function nombreArchivoActa(responsable: string, revision?: number): string {
  const limpio = (responsable || 'Sin nombre')
    // eslint-disable-next-line no-control-regex
    .replace(/[\\/:*?"<>|\u0000-\u001F]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return `Acta de Entrega - ${limpio || 'Sin nombre'}${revision ? ` - R${revision}` : ''}.pdf`;
}

export function descargarPdf(bytes: Uint8Array, nombreArchivo: string): void {
  const blob = new Blob([bytes as unknown as BlobPart], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nombreArchivo;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 15000);
}

/* ======================================================================== */
/*  Dibujo                                                                  */
/* ======================================================================== */

const W = 595.28;
const H = 841.89;
const M = 28;
const CW = W - 2 * M;

/** Tamaño de la firma del Responsable TIC tal como aparece en el acta de referencia. */
const FIRMA_TIC_ANCHO = 131.1556;
const FIRMA_TIC_ALTO = 26;

function hex(h: string) {
  const n = parseInt(h.slice(1), 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

const NEGRO = hex('#1C1C1B');
const VERDE = hex('#61B22E');
const VERDE_OSC = hex('#439750');
const VERDE_50 = hex('#EFF7E9');
const GRIS = hex('#6B6B68');
const LINEA = hex('#D5D5D1');
const ALT = hex('#F6F6F4');
const GRIS_CLARO = hex('#C9C9C5');
const BLANCO = rgb(1, 1, 1);

interface Fuentes {
  reg: PDFFont;
  neg: PDFFont;
  obl: PDFFont;
  cour: PDFFont;
}

const soportados = new WeakMap<PDFFont, Set<number>>();

function juego(font: PDFFont): Set<number> {
  let s = soportados.get(font);
  if (!s) {
    s = new Set(font.getCharacterSet());
    soportados.set(font, s);
  }
  return s;
}

/** Deja solo caracteres que la fuente puede dibujar (evita errores con tabs, saltos, emojis, etc.). */
function seguro(font: PDFFont, texto: string | null | undefined): string {
  const set = juego(font);
  let out = '';
  // eslint-disable-next-line no-control-regex
  const base = (texto ?? '').replace(/[\u200B-\u200D\uFEFF]/g, '').replace(/[\u0000-\u001F\u007F]+/g, ' ');
  for (const ch of base) {
    const cp = ch.codePointAt(0) ?? 63;
    if (set.has(cp)) {
      out += ch;
      continue;
    }
    const sinTilde = ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const ok = sinTilde !== '' && sinTilde !== ch && [...sinTilde].every((c) => set.has(c.codePointAt(0) ?? -1));
    out += ok ? sinTilde : '?';
  }
  return out.replace(/ {2,}/g, ' ').trim();
}

class Lienzo {
  page: PDFPage;
  f: Fuentes;

  constructor(page: PDFPage, f: Fuentes) {
    this.page = page;
    this.f = f;
  }

  ancho(font: PDFFont, size: number, s: string): number {
    return font.widthOfTextAtSize(s, size);
  }

  /** Recorta con "…" hasta que quepa. */
  recortar(font: PDFFont, size: number, s: string, maxW: number): string {
    if (this.ancho(font, size, s) <= maxW) return s;
    let t = s;
    while (t.length > 1 && this.ancho(font, size, t + '…') > maxW) t = t.slice(0, -1);
    return t.trimEnd() + '…';
  }

  /** Reduce el tamaño (hasta minSize) y, si aún no cabe, recorta con "…". */
  ajustar(font: PDFFont, size: number, minSize: number, s: string, maxW: number): { t: string; size: number } {
    let sz = size;
    while (sz > minSize && this.ancho(font, sz, s) > maxW) sz = Math.max(minSize, sz - 0.4);
    return { t: this.recortar(font, sz, s, maxW), size: sz };
  }

  partir(font: PDFFont, size: number, texto: string, maxW: number): string[] {
    const lineas: string[] = [];
    for (const parrafo of (texto ?? '').split(/\r?\n/)) {
      const palabras = seguro(font, parrafo).split(' ').filter(Boolean);
      let linea = '';
      for (const p of palabras) {
        const prueba = linea ? `${linea} ${p}` : p;
        if (this.ancho(font, size, prueba) <= maxW) {
          linea = prueba;
          continue;
        }
        if (linea) lineas.push(linea);
        let resto = p;
        while (this.ancho(font, size, resto) > maxW && resto.length > 1) {
          let i = resto.length;
          while (i > 1 && this.ancho(font, size, resto.slice(0, i)) > maxW) i--;
          lineas.push(resto.slice(0, i));
          resto = resto.slice(i);
        }
        linea = resto;
      }
      lineas.push(linea);
    }
    while (lineas.length > 0 && lineas[lineas.length - 1] === '') lineas.pop();
    return lineas;
  }

  texto(
    x: number,
    y: number,
    s: string,
    font: PDFFont,
    size: number,
    color = NEGRO,
    alinear: 'l' | 'r' | 'c' = 'l',
  ): void {
    const t = seguro(font, s);
    if (t === '') return;
    const w = this.ancho(font, size, t);
    const px = alinear === 'r' ? x - w : alinear === 'c' ? x - w / 2 : x;
    this.page.drawText(t, { x: px, y, size, font, color });
  }

  rect(x: number, y: number, w: number, h: number, relleno?: ReturnType<typeof rgb>, borde?: ReturnType<typeof rgb>, grosor = 0.6): void {
    this.page.drawRectangle({
      x,
      y,
      width: w,
      height: h,
      color: relleno,
      borderColor: borde,
      borderWidth: borde ? grosor : 0,
    });
  }

  linea(x1: number, y1: number, x2: number, y2: number, color = LINEA, grosor = 0.6): void {
    this.page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: grosor, color });
  }

  rectRedondeado(x: number, y: number, w: number, h: number, r: number, color: ReturnType<typeof rgb>): void {
    const p = `M ${r} 0 L ${w - r} 0 Q ${w} 0 ${w} ${r} L ${w} ${h - r} Q ${w} ${h} ${w - r} ${h} L ${r} ${h} Q 0 ${h} 0 ${h - r} L 0 ${r} Q 0 0 ${r} 0 Z`;
    this.page.drawSvgPath(p, { x, y: y + h, color, borderWidth: 0 });
  }

  casilla(x: number, y: number, marcada: boolean, sz = 8): void {
    this.rect(x, y, sz, sz, undefined, NEGRO, 0.8);
    if (marcada) {
      this.linea(x + 1.6, y + sz / 2, x + sz * 0.42, y + 1.8, VERDE_OSC, 1.6);
      this.linea(x + sz * 0.42, y + 1.8, x + sz - 1, y + sz - 1.5, VERDE_OSC, 1.6);
    }
  }

  seccion(y: number, titulo: string): number {
    this.rect(M, y - 12, 3, 12, VERDE);
    this.texto(M + 8, y - 9, titulo, this.f.neg, 8.5, NEGRO);
    const w = this.ancho(this.f.neg, 8.5, seguro(this.f.neg, titulo));
    this.linea(M + 8 + w + 6, y - 6, M + CW, y - 6);
    return y - 18;
  }

  /** Cuadrícula de etiqueta + valor. Devuelve la nueva y. */
  celdas(y: number, items: Array<[string, string]>, cols: number, rh = 24): number {
    const cw = CW / cols;
    const filas = Math.ceil(items.length / cols);
    items.forEach(([etiqueta, valor], i) => {
      const r = Math.floor(i / cols);
      const k = i % cols;
      const x = M + k * cw;
      const yy = y - r * rh;
      this.rect(x, yy - rh, cw, rh, (r + k) % 2 === 0 ? ALT : BLANCO, LINEA);
      this.texto(x + 5, yy - 8.5, etiqueta.toUpperCase(), this.f.reg, 5.8, GRIS);
      const v = seguro(this.f.neg, valor);
      const maxW = cw - 10;
      if (this.ancho(this.f.neg, 8.2, v) <= maxW) {
        this.texto(x + 5, yy - 19, v, this.f.neg, 8.2);
      } else if (this.ancho(this.f.neg, 6.8, v) <= maxW) {
        this.texto(x + 5, yy - 19, v, this.f.neg, 6.8);
      } else {
        const ls = this.partir(this.f.neg, 6.2, v, maxW);
        if (ls.length > 2) ls[1] = this.recortar(this.f.neg, 6.2, ls.slice(1).join(' '), maxW);
        this.texto(x + 5, yy - 16, ls[0] ?? '', this.f.neg, 6.2);
        this.texto(x + 5, yy - 22.2, ls[1] ?? '', this.f.neg, 6.2);
      }
    });
    return y - filas * rh - 8;
  }

  /** Casillas en 4 columnas, con detalle opcional entre paréntesis. */
  casillas(y: number, items: ItemCasilla[], rh: number, tam: number, tamDetalle: number): number {
    const cw = CW / 4;
    items.forEach((it, i) => {
      const r = Math.floor(i / 4);
      const k = i % 4;
      const x = M + k * cw + 2;
      const yy = y - r * rh;
      this.casilla(x, yy - 8.2, it.marcado, 7);
      const nombre = seguro(this.f.reg, it.nombre);
      const maxNombre = cw - 16;
      const n = this.ajustar(this.f.reg, tam, 6, nombre, maxNombre);
      this.texto(x + 11, yy - 6.4, n.t, this.f.reg, n.size);
      const det = (it.detalle ?? '').trim();
      if (det !== '' && det.toLowerCase() !== 'ok') {
        const usado = this.ancho(this.f.reg, n.size, n.t) + 3;
        const libre = cw - 16 - usado;
        if (libre > 12) {
          const d = this.ajustar(this.f.obl, tamDetalle, 5.4, `(${seguro(this.f.obl, det)})`, libre);
          this.texto(x + 11 + usado, yy - 6.4, d.t, this.f.obl, d.size, GRIS);
        }
      }
    });
    return y - Math.ceil(items.length / 4) * rh;
  }
}

function pie(l: Lienzo, d: ActaPdfData, pagina: number, total: number): void {
  l.linea(M, 30, M + CW, 30);
  const izq = `${d.codigo}  ·  Revisión ${d.revision}  ·  Generada por ${d.generadaPor} el ${d.generadaEn}${
    d.reimpresion ? '  ·  Reimpresión' : ''
  }${total > 1 ? `  ·  Página ${pagina} de ${total}` : ''}`;
  const a = l.ajustar(l.f.reg, 6.6, 5.4, seguro(l.f.reg, izq), CW - 190);
  l.texto(M, 19, a.t, l.f.reg, a.size, GRIS);
  l.texto(W - M, 19, 'Eda: Plataforma de Aplicaciones TIC', l.f.reg, 6.6, GRIS, 'r');
}

/* ======================================================================== */
/*  Generación                                                              */
/* ======================================================================== */

export async function generarActaPdf(d: ActaPdfData, logoDataUri?: string): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(`Acta de Entrega - ${d.codigo}`);
  doc.setAuthor('Eda: Plataforma de Aplicaciones TIC');
  doc.setCreator('Eda: Plataforma de Aplicaciones TIC');
  doc.setProducer('pdf-lib');

  const f: Fuentes = {
    reg: await doc.embedFont(StandardFonts.Helvetica),
    neg: await doc.embedFont(StandardFonts.HelveticaBold),
    obl: await doc.embedFont(StandardFonts.HelveticaOblique),
    cour: await doc.embedFont(StandardFonts.CourierBold),
  };

  let logo: PDFImage | null = null;
  if (logoDataUri) {
    try {
      logo = await doc.embedPng(logoDataUri);
    } catch {
      logo = null; // sin logo, pero el acta se genera igual
    }
  }

  let firma: PDFImage | null = null;
  try {
    firma = await doc.embedPng(FIRMA_RESPONSABLE_TIC_DATA_URI);
  } catch (error) {
    console.error('[FIRMA]', error);
    firma = null; // sin firma, pero el acta se genera igual
  }

  const page = doc.addPage([W, H]);
  const l = new Lienzo(page, f);

  /* ---------- Encabezado ---------- */
  l.rect(0, H - 62, W, 62, NEGRO);
  l.rect(0, H - 65, W, 3, VERDE);
  let tx = M;
  if (logo) {
    l.rectRedondeado(M, H - 44, 74, 34, 4, BLANCO);
    const cajaW = 62;
    const cajaH = 24;
    const esc = Math.min(cajaW / logo.width, cajaH / logo.height);
    const lw = logo.width * esc;
    const lh = logo.height * esc;
    page.drawImage(logo, { x: M + 6 + (cajaW - lw) / 2, y: H - 39 + (cajaH - lh) / 2, width: lw, height: lh });
    tx = M + 88;
  }
  l.texto(tx, H - 30, 'ACTA DE ENTREGA', f.neg, 15, BLANCO);
  l.texto(tx, H - 46, 'Contoso TIC  ·  Servicios Corporativos de Tecnología', f.reg, 7.6, GRIS_CLARO);
  const cod = l.ajustar(f.neg, 13, 8, seguro(f.neg, d.codigo), W - M - 425);
  l.texto(W - M, H - 27, cod.t, f.neg, cod.size, VERDE, 'r');
  l.texto(W - M, H - 42, `Fecha de entrega: ${d.fechaEntrega}`, f.reg, 8, BLANCO, 'r');
  l.texto(W - M, H - 53, `Revisión ${d.revision}`, f.reg, 7, GRIS_CLARO, 'r');

  let y = H - 80;

  /* ---------- 1. Usuario ---------- */
  const u = d.usuario;
  y = l.seccion(y, '1. DATOS DEL USUARIO');
  y = l.celdas(
    y,
    [
      ['Nombres y apellidos', u.nombres],
      ['Cédula', u.cedula],
      ['Cargo', u.cargo],
      ['Área / Dependencia', u.area],
      ['Centro operativo', u.centroOperativo],
      ['Ubicación', u.ubicacion],
      ['Correo', u.correo],
      ['Teléfono', u.telefono],
      ['Propietario del equipo', u.propietario],
    ],
    3,
  );

  /* ---------- 2. Equipo ---------- */
  const e = d.equipo;
  y = l.seccion(y, '2. EQUIPO ENTREGADO');
  y = l.celdas(
    y,
    [
      ['Placa TIC / N.º activo', e.placa],
      ['Nombre del equipo', e.nombreEquipo],
      ['Serie del equipo', e.serie],
      ['Marca', e.marca],
      ['Referencia', e.referencia],
      ['Procesador', e.procesador],
      ['Disco duro', e.disco],
      ['Memoria RAM', e.ram],
      ['Tamaño de pantalla', e.tamanoPantalla],
    ],
    3,
  );

  /* ---------- 3. Periféricos ---------- */
  y = l.seccion(y, '3. PERIFÉRICOS');
  const colX = [M, M + 190, M + 330];
  const hh = 14;
  const rh = 15;
  l.rect(M, y - hh, CW, hh, NEGRO);
  l.texto(M + 22, y - 9.8, 'ELEMENTO', f.neg, 6.8, BLANCO);
  l.texto((colX[1] ?? 0) + 4, y - 9.8, 'DESCRIPCIÓN', f.neg, 6.8, BLANCO);
  l.texto((colX[2] ?? 0) + 4, y - 9.8, 'SERIE', f.neg, 6.8, BLANCO);
  y -= hh;
  d.perifericos.forEach((p, i) => {
    l.rect(M, y - rh, CW, rh, i % 2 === 0 ? ALT : BLANCO, LINEA);
    const sub = p.sub === true;
    l.casilla(M + (sub ? 16 : 6), y - rh + 3.5, p.marcado, 8);
    l.texto(M + (sub ? 32 : 22), y - 10, p.elemento, sub ? f.reg : f.neg, 7.8);
    const desc = l.ajustar(f.reg, 7.8, 6.2, seguro(f.reg, p.descripcion), 132);
    l.texto((colX[1] ?? 0) + 4, y - 10, desc.t, f.reg, desc.size, p.marcado ? NEGRO : GRIS);
    if (p.serie === SIN_SERIE_TXT) {
      l.texto((colX[2] ?? 0) + 4, y - 10, SIN_SERIE_TXT, f.obl, 7.2, GRIS);
    } else if (p.serie !== '') {
      const s = l.ajustar(f.cour, 8, 6, seguro(f.cour, p.serie), M + CW - (colX[2] ?? 0) - 10);
      l.texto((colX[2] ?? 0) + 4, y - 10, s.t, f.cour, s.size);
    }
    y -= rh;
  });
  y -= 7;
  l.texto(M, y - 3, 'OTROS ACCESORIOS', f.reg, 5.8, GRIS);
  y -= 9;
  y = l.casillas(y, d.accesorios, 13, 7.6, 7) - 6;

  /* ---------- 4. Monitor ---------- */
  const m = d.monitor;
  y = l.seccion(y, '4. PANTALLA / MONITOR');
  y = l.celdas(
    y,
    [
      ['Marca', m.marca],
      ['N.º activo', m.activo],
      ['Tamaño', m.tamano],
      ['Serie', m.serie],
      ['Placa TIC', m.placa],
    ],
    5,
  );

  /* ---------- 5. Software ---------- */
  y = l.seccion(y, '5. SOFTWARE Y CONFIGURACIÓN (REVISADO POR TI)');
  y = l.casillas(y, d.software, 12.5, 7.2, 6.6) - 8;

  /* ---------- 6. Observaciones ---------- */
  y = l.seccion(y, '6. OBSERVACIONES');
  const lineasObs = l.partir(f.reg, 8, d.observaciones ?? '', CW - 12);
  const hayAnexo = lineasObs.length > 4;
  const visibles = hayAnexo ? lineasObs.slice(0, 3) : lineasObs;
  const nLineas = visibles.length + (hayAnexo ? 1 : 0);
  const altoObs = Math.max(30, 11 + Math.max(0, nLineas - 1) * 9.8 + 7);
  l.rect(M, y - altoObs, CW, altoObs, BLANCO, LINEA);
  visibles.forEach((t, i) => l.texto(M + 6, y - 11 - i * 9.8, t, f.reg, 8));
  if (hayAnexo) l.texto(M + 6, y - 11 - visibles.length * 9.8, 'Ver anexo de observaciones en la página 2.', f.obl, 8, GRIS);
  y -= altoObs + 8;

  /* ---------- Declaración ---------- */
  const lineasDecl = l.partir(f.reg, 6.9, d.declaracion ?? '', CW - 16);
  const altoDecl = Math.max(24, lineasDecl.length * 8.6 + 8);
  l.rect(M, y - altoDecl, CW, altoDecl, VERDE_50);
  l.rect(M, y - altoDecl, 2.5, altoDecl, VERDE);
  const arranque = y - (altoDecl - lineasDecl.length * 8.6) / 2 - 6.4;
  lineasDecl.forEach((t, i) => l.texto(M + 8, arranque - i * 8.6, t, f.reg, 6.9));
  y -= altoDecl + 10;

  /* ---------- Firmas ---------- */
  const bw = (CW - 14) / 2;
  const cajas: Array<[string, string, string]> = [
    ['RESPONSABLE TIC', RESPONSABLE_TIC_NOMBRE, RESPONSABLE_TIC_CARGO],
    ['QUIEN RECIBE', d.recibe.nombre, d.recibe.cedula.trim() ? `C.C. ${d.recibe.cedula.trim()}` : ''],
  ];
  cajas.forEach(([rol, nombre, sub], i) => {
    const x = M + i * (bw + 14);
    l.rect(x, y - 80, bw, 80, BLANCO, LINEA);
    l.rect(x, y - 12, bw, 12, NEGRO);
    l.texto(x + 6, y - 8.6, rol, f.neg, 6.8, BLANCO);
    l.linea(x + 14, y - 62, x + bw - 14, y - 62, NEGRO, 0.7);
    const n = l.ajustar(f.neg, 7.6, 6, seguro(f.neg, nombre), bw - 24);
    l.texto(x + bw / 2, y - 70, n.t, f.neg, n.size, NEGRO, 'c');
    const s = l.ajustar(f.reg, 6.8, 5.6, seguro(f.reg, sub), bw - 24);
    l.texto(x + bw / 2, y - 77.5, s.t, f.reg, s.size, GRIS, 'c');
  });

  // La firma se dibuja al final, encima de la caja y la línea del Responsable TIC.
  if (firma) {
    page.drawImage(firma, {
      x: M + (bw - FIRMA_TIC_ANCHO) / 2,
      y: y - 59,
      width: FIRMA_TIC_ANCHO,
      height: FIRMA_TIC_ALTO,
    });
  }

  /* ---------- Anexo de observaciones ---------- */
  const paginas: PDFPage[] = [page];
  if (hayAnexo) {
    const lineasAnexo = l.partir(f.reg, 9.5, d.observaciones ?? '', CW);
    const porPagina = 58;
    for (let ini = 0; ini < lineasAnexo.length; ini += porPagina) {
      const pg = doc.addPage([W, H]);
      paginas.push(pg);
      const la = new Lienzo(pg, f);
      la.rect(0, H - 40, W, 40, NEGRO);
      la.rect(0, H - 43, W, 3, VERDE);
      la.texto(M, H - 25, 'ANEXO DE OBSERVACIONES', f.neg, 12, BLANCO);
      la.texto(W - M, H - 25, d.codigo, f.neg, 10, VERDE, 'r');
      lineasAnexo
        .slice(ini, ini + porPagina)
        .forEach((t, i) => la.texto(M, H - 70 - i * 12.5, t, f.reg, 9.5));
    }
  }
  paginas.forEach((pg, i) => pie(new Lienzo(pg, f), d, i + 1, paginas.length));

  return doc.save();
}
