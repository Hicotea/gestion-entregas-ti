import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Download,
  FileText,
  Info,
  Maximize2,
  Minimize2,
  MoveHorizontal,
  Scan,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { getDocument, type PDFDocumentProxy, type RenderTask } from 'pdfjs-dist';
import * as pdfjsWorker from 'pdfjs-dist/build/pdf.worker.mjs';
import type { ManualArchivo } from '../services/manualesService';
import { Button } from './ui/Button';
import { ErrorState, Skeleton, Spinner } from './ui/Feedback';

// Registrar el worker de PDF.js directamente en el hilo principal sin Web Workers ni dependencias externas (R3d)
if (typeof globalThis !== 'undefined') {
  (globalThis as Record<string, unknown>).pdfjsWorker = pdfjsWorker;
}

const MIN_ZOOM = 50;
const MAX_ZOOM = 300;
const ZOOM_STEP_BUTTON = 15;
const ZOOM_STEP_WHEEL = 10;
const CSS_TO_PDF_UNIT = 96 / 72; // 1.333333 px CSS por punto PDF (72 DPI -> 96 DPI)
const MAX_CANVAS_DIM = 4096;
const MAX_CANVAS_PIXELS = 12_500_000; // Límite de ~48 MB por página en memoria RGBA

export type ZoomMode = 'fit-width' | 'fit-page' | 'custom';

interface PageDimensions {
  width: number;
  height: number;
}

export interface VisorPdfModalProps {
  /** Datos del manual cuando se invoca desde Manuales TIC */
  manual?: ManualArchivo;
  /** Título personalizado cuando se invoca desde otros módulos (ej. ActaFirmadaPanel) */
  titulo?: string;
  /** Subtítulo descriptivo opcional */
  subtitulo?: string;
  /** Contenido binario del PDF (puede ser null mientras cargandoExterno es true) */
  blob: Blob | null;
  /** Estado de carga externo antes de disponer del Blob */
  cargandoExterno?: boolean;
  /** Error externo al obtener el Blob desde SharePoint */
  errorExterno?: string | null;
  /** Acción opcional para reintentar la obtención del archivo */
  onReintentar?: () => void;
  /** Cerrar el visor */
  onClose: () => void;
  /** Callback de descarga para Manuales TIC */
  onDescargar?: (manual: ManualArchivo) => void;
  /** Callback de descarga directa para otros módulos */
  onDescargarDocumento?: () => void;
  /** Indica si hay una descarga en curso */
  descargando?: boolean;
}

function clampZoom(value: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(value)));
}

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function VisorPdfModal({
  manual,
  titulo,
  subtitulo,
  blob,
  cargandoExterno = false,
  errorExterno = null,
  onReintentar,
  onClose,
  onDescargar,
  onDescargarDocumento,
  descargando = false,
}: VisorPdfModalProps) {
  const [pantallaCompleta, setPantallaCompleta] = useState<boolean>(false);
  const [zoomMode, setZoomMode] = useState<ZoomMode>('fit-width');
  const [customZoomPercent, setCustomZoomPercent] = useState<number>(100);

  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [pageSizes, setPageSizes] = useState<PageDimensions[]>([]);
  const [paginaActual, setPaginaActual] = useState<number>(1);

  const [cargandoInterno, setCargandoInterno] = useState<boolean>(false);
  const [errorInterno, setErrorInterno] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState<number>(0);

  const [containerSize, setContainerSize] = useState<{
    width: number;
    height: number;
  }>({ width: 960, height: 680 });

  const modalRef = useRef<HTMLDivElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const pageCardRefs = useRef<(HTMLDivElement | null)[]>([]);
  const canvasRefs = useRef<(HTMLCanvasElement | null)[]>([]);
  const renderTasksRef = useRef<RenderTask[]>([]);
  const firstRenderDoneRef = useRef<boolean>(false);

  const numPaginas = blob ? pageSizes.length : 0;
  const cargando = cargandoExterno || cargandoInterno;
  const errorMostrar = errorExterno || errorInterno;
  const documentoListo =
    Boolean(blob) && !cargando && !errorMostrar && Boolean(pdfDoc) && numPaginas > 0;

  const tituloMostrar = titulo ?? manual?.nombre ?? 'Documento PDF';

  const basePageSize = useMemo<PageDimensions>(
    () => pageSizes[0] ?? { width: 612, height: 792 },
    [pageSizes]
  );

  // Escala base normalizada: convierte 72 pt/in a 96 px/in y normaliza escaneos gigantes (>1000pt)
  const unitScale = useMemo<number>(() => {
    const bw = Math.max(1, basePageSize.width);
    const normalizedPtWidth = bw > 1000 ? 612 : bw;
    return CSS_TO_PDF_UNIT * (normalizedPtWidth / bw);
  }, [basePageSize.width]);

  // Porcentaje calculado para "Ajustar al ancho" según el ancho real medido con ResizeObserver
  const fitWidthPercent = useMemo<number>(() => {
    const horizontalPadding = containerSize.width < 640 ? 24 : 44;
    const availableWidth = Math.max(240, containerSize.width - horizontalPadding);
    const widthAt100 = Math.max(1, basePageSize.width * unitScale);
    return clampZoom((availableWidth / widthAt100) * 100);
  }, [basePageSize.width, containerSize.width, unitScale]);

  // Porcentaje calculado para "Ajustar a la página" según el ancho y alto reales del contenedor
  const fitPagePercent = useMemo<number>(() => {
    const horizontalPadding = containerSize.width < 640 ? 24 : 44;
    const verticalPadding = 68; // Padding del contenedor + barra inferior de página
    const availableWidth = Math.max(240, containerSize.width - horizontalPadding);
    const availableHeight = Math.max(200, containerSize.height - verticalPadding);
    const widthAt100 = Math.max(1, basePageSize.width * unitScale);
    const heightAt100 = Math.max(1, basePageSize.height * unitScale);
    const ratio = Math.min(availableWidth / widthAt100, availableHeight / heightAt100);
    return clampZoom(ratio * 100);
  }, [basePageSize.height, basePageSize.width, containerSize.height, containerSize.width, unitScale]);

  const effectiveZoomPercent =
    zoomMode === 'fit-width'
      ? fitWidthPercent
      : zoomMode === 'fit-page'
        ? fitPagePercent
        : customZoomPercent;

  const pdfScale = (effectiveZoomPercent / 100) * unitScale;

  // Acciones de zoom
  const handleZoomIn = useCallback(
    (step = ZOOM_STEP_BUTTON) => {
      setCustomZoomPercent(() => clampZoom(effectiveZoomPercent + step));
      setZoomMode('custom');
    },
    [effectiveZoomPercent]
  );

  const handleZoomOut = useCallback(
    (step = ZOOM_STEP_BUTTON) => {
      setCustomZoomPercent(() => clampZoom(effectiveZoomPercent - step));
      setZoomMode('custom');
    },
    [effectiveZoomPercent]
  );

  const handleFitWidth = useCallback(() => {
    setZoomMode('fit-width');
  }, []);

  const handleFitPage = useCallback(() => {
    setZoomMode('fit-page');
  }, []);

  // Pantalla completa: intenta Fullscreen API y siempre aplica expansión al 100% del viewport del iframe como fallback (Tarea F)
  const togglePantallaCompleta = useCallback(async () => {
    const nextState = !pantallaCompleta;
    setPantallaCompleta(nextState);

    try {
      if (nextState) {
        if (
          modalRef.current &&
          typeof modalRef.current.requestFullscreen === 'function' &&
          !document.fullscreenElement
        ) {
          await modalRef.current.requestFullscreen();
        }
      } else if (
        document.fullscreenElement &&
        typeof document.exitFullscreen === 'function'
      ) {
        await document.exitFullscreen();
      }
    } catch {
      // El iframe del host de Power Apps puede bloquear requestFullscreen;
      // el estado `pantallaCompleta` ya expande el modal al 100% del viewport del iframe.
    }
  }, [pantallaCompleta]);

  // Sincronizar si el usuario sale de Fullscreen nativo con el navegador
  useEffect(() => {
    const handleFullscreenChange = () => {
      if (!document.fullscreenElement && pantallaCompleta) {
        // Mantener sincronizado cuando se sale del fullscreen nativo
      }
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
    };
  }, [pantallaCompleta]);

  const handleClose = useCallback(() => {
    if (
      typeof document !== 'undefined' &&
      document.fullscreenElement &&
      typeof document.exitFullscreen === 'function'
    ) {
      document.exitFullscreen().catch(() => {});
    }
    onClose();
  }, [onClose]);

  const handleDescargarClick = useCallback(() => {
    if (onDescargar && manual) {
      onDescargar(manual);
      return;
    }
    if (onDescargarDocumento) {
      onDescargarDocumento();
      return;
    }
    if (blob) {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = tituloMostrar.endsWith('.pdf')
        ? tituloMostrar
        : `${tituloMostrar}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 3000);
    }
  }, [blob, manual, onDescargar, onDescargarDocumento, tituloMostrar]);

  const handleReintentar = useCallback(() => {
    if (onReintentar) {
      onReintentar();
    }
    setRetryToken((prev) => prev + 1);
  }, [onReintentar]);

  // Medición en tiempo real del contenedor de lectura mediante ResizeObserver (Tarea B)
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const width = el.clientWidth || rect.width;
      const height = el.clientHeight || rect.height;
      if (width > 0 && height > 0) {
        setContainerSize((prev) =>
          Math.abs(prev.width - width) > 1 || Math.abs(prev.height - height) > 1
            ? { width, height }
            : prev
        );
      }
    };

    updateSize();

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(() => {
        updateSize();
      });
      observer.observe(el);
      return () => observer.disconnect();
    }

    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, [pantallaCompleta]);

  // Foco atrapado (Focus Trap) y atajos de teclado exclusivos mientras el visor está abierto (Tareas C y G)
  useEffect(() => {
    const prevActive = document.activeElement as HTMLElement | null;
    const focusTimer = window.setTimeout(() => {
      closeBtnRef.current?.focus();
    }, 20);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        handleClose();
        return;
      }

      if (e.key === 'Tab' && modalRef.current) {
        const focusables = Array.from(
          modalRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
        ).filter((node) => node.offsetParent !== null);

        if (focusables.length > 0) {
          const first = focusables[0];
          const last = focusables[focusables.length - 1];
          const active = document.activeElement as HTMLElement | null;

          if (e.shiftKey && active === first) {
            e.preventDefault();
            last.focus();
          } else if (!e.shiftKey && active === last) {
            e.preventDefault();
            first.focus();
          }
        }
        return;
      }

      // Ignorar atajos de zoom si el usuario escribe en un campo de texto
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (!documentoListo) return;

      if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        handleZoomIn(ZOOM_STEP_BUTTON);
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        handleZoomOut(ZOOM_STEP_BUTTON);
      } else if (e.key === '0') {
        e.preventDefault();
        handleFitWidth();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', handleKeyDown);
      if (prevActive && typeof prevActive.focus === 'function') {
        try {
          prevActive.focus();
        } catch {
          // Ignorar si el nodo anterior ya no existe
        }
      }
    };
  }, [documentoListo, handleClose, handleFitWidth, handleZoomIn, handleZoomOut]);

  // Ctrl + rueda del ratón para acercar/alejar dentro del visor sin hacer zoom a todo el navegador (Tarea C)
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    const handleWheel = (e: WheelEvent) => {
      e.stopPropagation();
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        if (!documentoListo) return;
        if (e.deltaY < 0) {
          handleZoomIn(ZOOM_STEP_WHEEL);
        } else if (e.deltaY > 0) {
          handleZoomOut(ZOOM_STEP_WHEEL);
        }
      }
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', handleWheel);
    };
  }, [documentoListo, handleZoomIn, handleZoomOut]);

  // 1. Cargar el documento PDF en memoria en el hilo principal y extraer dimensiones base de sus páginas
  useEffect(() => {
    if (!blob) return;

    let cancelado = false;
    let docCargado: PDFDocumentProxy | null = null;
    firstRenderDoneRef.current = false;

    async function cargarDocumento(archivoBlob: Blob) {
      setCargandoInterno(true);
      setErrorInterno(null);
      setPageSizes([]);
      setPaginaActual(1);
      setZoomMode('fit-width');

      try {
        const buffer = await archivoBlob.arrayBuffer();
        const uint8Array = new Uint8Array(buffer);

        const loadingTask = getDocument({
          data: uint8Array,
          useWorkerFetch: false,
          isEvalSupported: false,
        });

        const doc = await loadingTask.promise;
        if (cancelado) {
          void doc.destroy();
          return;
        }

        const dims: PageDimensions[] = [];
        for (let i = 1; i <= doc.numPages; i++) {
          const page = await doc.getPage(i);
          if (cancelado) {
            void doc.destroy();
            return;
          }
          const vp = page.getViewport({ scale: 1 });
          dims.push({ width: vp.width, height: vp.height });
        }

        docCargado = doc;
        setPdfDoc(doc);
        setPageSizes(dims);
      } catch (err: unknown) {
        if (!cancelado) {
          const mensaje =
            err instanceof Error
              ? err.message
              : 'Error al interpretar la estructura del documento PDF.';
          setErrorInterno(mensaje);
        }
      } finally {
        if (!cancelado) {
          setCargandoInterno(false);
        }
      }
    }

    void cargarDocumento(blob);

    return () => {
      cancelado = true;
      if (docCargado) {
        try {
          void docCargado.destroy();
        } catch {
          // Ignorar limpieza de destrucción
        }
      }
    };
  }, [blob, retryToken]);

  // 2. Renderizar con nitidez adaptada a devicePixelRatio y tope de memoria (Tarea E)
  useEffect(() => {
    if (!pdfDoc || numPaginas === 0 || cargando || errorMostrar) return;

    let cancelado = false;

    const cancelarTareasActivas = () => {
      renderTasksRef.current.forEach((task) => {
        try {
          task.cancel();
        } catch {
          // Ignorar
        }
      });
      renderTasksRef.current = [];
    };

    const delayMs = firstRenderDoneRef.current ? 65 : 0;

    const timerId = window.setTimeout(() => {
      cancelarTareasActivas();

      async function renderizarPaginas() {
        if (!pdfDoc) return;
        const baseDpr = Math.min(Math.max(window.devicePixelRatio || 1, 1), 2.5);

        for (let i = 1; i <= numPaginas; i++) {
          if (cancelado) break;

          const canvas = canvasRefs.current[i - 1];
          if (!canvas) continue;

          try {
            const page = await pdfDoc.getPage(i);
            if (cancelado) break;

            const pSize = pageSizes[i - 1] ?? basePageSize;
            const cssWidth = Math.max(1, Math.round(pSize.width * pdfScale));
            const cssHeight = Math.max(1, Math.round(pSize.height * pdfScale));

            // Calcular DPR óptimo respetando los límites de memoria por página
            let renderDpr = baseDpr;
            if (
              cssWidth * renderDpr > MAX_CANVAS_DIM ||
              cssHeight * renderDpr > MAX_CANVAS_DIM
            ) {
              renderDpr = Math.min(
                MAX_CANVAS_DIM / cssWidth,
                MAX_CANVAS_DIM / cssHeight
              );
            }
            if (cssWidth * renderDpr * (cssHeight * renderDpr) > MAX_CANVAS_PIXELS) {
              renderDpr = Math.sqrt(MAX_CANVAS_PIXELS / (cssWidth * cssHeight));
            }

            const viewport = page.getViewport({ scale: pdfScale * renderDpr });
            const targetWidth = Math.max(1, Math.floor(viewport.width));
            const targetHeight = Math.max(1, Math.floor(viewport.height));

            // Renderizar en un canvas temporal en memoria para evitar parpadeo en blanco al hacer zoom
            const tempCanvas = document.createElement('canvas');
            tempCanvas.width = targetWidth;
            tempCanvas.height = targetHeight;
            const tempCtx = tempCanvas.getContext('2d');
            if (!tempCtx) continue;

            const renderTask = page.render({
              canvasContext: tempCtx,
              viewport,
            });

            renderTasksRef.current.push(renderTask);
            await renderTask.promise;

            if (cancelado) {
              tempCanvas.width = 0;
              tempCanvas.height = 0;
              break;
            }

            canvas.width = targetWidth;
            canvas.height = targetHeight;
            const visibleCtx = canvas.getContext('2d');
            if (visibleCtx) {
              visibleCtx.drawImage(tempCanvas, 0, 0);
            }

            tempCanvas.width = 0;
            tempCanvas.height = 0;
          } catch (err: unknown) {
            if (
              err instanceof Error &&
              err.name === 'RenderingCancelledException'
            ) {
              return;
            }
          }
        }

        if (!cancelado) {
          firstRenderDoneRef.current = true;
        }
      }

      void renderizarPaginas();
    }, delayMs);

    return () => {
      cancelado = true;
      window.clearTimeout(timerId);
      cancelarTareasActivas();
    };
  }, [basePageSize, cargando, errorMostrar, numPaginas, pageSizes, pdfDoc, pdfScale]);

  // Actualizar indicador "Página X de Y" al hacer scroll vertical (Tarea D)
  const handleScroll = useCallback(() => {
    const container = viewportRef.current;
    if (!container || numPaginas <= 1) return;

    const containerRect = container.getBoundingClientRect();
    const focalPointY = containerRect.top + containerRect.height * 0.35;

    let closestPage = 1;
    let minDistance = Number.POSITIVE_INFINITY;

    for (let i = 0; i < numPaginas; i++) {
      const card = pageCardRefs.current[i];
      if (!card) continue;
      const rect = card.getBoundingClientRect();
      if (rect.top <= focalPointY && rect.bottom >= focalPointY) {
        closestPage = i + 1;
        break;
      }
      const dist = Math.min(
        Math.abs(rect.top - focalPointY),
        Math.abs(rect.bottom - focalPointY)
      );
      if (dist < minDistance) {
        minDistance = dist;
        closestPage = i + 1;
      }
    }

    setPaginaActual((prev) => (prev !== closestPage ? closestPage : prev));
  }, [numPaginas]);

  const tieneAccionDescarga = Boolean(
    (onDescargar && manual) || onDescargarDocumento || blob
  );

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="visor-pdf-titulo"
      className={`ui-pdf-backdrop ${
        pantallaCompleta ? 'ui-pdf-backdrop--fullscreen' : ''
      }`.trim()}
    >
      <div
        ref={modalRef}
        className={`ui-pdf-modal ${
          pantallaCompleta ? 'ui-pdf-modal--fullscreen' : ''
        }`.trim()}
      >
        {/* Barra de herramientas fija superior (Tarea C) */}
        <header className="ui-pdf-toolbar">
          {/* Identidad del documento e indicador de página */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 'var(--space-3)',
              minWidth: 0,
              flex: '1 1 220px',
            }}
          >
            <div
              style={{
                width: '2.25rem',
                height: '2.25rem',
                borderRadius: 'var(--radius-md)',
                backgroundColor: 'var(--status-error-bg)',
                color: 'var(--status-error-dot)',
                border: '1px solid var(--status-error-border)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
              aria-hidden="true"
            >
              <FileText size={18} />
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 'var(--space-2)',
                  minWidth: 0,
                }}
              >
                <h2
                  id="visor-pdf-titulo"
                  title={tituloMostrar}
                  style={{
                    margin: 0,
                    fontFamily: 'var(--font-display)',
                    fontSize: 'var(--text-body-size)',
                    fontWeight: 700,
                    color: 'var(--text-primary)',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {tituloMostrar}
                </h2>
                {numPaginas > 0 && (
                  <span
                    aria-live="polite"
                    style={{
                      padding: '2px 8px',
                      borderRadius: 'var(--radius-full)',
                      backgroundColor: 'var(--bg-card)',
                      border: '1px solid var(--border-default)',
                      fontFamily: 'var(--font-mono)',
                      fontSize: 'var(--text-caption-size)',
                      fontWeight: 600,
                      fontVariantNumeric: 'tabular-nums',
                      color: 'var(--text-secondary)',
                      whiteSpace: 'nowrap',
                      flexShrink: 0,
                    }}
                  >
                    Página {paginaActual} de {numPaginas}
                  </span>
                )}
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 'var(--space-1-5)',
                  fontSize: 'var(--text-caption-size)',
                  color: 'var(--text-secondary)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {manual ? (
                  <>
                    <span
                      style={{
                        fontFamily: 'var(--font-mono)',
                        fontWeight: 600,
                      }}
                    >
                      {manual.tamanoLegible}
                    </span>
                    <span>•</span>
                    <span>Modificado: {manual.fechaModificacion}</span>
                  </>
                ) : (
                  <span>{subtitulo ?? 'Visor interno de documentos PDF'}</span>
                )}
              </div>
            </div>
          </div>

          {/* Controles de zoom, ajuste de vista y acciones */}
          <div className="ui-pdf-toolbar__controls">
            {/* Grupo: Alejar / Porcentaje / Acercar */}
            <div
              className="ui-pdf-zoom-group"
              role="group"
              aria-label="Controles de escala de zoom"
            >
              <Button
                type="button"
                variant="ghost"
                size="sm"
                iconOnly
                onClick={() => handleZoomOut(ZOOM_STEP_BUTTON)}
                disabled={!documentoListo || effectiveZoomPercent <= MIN_ZOOM}
                aria-label="Alejar documento"
                title="Alejar (-)"
                leftIcon={<ZoomOut size={16} />}
              />
              <button
                type="button"
                onClick={handleFitWidth}
                disabled={!documentoListo}
                className="ui-pdf-zoom-readout"
                aria-label={`Zoom actual ${effectiveZoomPercent} por ciento. Restablecer a Ajustar al ancho`}
                title="Porcentaje de zoom actual (clic o tecla 0 para Ajustar al ancho)"
              >
                {effectiveZoomPercent}%
              </button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                iconOnly
                onClick={() => handleZoomIn(ZOOM_STEP_BUTTON)}
                disabled={!documentoListo || effectiveZoomPercent >= MAX_ZOOM}
                aria-label="Acercar documento"
                title="Acercar (+)"
                leftIcon={<ZoomIn size={16} />}
              />
            </div>

            {/* Botón: Ajustar al ancho */}
            <Button
              type="button"
              variant={zoomMode === 'fit-width' ? 'primary' : 'secondary'}
              size="sm"
              onClick={handleFitWidth}
              disabled={!documentoListo}
              aria-pressed={zoomMode === 'fit-width'}
              aria-label="Ajustar al ancho"
              title="Ajustar al ancho del visor (Atajo: 0)"
              leftIcon={<MoveHorizontal size={15} />}
            >
              <span className="hidden md:inline">Ajustar al ancho</span>
              <span className="md:hidden">Ancho</span>
            </Button>

            {/* Botón: Ajustar a la página */}
            <Button
              type="button"
              variant={zoomMode === 'fit-page' ? 'primary' : 'secondary'}
              size="sm"
              onClick={handleFitPage}
              disabled={!documentoListo}
              aria-pressed={zoomMode === 'fit-page'}
              aria-label="Ajustar a la página"
              title="Encajar página completa en el visor"
              leftIcon={<Scan size={15} />}
            >
              <span className="hidden md:inline">Ajustar a la página</span>
              <span className="md:hidden">Página</span>
            </Button>

            {/* Botón: Pantalla completa */}
            <Button
              type="button"
              variant={pantallaCompleta ? 'primary' : 'secondary'}
              size="sm"
              iconOnly
              onClick={() => void togglePantallaCompleta()}
              aria-pressed={pantallaCompleta}
              aria-label={
                pantallaCompleta
                  ? 'Restaurar tamaño normal'
                  : 'Ampliar a pantalla completa'
              }
              title={
                pantallaCompleta
                  ? 'Restaurar tamaño normal'
                  : 'Pantalla completa'
              }
              leftIcon={
                pantallaCompleta ? (
                  <Minimize2 size={16} />
                ) : (
                  <Maximize2 size={16} />
                )
              }
            />

            {/* Botón: Descargar */}
            {tieneAccionDescarga && (
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={handleDescargarClick}
                disabled={descargando}
                loading={descargando}
                loadingText="Descargando…"
                aria-label="Descargar documento PDF"
                title="Descargar este archivo PDF al equipo"
                leftIcon={<Download size={15} />}
              >
                Descargar
              </Button>
            )}

            {/* Botón: Cerrar */}
            <Button
              ref={closeBtnRef}
              type="button"
              variant="ghost"
              size="sm"
              iconOnly
              onClick={handleClose}
              aria-label="Cerrar visor"
              title="Cerrar visor (Esc)"
              leftIcon={<X size={18} />}
            />
          </div>
        </header>

        {/* Área central de lectura con fondo gris claro neutro y scroll controlado (Tarea D) */}
        <div
          ref={viewportRef}
          onScroll={handleScroll}
          className="ui-pdf-viewport"
        >
          {/* Estado de carga con Spinner + Skeleton */}
          {cargando && (
            <div
              style={{
                margin: 'auto',
                width: 'min(760px, 100%)',
                backgroundColor: 'var(--bg-card)',
                border: '1px solid var(--border-subtle)',
                borderRadius: 'var(--radius-md)',
                boxShadow: 'var(--shadow-sm)',
                padding: 'var(--space-8)',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 'var(--space-4)',
              }}
            >
              <Spinner size="lg" label="Preparando documento PDF para lectura…" />
              <div style={{ width: '100%', maxWidth: '480px', display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
                <Skeleton variant="text" width="75%" />
                <Skeleton variant="text" width="92%" />
                <Skeleton variant="text" width="60%" />
              </div>
            </div>
          )}

          {/* Estado de error con ErrorState y botón de reintentar */}
          {errorMostrar && !cargando && (
            <div
              style={{
                margin: 'auto',
                width: 'min(520px, 100%)',
                padding: 'var(--space-4)',
              }}
            >
              <ErrorState
                title="No se pudo renderizar el documento PDF"
                description={errorMostrar}
                onRetry={handleReintentar}
                retryLabel="Reintentar carga"
              />
            </div>
          )}

          {/* Páginas apiladas con separación, centradas con margin: auto y sin max-width que las deforme */}
          {documentoListo &&
            pageSizes.map((pSize, index) => {
              const cssWidth = Math.max(1, Math.round(pSize.width * pdfScale));
              const cssHeight = Math.max(1, Math.round(pSize.height * pdfScale));

              return (
                <div
                  key={index + 1}
                  ref={(el) => {
                    pageCardRefs.current[index] = el;
                  }}
                  className="ui-pdf-page-card"
                  style={{ width: `${cssWidth}px` }}
                >
                  <canvas
                    ref={(el) => {
                      canvasRefs.current[index] = el;
                    }}
                    style={{
                      width: `${cssWidth}px`,
                      height: `${cssHeight}px`,
                      display: 'block',
                      backgroundColor: 'var(--surface)',
                    }}
                  />
                  <div className="ui-pdf-page-footer">
                    Página {index + 1} de {numPaginas}
                  </div>
                </div>
              );
            })}
        </div>

        {/* Pie inferior informativo con atajos y enlace directo de respaldo */}
        <footer
          style={{
            padding: 'var(--space-2) var(--space-4)',
            backgroundColor: 'var(--bg-card)',
            borderTop: '1px solid var(--border-subtle)',
            color: 'var(--text-secondary)',
            fontSize: 'var(--text-caption-size)',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 'var(--space-2)',
            flexShrink: 0,
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 'var(--space-1-5)',
              minWidth: 0,
            }}
          >
            <Info
              size={14}
              style={{ color: 'var(--text-brand)', flexShrink: 0 }}
              aria-hidden="true"
            />
            <span
              style={{
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              Atajos: <strong style={{ fontFamily: 'var(--font-mono)' }}>+</strong> /{' '}
              <strong style={{ fontFamily: 'var(--font-mono)' }}>-</strong> acercar o alejar ·{' '}
              <strong style={{ fontFamily: 'var(--font-mono)' }}>0</strong> ajustar al ancho ·{' '}
              <strong style={{ fontFamily: 'var(--font-mono)' }}>Ctrl+rueda</strong> zoom ·{' '}
              <strong style={{ fontFamily: 'var(--font-mono)' }}>Esc</strong> cerrar
            </span>
          </div>

          {tieneAccionDescarga && (
            <button
              type="button"
              onClick={handleDescargarClick}
              style={{
                color: 'var(--text-brand)',
                fontWeight: 600,
                background: 'transparent',
                border: 'none',
                padding: 0,
                cursor: 'pointer',
                textDecoration: 'underline',
                flexShrink: 0,
              }}
            >
              ¿Problemas de visualización? Descargar PDF
            </button>
          )}
        </footer>
      </div>
    </div>,
    document.body
  );
}
