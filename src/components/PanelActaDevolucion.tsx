import { useEffect, useRef, useState } from 'react';
import { ErrorBoundary, VerDetallesError } from './ErrorBoundary';
import type { CondicionDevolucion, EntregaEquipo } from '../data/types';
import {
  descargarActaDevolucion,
  descargarActaDevolucionFirmada,
  listarOperacionesDevolucion,
  obtenerEstadoActaDevolucion,
  reintentarMetadatosActaDevolucion,
  subirActaDevolucionFirmada,
  suscribirCambiosActasDevolucion,
  validarArchivoActaDevolucionFirmada,
  type ContextoReintentoMetadatosDevolucion,
} from '../services/actaDevolucionService';
import {
  extraerDetalleErrorConector,
  type DetalleErrorConector,
} from '../services/errorConector';

interface PanelActaDevolucionProps {
  entrega: EntregaEquipo;
  puedeSubir: boolean;
  /** Consecutivo seleccionado inicialmente (p. ej. el recién registrado en ModalDevolucion). */
  numeroDevolucionInicial?: number;
  /** Condición por defecto para entregas antiguas sin trazabilidad. */
  condicionLegacyOverride?: CondicionDevolucion;
  compacto?: boolean;
}

function PanelActaDevolucionInterno({
  entrega,
  puedeSubir,
  numeroDevolucionInicial,
  condicionLegacyOverride,
  compacto = false,
}: PanelActaDevolucionProps) {
  const operaciones = listarOperacionesDevolucion(
    entrega,
    condicionLegacyOverride ?? 'Buen estado'
  );
  const ultimaOp =
    operaciones[operaciones.length - 1] ?? operaciones[0];

  const [numOpSeleccionado, setNumOpSeleccionado] = useState<number>(
    numeroDevolucionInicial ?? ultimaOp?.numeroDevolucion ?? 1
  );
  const [tickRevision, setTickRevision] = useState(0);
  const [generandoPdf, setGenerandoPdf] = useState(false);
  const [subiendoFirmada, setSubiendoFirmada] = useState(false);
  const [descargandoFirmada, setDescargandoFirmada] = useState(false);
  const [reintentandoMeta, setReintentandoMeta] = useState(false);

  const [archivoPendienteReemplazo, setArchivoPendienteReemplazo] = useState<{
    file: File;
    nombreExistente: string;
  } | null>(null);

  const [pendienteMetadatos, setPendienteMetadatos] =
    useState<ContextoReintentoMetadatosDevolucion | null>(null);
  const [avisosColumnas, setAvisosColumnas] = useState<string[]>([]);
  const [mensajeExito, setMensajeExito] = useState<string | null>(null);
  const [errorAccion, setErrorAccion] = useState<{
    mensaje: string;
    detalle?: DetalleErrorConector;
  } | null>(null);

  const inputFileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return suscribirCambiosActasDevolucion(() => {
      setTickRevision((v) => v + 1);
    });
  }, []);

  const opActual =
    operaciones.find((o) => o.numeroDevolucion === numOpSeleccionado) ??
    ultimaOp;
  const numeroActaActual = opActual?.numeroActa ?? `DEV-E${entrega.id}-R1`;

  // tickRevision fuerza recálculo cuando cambia localStorage de actas de devolución
  void tickRevision;
  const estadoInfo = obtenerEstadoActaDevolucion(entrega, numeroActaActual);
  const estadoActa = estadoInfo.estado;

  const agregarAvisos = (nuevos: string[]) => {
    if (nuevos.length === 0) return;
    setAvisosColumnas((prev) => Array.from(new Set([...prev, ...nuevos])));
  };

  const handleDescargarActa = async () => {
    if (generandoPdf) return;
    setGenerandoPdf(true);
    setErrorAccion(null);
    setMensajeExito(null);
    try {
      const res = await descargarActaDevolucion(entrega, {
        numeroDevolucion: opActual?.numeroDevolucion ?? 1,
        condicionLegacyOverride,
      });
      agregarAvisos(res.avisosColumnasFaltantes);
      setMensajeExito(`Acta ${res.numeroActa} descargada (${res.nombreArchivo}).`);
    } catch (err) {
      setErrorAccion({
        mensaje: 'No fue posible generar o descargar el acta de devolución.',
        detalle: extraerDetalleErrorConector(err),
      });
    } finally {
      setGenerandoPdf(false);
    }
  };

  const ejecutarSubida = async (file: File, reemplazarConfirmado: boolean) => {
    if (subiendoFirmada) return;
    setSubiendoFirmada(true);
    setErrorAccion(null);
    setMensajeExito(null);
    try {
      const res = await subirActaDevolucionFirmada(entrega, file, {
        numeroDevolucion: opActual?.numeroDevolucion ?? 1,
        reemplazarConfirmado,
      });

      if (res.requiereConfirmacionReemplazo) {
        setArchivoPendienteReemplazo({
          file,
          nombreExistente:
            res.nombreExistente ||
            `Acta_Devolucion_Firmada_${numeroActaActual}.pdf`,
        });
        return;
      }

      if (!res.exito) {
        setErrorAccion({
          mensaje:
            res.mensajeError ||
            'No se pudo subir el acta de devolución firmada.',
        });
        return;
      }

      setArchivoPendienteReemplazo(null);
      agregarAvisos(res.avisosColumnasFaltantes);
      setPendienteMetadatos(res.pendienteReintentoMetadatos ?? null);
      setMensajeExito(
        `Acta firmada subida correctamente (${res.nombreArchivo}).`
      );
    } catch (err) {
      setArchivoPendienteReemplazo(null);
      setErrorAccion({
        mensaje: 'No fue posible subir el acta firmada a SharePoint.',
        detalle: extraerDetalleErrorConector(err),
      });
    } finally {
      setSubiendoFirmada(false);
      if (inputFileRef.current) {
        inputFileRef.current.value = '';
      }
    }
  };

  const handleSeleccionarArchivo = (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorAccion(null);
    setMensajeExito(null);

    const val = validarArchivoActaDevolucionFirmada(file);
    if (!val.valido) {
      setErrorAccion({
        mensaje: val.mensajeError || 'Archivo no válido.',
      });
      e.target.value = '';
      return;
    }

    void ejecutarSubida(file, false);
  };

  const handleReintentarMetadatos = async () => {
    if (!pendienteMetadatos || reintentandoMeta) return;
    setReintentandoMeta(true);
    setErrorAccion(null);
    try {
      const res = await reintentarMetadatosActaDevolucion(pendienteMetadatos);
      agregarAvisos(res.avisosColumnasFaltantes);
      if (res.exito) {
        setPendienteMetadatos(null);
        setMensajeExito('Metadatos del acta firmada actualizados.');
      } else {
        setErrorAccion({
          mensaje:
            'El archivo sigue guardado, pero aún no se pudieron actualizar sus metadatos.',
        });
      }
    } catch (err) {
      setErrorAccion({
        mensaje: 'Error al reintentar la actualización de metadatos.',
        detalle: extraerDetalleErrorConector(err),
      });
    } finally {
      setReintentandoMeta(false);
    }
  };

  const handleVerActaFirmada = async () => {
    if (descargandoFirmada) return;
    setDescargandoFirmada(true);
    setErrorAccion(null);
    try {
      await descargarActaDevolucionFirmada(entrega, numeroActaActual);
    } catch (err) {
      setErrorAccion({
        mensaje: 'No se pudo descargar el acta de devolución firmada.',
        detalle: extraerDetalleErrorConector(err),
      });
    } finally {
      setDescargandoFirmada(false);
    }
  };

  const badgeEstilo =
    estadoActa === 'Firmada'
      ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
      : estadoActa === 'Generada'
        ? 'bg-sky-100 text-sky-800 border-sky-300'
        : 'bg-amber-100 text-amber-900 border-amber-300';

  return (
    <div
      className={`rounded-xl border border-surface-container bg-surface-container-low/80 ${
        compacto ? 'p-3' : 'p-3.5'
      } shadow-2xs flex flex-col gap-2.5`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`material-symbols-outlined text-[22px] shrink-0 ${
              estadoActa === 'Firmada'
                ? 'text-emerald-700'
                : estadoActa === 'Generada'
                  ? 'text-sky-700'
                  : 'text-amber-700'
            }`}
          >
            {estadoActa === 'Firmada'
              ? 'verified'
              : estadoActa === 'Generada'
                ? 'description'
                : 'pending_actions'}
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-title-sm text-body-sm font-bold text-on-surface">
                Acta de devolución
              </span>
              <span
                className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold border ${badgeEstilo}`}
              >
                Acta de devolución: {estadoActa}
              </span>
            </div>
            <span className="block text-[11px] text-on-surface-variant font-code-mono truncate">
              {numeroActaActual}
              {estadoInfo.registroLocal?.nombreArchivo
                ? ` · ${estadoInfo.registroLocal.nombreArchivo}`
                : ''}
            </span>
          </div>
        </div>

        {operaciones.length > 1 && (
          <div className="flex items-center gap-1.5">
            <label
              htmlFor={`sel-op-dev-${entrega.id}`}
              className="text-[11px] font-semibold text-on-surface-variant"
            >
              Operación:
            </label>
            <select
              id={`sel-op-dev-${entrega.id}`}
              value={numOpSeleccionado}
              onChange={(e) => setNumOpSeleccionado(Number(e.target.value))}
              className="h-7 rounded-md border border-outline-variant bg-surface-container-lowest px-2 text-xs font-semibold text-on-surface"
            >
              {operaciones.map((op) => (
                <option key={op.numeroDevolucion} value={op.numeroDevolucion}>
                  {op.etiqueta}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={handleDescargarActa}
          disabled={generandoPdf}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-brand-green px-3 text-xs font-bold text-brand-black border border-brand-green-dark/30 hover:bg-brand-green-dark transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
        >
          <span className="material-symbols-outlined text-[16px]">
            {generandoPdf ? 'hourglass_top' : 'download'}
          </span>
          <span>
            {generandoPdf ? 'Generando acta…' : 'Descargar acta de devolución'}
          </span>
        </button>

        {puedeSubir && (
          <>
            <input
              ref={inputFileRef}
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
              onChange={handleSeleccionarArchivo}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => inputFileRef.current?.click()}
              disabled={subiendoFirmada}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-outline-variant bg-surface-container-lowest px-3 text-xs font-bold text-on-surface hover:bg-surface-container transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
            >
              <span className="material-symbols-outlined text-[16px]">
                {subiendoFirmada ? 'hourglass_top' : 'upload_file'}
              </span>
              <span>
                {subiendoFirmada ? 'Subiendo acta…' : 'Subir acta firmada'}
              </span>
            </button>
          </>
        )}

        {estadoActa === 'Firmada' && (
          <button
            type="button"
            onClick={handleVerActaFirmada}
            disabled={descargandoFirmada}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-700 px-3 text-xs font-bold text-white hover:bg-emerald-800 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
          >
            <span className="material-symbols-outlined text-[16px]">
              {descargandoFirmada ? 'hourglass_top' : 'visibility'}
            </span>
            <span>
              {descargandoFirmada ? 'Descargando…' : 'Ver acta firmada'}
            </span>
          </button>
        )}
      </div>

      {archivoPendienteReemplazo && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-950 flex flex-col gap-2">
          <div>
            Ya existe un acta firmada para <strong>{numeroActaActual}</strong> (
            <span className="font-code-mono">
              {archivoPendienteReemplazo.nombreExistente}
            </span>
            ). ¿Deseas reemplazarla con{' '}
            <strong>{archivoPendienteReemplazo.file.name}</strong>?
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={subiendoFirmada}
              onClick={() =>
                void ejecutarSubida(archivoPendienteReemplazo.file, true)
              }
              className="rounded-md bg-amber-800 px-2.5 py-1 text-xs font-bold text-white hover:bg-amber-900 disabled:opacity-50"
            >
              Sí, reemplazar acta firmada
            </button>
            <button
              type="button"
              disabled={subiendoFirmada}
              onClick={() => setArchivoPendienteReemplazo(null)}
              className="rounded-md border border-amber-300 bg-white px-2.5 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-100"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {pendienteMetadatos && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2">
          <span>
            El archivo quedó subido en SharePoint, pero quedó pendiente guardar
            sus metadatos.
          </span>
          <button
            type="button"
            disabled={reintentandoMeta}
            onClick={handleReintentarMetadatos}
            className="rounded-md bg-amber-800 px-2.5 py-1 text-xs font-bold text-white hover:bg-amber-900 disabled:opacity-50"
          >
            {reintentandoMeta ? 'Reintentando…' : 'Reintentar metadatos'}
          </button>
        </div>
      )}

      {mensajeExito && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs text-emerald-900 flex items-center gap-1.5">
          <span className="material-symbols-outlined text-[15px] text-emerald-700">
            check_circle
          </span>
          <span>{mensajeExito}</span>
        </div>
      )}

      {errorAccion && (
        <div className="rounded-lg border border-error/30 bg-error-container/60 p-2.5 text-xs text-on-error-container">
          <div className="font-semibold">{errorAccion.mensaje}</div>
          {errorAccion.detalle && (
            <VerDetallesError detalle={errorAccion.detalle} />
          )}
        </div>
      )}

      {avisosColumnas.length > 0 && (
        <div className="rounded-lg border border-outline-variant/60 bg-surface-container-lowest px-2.5 py-1.5 text-[11px] text-on-surface-variant flex flex-col gap-0.5">
          {avisosColumnas.map((av) => (
            <div key={av} className="flex items-center gap-1.5">
              <span className="material-symbols-outlined text-[14px] text-amber-700 shrink-0">
                info
              </span>
              <span>{av}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function PanelActaDevolucion(props: PanelActaDevolucionProps) {
  return (
    <ErrorBoundary modulo="Acta de devolución">
      <PanelActaDevolucionInterno {...props} />
    </ErrorBoundary>
  );
}
