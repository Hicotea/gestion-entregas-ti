/**
 * Primitivas y bloques compartidos para la generación de actas en PDF
 * (Acta de Entrega y Acta de Devolución — Contoso TIC · Gestión TIC).
 */
import { rgb } from 'pdf-lib';
import type { PDFDocument, PDFFont, PDFImage, PDFPage, RGB } from 'pdf-lib';

export type { RGB };

export const PW = 612; // Carta: 8.5 in (215.9 mm)
export const PH = 792; // Carta: 11 in (279.4 mm)

/** Convierte milímetros a puntos PDF (1 in = 25.4 mm = 72 pt). */
export const mm = (v: number): number => (v * 72) / 25.4;

export const hex = (h: string): RGB => {
  const n = parseInt(h.replace('#', ''), 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};

export const C = {
  negro: hex('#1C1C1B'),
  verde: hex('#61B22E'),
  verdeOsc: hex('#439750'),
  verdeFondo: hex('#EFF7E9'),
  grisTexto: hex('#6B6B68'),
  grisClaro: hex('#D5D5D1'),
  grisClarito: hex('#F6F6F4'),
  grisBorde: hex('#D5D5D1'),
  blanco: hex('#FFFFFF'),
};

export interface RejillaItem {
  k: string;
  v: string;
}

export interface CasillaVerificacionItem {
  etiqueta: string;
  marcado: boolean;
}

export interface BloqueFirmaPdf {
  titulo: string;
  l1: string;
  l2: string;
  firmaImg?: PDFImage | null;
}

/** Dibuja un rectángulo relleno con esquinas redondeadas mediante drawSvgPath. */
export function rectRedondeado(
  pag: PDFPage,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  color: RGB
): void {
  const p = `M ${r} 0 L ${w - r} 0 Q ${w} 0 ${w} ${r} L ${w} ${h - r} Q ${w} ${h} ${w - r} ${h} L ${r} ${h} Q 0 ${h} 0 ${h - r} L 0 ${r} Q 0 0 ${r} 0 Z`;
  pag.drawSvgPath(p, { x, y: y + h, color, borderWidth: 0 });
}

export interface LienzoOpciones {
  margen?: number;
  yInicial?: number;
  margenInferiorReservado?: number;
  onNuevaPagina?: (pag: PDFPage) => void;
}

export class Lienzo {
  doc: PDFDocument;
  reg: PDFFont;
  bold: PDFFont;
  mono: PDFFont;
  pag!: PDFPage;
  y = 0;
  readonly m: number;
  readonly cw: number;
  readonly yInicial: number;
  readonly margenInferiorReservado: number;
  private readonly onNuevaPagina?: (pag: PDFPage) => void;

  constructor(
    doc: PDFDocument,
    reg: PDFFont,
    bold: PDFFont,
    mono: PDFFont,
    opciones?: LienzoOpciones
  ) {
    this.doc = doc;
    this.reg = reg;
    this.bold = bold;
    this.mono = mono;
    this.m = opciones?.margen ?? 34;
    this.cw = PW - this.m * 2;
    this.yInicial = opciones?.yInicial ?? PH - 80;
    this.margenInferiorReservado = opciones?.margenInferiorReservado ?? 42;
    this.onNuevaPagina = opciones?.onNuevaPagina;
    this.nuevaPagina();
  }

  nuevaPagina(): void {
    this.pag = this.doc.addPage([PW, PH]);
    this.y = this.yInicial;
    this.onNuevaPagina?.(this.pag);
  }

  asegurar(alto: number): void {
    if (this.y - alto < this.m + this.margenInferiorReservado) {
      this.nuevaPagina();
    }
  }

  /** Barra de título de sección con acento verde a la izquierda y línea horizontal. */
  seccion(titulo: string, altoMinimoContenido = 24): void {
    const h = 14;
    this.asegurar(h + altoMinimoContenido);
    const y = this.y - h;
    this.pag.drawRectangle({
      x: this.m,
      y: y + 2,
      width: 2.2,
      height: 10,
      color: C.verde,
    });
    const texto = titulo.toUpperCase();
    this.pag.drawText(texto, {
      x: this.m + 7,
      y: y + 4.5,
      size: 8.5,
      font: this.bold,
      color: C.negro,
    });
    const tw = this.bold.widthOfTextAtSize(texto, 8.5);
    this.pag.drawLine({
      start: { x: this.m + 7 + tw + 6, y: y + 7.5 },
      end: { x: this.m + this.cw, y: y + 7.5 },
      thickness: 0.6,
      color: C.grisClaro,
    });
    this.y = y - 2;
  }

  /** Rejilla de campos etiqueta/valor con filas alternadas #F6F6F4 / #FFFFFF y bordes #D5D5D1. */
  celdas(items: RejillaItem[], cols = 3, rowH = 22): void {
    const filas = Math.ceil(items.length / cols);
    const totalH = filas * rowH;
    this.asegurar(totalH + 6);
    const colW = this.cw / cols;
    const yTop = this.y;

    for (let r = 0; r < filas; r++) {
      this.pag.drawRectangle({
        x: this.m,
        y: yTop - (r + 1) * rowH,
        width: this.cw,
        height: rowH,
        color: r % 2 === 0 ? C.grisClarito : C.blanco,
      });
    }

    this.pag.drawRectangle({
      x: this.m,
      y: yTop - totalH,
      width: this.cw,
      height: totalH,
      borderColor: C.grisBorde,
      borderWidth: 0.5,
    });

    for (let r = 1; r < filas; r++) {
      const ly = yTop - r * rowH;
      this.pag.drawLine({
        start: { x: this.m, y: ly },
        end: { x: this.m + this.cw, y: ly },
        thickness: 0.5,
        color: C.grisBorde,
      });
    }
    for (let c = 1; c < cols; c++) {
      const lx = this.m + c * colW;
      this.pag.drawLine({
        start: { x: lx, y: yTop - totalH },
        end: { x: lx, y: yTop },
        thickness: 0.5,
        color: C.grisBorde,
      });
    }

    items.forEach((it, idx) => {
      const r = Math.floor(idx / cols);
      const c = idx % cols;
      const cx = this.m + c * colW + 5;
      const cy = yTop - r * rowH;
      this.pag.drawText(it.k.toUpperCase(), {
        x: cx,
        y: cy - 8,
        size: 5.8,
        font: this.reg,
        color: C.grisTexto,
      });
      const val = this.ajustar(it.v || '—', this.bold, 8.2, colW - 10);
      this.pag.drawText(val, {
        x: cx,
        y: cy - 18,
        size: 8.2,
        font: this.bold,
        color: C.negro,
      });
    });

    this.y = yTop - totalH - 3;
  }

  /** Rejilla de casillas de verificación en N columnas. */
  casillas(items: CasillaVerificacionItem[], cols = 4): void {
    const filas = Math.ceil(items.length / cols);
    const rowH = 12.8;
    const totalH = filas * rowH + 5;
    this.asegurar(totalH + 4);
    const yTop = this.y;
    const colW = this.cw / cols;

    this.pag.drawRectangle({
      x: this.m,
      y: yTop - totalH,
      width: this.cw,
      height: totalH,
      color: C.blanco,
      borderColor: C.grisBorde,
      borderWidth: 0.5,
    });

    items.forEach((it, idx) => {
      const r = Math.floor(idx / cols);
      const c = idx % cols;
      const x = this.m + c * colW + 6;
      const y = yTop - (r + 1) * rowH;
      this.casilla(x, y, it.etiqueta, it.marcado);
    });

    this.y = yTop - totalH - 3;
  }

  casilla(x: number, y: number, etiqueta: string, marcado: boolean): void {
    this.pag.drawRectangle({
      x,
      y: y + 1,
      width: 7,
      height: 7,
      color: marcado ? C.verdeFondo : C.blanco,
      borderColor: marcado ? C.verdeOsc : hex('#999999'),
      borderWidth: 0.7,
    });
    if (marcado) {
      this.pag.drawLine({
        start: { x: x + 1.4, y: y + 4.4 },
        end: { x: x + 3.1, y: y + 2.6 },
        thickness: 1.1,
        color: C.verdeOsc,
      });
      this.pag.drawLine({
        start: { x: x + 3.1, y: y + 2.6 },
        end: { x: x + 6.0, y: y + 7.2 },
        thickness: 1.1,
        color: C.verdeOsc,
      });
    }
    this.pag.drawText(etiqueta, {
      x: x + 11,
      y: y + 2.2,
      size: 7.6,
      font: this.reg,
      color: C.negro,
    });
  }

  /** Parte un texto en varias líneas que quepan en maxW. */
  partir(texto: string, fuente: PDFFont, tam: number, maxW: number): string[] {
    const limpio = (texto || '').replace(/\r/g, '').trim();
    if (!limpio) return [];
    const parrafos = limpio.split('\n');
    const lineas: string[] = [];
    for (const p of parrafos) {
      const palabras = p.split(/\s+/).filter(Boolean);
      let actual = '';
      for (const pal of palabras) {
        const cand = actual ? `${actual} ${pal}` : pal;
        if (fuente.widthOfTextAtSize(cand, tam) <= maxW) {
          actual = cand;
        } else {
          if (actual) lineas.push(actual);
          if (fuente.widthOfTextAtSize(pal, tam) > maxW) {
            let trozo = '';
            for (const ch of pal) {
              if (fuente.widthOfTextAtSize(trozo + ch, tam) <= maxW - 6) {
                trozo += ch;
              } else {
                lineas.push(`${trozo}…`);
                trozo = ch;
              }
            }
            actual = trozo;
          } else {
            actual = pal;
          }
        }
      }
      if (actual) lineas.push(actual);
    }
    return lineas;
  }

  ajustar(texto: string, fuente: PDFFont, tam: number, maxW: number): string {
    const t = (texto || '—').replace(/\s+/g, ' ').trim();
    if (fuente.widthOfTextAtSize(t, tam) <= maxW) return t;
    let s = t;
    while (s.length > 1 && fuente.widthOfTextAtSize(`${s}…`, tam) > maxW) {
      s = s.slice(0, -1);
    }
    return `${s}…`;
  }
}

/** Dibuja una caja de observaciones con borde suave y soporte multilínea (con paginación si es muy extensa). */
export function dibujarCajaObservaciones(
  L: Lienzo,
  texto: string | undefined,
  textoVacio = 'Sin observaciones registradas.',
  maxLineasPorCaja?: number
): void {
  const textoObs = (texto || '').trim() || textoVacio;
  const todasLineas = L.partir(textoObs, L.reg, 8, L.cw - 12);
  const lineasTotales =
    typeof maxLineasPorCaja === 'number'
      ? todasLineas.slice(0, maxLineasPorCaja)
      : todasLineas;

  const esVacio = !texto?.trim();
  let idx = 0;

  while (idx < lineasTotales.length || idx === 0) {
    const espacioDisp = L.y - (L.m + L.margenInferiorReservado) - 8;
    const maxLineasEnPagina = Math.max(1, Math.floor((espacioDisp - 9) / 10));
    if (espacioDisp < 25) {
      L.nuevaPagina();
      continue;
    }

    const trozo = lineasTotales.slice(idx, idx + maxLineasEnPagina);
    const obsH = Math.max(25, trozo.length * 10 + 9);
    const yObsTop = L.y;

    L.pag.drawRectangle({
      x: L.m,
      y: yObsTop - obsH,
      width: L.cw,
      height: obsH,
      color: C.blanco,
      borderColor: C.grisBorde,
      borderWidth: 0.5,
    });

    trozo.forEach((ln, i) => {
      L.pag.drawText(ln, {
        x: L.m + 6,
        y: yObsTop - 11 - i * 10,
        size: 8,
        font: L.reg,
        color: esVacio ? C.grisTexto : C.negro,
      });
    });

    L.y = yObsTop - obsH - 4;
    idx += Math.max(1, trozo.length);
    if (idx < lineasTotales.length) {
      L.nuevaPagina();
    }
  }
}

/** Dibuja la caja verde de declaración con barra lateral verde. */
export function dibujarCajaDeclaracion(L: Lienzo, textoDeclaracion: string): void {
  const declLineas = L.partir(textoDeclaracion, L.reg, 6.8, L.cw - 14);
  const declH = declLineas.length * 8.6 + 8;
  L.asegurar(declH + 6);
  const yDeclTop = L.y;

  L.pag.drawRectangle({
    x: L.m,
    y: yDeclTop - declH,
    width: L.cw,
    height: declH,
    color: C.verdeFondo,
  });
  L.pag.drawRectangle({
    x: L.m,
    y: yDeclTop - declH,
    width: 2.5,
    height: declH,
    color: C.verde,
  });
  declLineas.forEach((ln, i) => {
    L.pag.drawText(ln, {
      x: L.m + 7,
      y: yDeclTop - 9 - i * 8.6,
      size: 6.8,
      font: L.reg,
      color: C.negro,
    });
  });

  L.y = yDeclTop - declH - 5;
}

/** Dibuja las dos cajas de firmas lado a lado; garantiza que nunca se partan entre páginas. */
export function dibujarCajasFirmas(
  L: Lienzo,
  izq: BloqueFirmaPdf,
  der: BloqueFirmaPdf,
  gap = 14
): void {
  const h = 70;
  L.asegurar(h + 4);
  const w = (L.cw - gap) / 2;
  const yTop = L.y;
  const bloques: [number, BloqueFirmaPdf][] = [
    [L.m, izq],
    [L.m + w + gap, der],
  ];

  bloques.forEach(([bx, b]) => {
    L.pag.drawRectangle({
      x: bx,
      y: yTop - h,
      width: w,
      height: h,
      color: C.blanco,
      borderColor: C.grisBorde,
      borderWidth: 0.5,
    });

    const hHead = 14;
    L.pag.drawRectangle({
      x: bx,
      y: yTop - hHead,
      width: w,
      height: hHead,
      color: C.negro,
    });
    L.pag.drawText(b.titulo, {
      x: bx + 6,
      y: yTop - 10,
      size: 7,
      font: L.bold,
      color: C.blanco,
    });

    if (b.firmaImg) {
      const areaAlt = h - hHead - 27 - 4;
      const maxAnc = Math.min(w - 24, 150);
      const maxAlt = Math.max(16, areaAlt);
      const esc = Math.min(
        maxAnc / b.firmaImg.width,
        maxAlt / b.firmaImg.height
      );
      const fw = b.firmaImg.width * esc;
      const fh = b.firmaImg.height * esc;
      const fx = bx + (w - fw) / 2;
      const fy = yTop - h + 27 + (areaAlt + 4 - fh) / 2;
      L.pag.drawImage(b.firmaImg, {
        x: fx,
        y: fy,
        width: fw,
        height: fh,
      });
    }

    L.pag.drawLine({
      start: { x: bx, y: yTop - h + 27 },
      end: { x: bx + w, y: yTop - h + 27 },
      thickness: 0.6,
      color: C.negro,
    });

    const l1 = L.ajustar(b.l1, L.bold, 7.6, w - 12);
    const l1w = L.bold.widthOfTextAtSize(l1, 7.6);
    L.pag.drawText(l1, {
      x: bx + (w - l1w) / 2,
      y: yTop - h + 15.5,
      size: 7.6,
      font: L.bold,
      color: C.negro,
    });

    const l2 = L.ajustar(b.l2, L.reg, 6.8, w - 12);
    const l2w = L.reg.widthOfTextAtSize(l2, 6.8);
    L.pag.drawText(l2, {
      x: bx + (w - l2w) / 2,
      y: yTop - h + 5.5,
      size: 6.8,
      font: L.reg,
      color: C.grisTexto,
    });
  });

  L.y = yTop - h;
}

/**
 * Convierte un recurso PNG importado desde src/assets (data URI o URL de Vite)
 * a string data URI o Uint8Array apto para doc.embedPng().
 */
export async function cargarBytesPng(
  src: string | undefined,
  fallbackDataUri?: string
): Promise<string | Uint8Array | null> {
  const origen = src?.trim() || fallbackDataUri?.trim() || '';
  if (!origen) return null;
  if (origen.startsWith('data:image/png')) {
    return origen;
  }
  if (typeof fetch === 'function') {
    try {
      const resp = await fetch(origen);
      if (resp.ok) {
        const ab = await resp.arrayBuffer();
        return new Uint8Array(ab);
      }
    } catch {
      // Continuar con fallback si falla fetch (p. ej. entorno sin red / script local)
    }
  }
  if (fallbackDataUri && fallbackDataUri.startsWith('data:image/png')) {
    return fallbackDataUri;
  }
  return null;
}
