import React, { useCallback, useEffect, useRef, useState } from 'react';
import { usePermisos } from '../auth/usePermisos';
import type { EntregaEquipo } from '../data/types';
import type { RegistroActaFirmada } from '../data/actasFirmadasTypes';
import {
  descargarActaFirmada,
  generarNombreArchivoActa,
  listarActasPorEntrega,
  obtenerBlobActaFirmada,
  obtenerUltimaActaFirmada,
  suscribirCambiosActas,
} from '../services/actasFirmadasService';
import { ActaUploader } from './ActaUploader';
import { VisorPdfModal } from './VisorPdfModal';

interface ActaFirmadaPanelProps {
  entrega: EntregaEquipo;
  onSuccess?: (mensaje: string) => void;
  onDescargarActaOriginal?: () => void;
  onActaSubida?: (acta: RegistroActaFirmada) => void;
}

export const ActaFirmadaPanel: React.FC<ActaFirmadaPanelProps> = ({
  entrega,
  onSuccess,
  onDescargarActaOriginal,
  onActaSubida,
}) => {
  const permisos = usePermisos();
  const [actaActiva, setActaActiva] = useState<RegistroActaFirmada | null>(
    null
  );
  const [historial, setHistorial] = useState<RegistroActaFirmada[]>([]);
  const [cargando, setCargando] = useState(true);
  const [mostrarUploader, setMostrarUploader] = useState(false);
  const [descargandoId, setDescargandoId] = useState<string | null>(null);
  const [errorLocal, setErrorLocal] = useState<string | null>(null);

  // Estados del visor de vista previa con Blob URL y renderizado Canvas (compatible con CSP de Power Apps)
  const [vistaPreviaAbierta, setVistaPreviaAbierta] = useState(false);
  const [cargandoVistaPrevia, setCargandoVistaPrevia] = useState(false);
  const [errorVistaPrevia, setErrorVistaPrevia] = useState<string | null>(null);
  const [vistaPreviaBlob, setVistaPreviaBlob] = useState<Blob | null>(null);
  const [vistaPreviaUrl, setVistaPreviaUrl] = useState<string | null>(null);
  const [vistaPreviaNombre, setVistaPreviaNombre] = useState<string>(() =>
    generarNombreArchivoActa(entrega.placaActivo, entrega.id)
  );
  const [actaEnVistaPrevia, setActaEnVistaPrevia] =
    useState<RegistroActaFirmada | null>(null);

  const blobUrlRef = useRef<string | null>(null);

  const liberarBlobUrl = useCallback(() => {
    if (blobUrlRef.current) {
      URL.revokeObjectURL(blobUrlRef.current);
      blobUrlRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      liberarBlobUrl();
    };
  }, [liberarBlobUrl]);

  const cerrarVistaPrevia = useCallback(() => {
    liberarBlobUrl();
    setVistaPreviaBlob(null);
    setVistaPreviaUrl(null);
    setVistaPreviaAbierta(false);
    setCargandoVistaPrevia(false);
    setErrorVistaPrevia(null);
    setActaEnVistaPrevia(null);
  }, [liberarBlobUrl]);

  const aplicarDatos = useCallback(
    (ultima: RegistroActaFirmada | null, todas: RegistroActaFirmada[]) => {
      setErrorLocal(null);
      setActaActiva(ultima);
      setHistorial(todas);
      if (!ultima) {
        setMostrarUploader(true);
      }
      setCargando(false);
    },
    []
  );

  const manejarErrorCarga = useCallback((err: unknown) => {
    setErrorLocal(
      err instanceof Error
        ? err.message
        : 'Error al consultar las actas firmadas.'
    );
    setCargando(false);
  }, []);

  const consultarActas = useCallback(
    () =>
      Promise.all([
        obtenerUltimaActaFirmada(entrega.id),
        listarActasPorEntrega(entrega.id),
      ]),
    [entrega.id]
  );

  const cargarDatos = useCallback(() => {
    consultarActas()
      .then(([ultima, todas]) => aplicarDatos(ultima, todas))
      .catch(manejarErrorCarga);
  }, [aplicarDatos, consultarActas, manejarErrorCarga]);

  useEffect(() => {
    let activo = true;
    consultarActas()
      .then(([ultima, todas]) => {
        if (activo) aplicarDatos(ultima, todas);
      })
      .catch((err) => {
        if (activo) manejarErrorCarga(err);
      });
    const desuscribir = suscribirCambiosActas(cargarDatos);
    return () => {
      activo = false;
      desuscribir();
    };
  }, [aplicarDatos, cargarDatos, consultarActas, manejarErrorCarga]);

  const handleDescargar = async (acta: RegistroActaFirmada) => {
    try {
      setDescargandoId(acta.id);
      setErrorLocal(null);
      await descargarActaFirmada(acta, entrega);
      const nombreDescarga = generarNombreArchivoActa(
        acta.placa || entrega.placaActivo,
        entrega.id
      );
      onSuccess?.(`Acta "${nombreDescarga}" descargada.`);
    } catch (err) {
      setErrorLocal(
        err instanceof Error
          ? err.message
          : 'No se pudo descargar el archivo del acta firmada.'
      );
    } finally {
      setDescargandoId(null);
    }
  };

  const handlePrevisualizar = async (acta: RegistroActaFirmada) => {
    liberarBlobUrl();
    const nombreEsperado = generarNombreArchivoActa(
      acta.placa || entrega.placaActivo,
      entrega.id
    );
    setActaEnVistaPrevia(acta);
    setVistaPreviaNombre(nombreEsperado);
    setVistaPreviaBlob(null);
    setVistaPreviaUrl(null);
    setErrorVistaPrevia(null);
    setCargandoVistaPrevia(true);
    setVistaPreviaAbierta(true);

    try {
      const { blob, nombreArchivo } = await obtenerBlobActaFirmada(
        acta,
        entrega
      );
      const objectUrl = URL.createObjectURL(blob);
      blobUrlRef.current = objectUrl;
      setVistaPreviaNombre(nombreArchivo);
      setVistaPreviaUrl(objectUrl);
      setVistaPreviaBlob(blob);
    } catch (err) {
      setErrorVistaPrevia(
        err instanceof Error
          ? err.message
          : 'No se pudo cargar el archivo desde SharePoint.'
      );
    } finally {
      setCargandoVistaPrevia(false);
    }
  };

  const handleUploadSuccess = (
    _fileUrl: string,
    actaGuardada?: RegistroActaFirmada
  ) => {
    setMostrarUploader(false);
    void cargarDatos();
    if (actaGuardada) {
      onActaSubida?.(actaGuardada);
    }
    const msg = actaGuardada
      ? `Acta firmada "${actaGuardada.nombreArchivo}" guardada exitosamente.`
      : 'Acta firmada cargada exitosamente.';
    onSuccess?.(msg);
  };

  const formatearFechaHora = (isoStr: string) => {
    try {
      const d = new Date(isoStr);
      if (Number.isNaN(d.getTime())) return isoStr;
      return d.toLocaleString('es-CO', {
        dateStyle: 'medium',
        timeStyle: 'short',
      });
    } catch {
      return isoStr;
    }
  };

  const puedeGestionar = !permisos.soloLectura;

  if (cargando && !actaActiva && historial.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center p-12 text-on-surface-variant gap-3">
        <span className="material-symbols-outlined text-[36px] animate-spin text-primary">
          sync
        </span>
        <span className="font-body-sm text-body-sm font-medium">
          Consultando actas firmadas y trazabilidad...
        </span>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5 p-1">
      {/* MENSAJE DE ERROR LOCAL SI OCURRE */}
      {errorLocal && (
        <div
          role="alert"
          className="flex items-center gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-red-900 text-body-sm font-body-sm"
        >
          <span className="material-symbols-outlined text-[20px] text-red-600 shrink-0">
            error
          </span>
          <span className="flex-1">{errorLocal}</span>
          <button
            type="button"
            onClick={() => setErrorLocal(null)}
            className="text-red-700 hover:text-red-900 font-bold"
          >
            ✕
          </button>
        </div>
      )}

      {/* ESTADO DE FIRMA PRINCIPAL */}
      <div className="rounded-xl border border-surface-container bg-surface-container-low/40 p-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                actaActiva
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-amber-100 text-amber-800'
              }`}
            >
              <span className="material-symbols-outlined text-[24px]">
                {actaActiva ? 'verified' : 'pending_actions'}
              </span>
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-title-sm text-title-sm font-bold text-on-surface">
                  {actaActiva
                    ? 'Acta Firmada y Cargada'
                    : 'Acta Pendiente de Firma'}
                </span>
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                    actaActiva
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-300'
                      : 'bg-amber-50 text-amber-800 border border-amber-300'
                  }`}
                >
                  <span className="material-symbols-outlined text-[13px]">
                    {actaActiva ? 'check_circle' : 'schedule'}
                  </span>
                  {actaActiva
                    ? `Vigente (V${actaActiva.version})`
                    : 'Sin acta firmada'}
                </span>
              </div>
              <p className="font-body-sm text-[12px] text-on-surface-variant mt-0.5">
                {actaActiva
                  ? `Documento oficial firmado asociado a ${entrega.responsable} (${entrega.placaActivo})`
                  : `Se requiere que el acta generada sea firmada por ${entrega.responsable} y cargada al expediente.`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
            {actaActiva && puedeGestionar && (
              <button
                type="button"
                onClick={() => setMostrarUploader((prev) => !prev)}
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-surface-container-highest bg-surface-container-lowest text-on-surface font-title-sm text-body-sm font-semibold hover:bg-surface-container transition-colors shadow-xs"
              >
                <span className="material-symbols-outlined text-[17px] text-primary">
                  {mostrarUploader ? 'close' : 'upload_file'}
                </span>
                <span>
                  {mostrarUploader ? 'Ocultar subida' : 'Subir nueva versión'}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* TARJETA DEL DOCUMENTO ACTIVO */}
        {actaActiva && (
          <div className="mt-4 pt-3.5 border-t border-surface-container flex flex-col md:flex-row md:items-center justify-between gap-3 bg-surface-container-lowest p-3.5 rounded-xl border border-surface-container-high/60 shadow-xs">
            <div className="flex items-start gap-3 min-w-0">
              <span className="material-symbols-outlined text-[34px] text-red-600 shrink-0">
                picture_as_pdf
              </span>
              <div className="min-w-0">
                <span className="block font-title-sm text-title-sm font-bold text-on-surface truncate">
                  {actaActiva.nombreArchivo}
                </span>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-[12px] font-body-sm text-on-surface-variant">
                  <span className="font-code-mono font-medium">
                    {actaActiva.tamanoLegible}
                  </span>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1">
                    <span className="material-symbols-outlined text-[13px] text-outline">
                      calendar_today
                    </span>
                    {formatearFechaHora(actaActiva.fechaSubida)}
                  </span>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1">
                    <span className="material-symbols-outlined text-[13px] text-outline">
                      person
                    </span>
                    Subida por: {actaActiva.subidoPor}
                  </span>
                </div>
                {actaActiva.observaciones && (
                  <p className="mt-1.5 text-[12px] text-on-surface-variant italic bg-surface-container-low/60 px-2.5 py-1 rounded">
                    «{actaActiva.observaciones}»
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 self-end md:self-center">
              <button
                type="button"
                onClick={() => void handlePrevisualizar(actaActiva)}
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-surface-container-highest bg-surface-container-low text-on-surface font-title-sm text-body-sm font-semibold hover:bg-surface-container transition-colors"
                title="Abrir vista previa del PDF"
              >
                <span className="material-symbols-outlined text-[17px] text-outline">
                  visibility
                </span>
                <span>Ver</span>
              </button>

              <button
                type="button"
                disabled={descargandoId === actaActiva.id}
                onClick={() => void handleDescargar(actaActiva)}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border border-brand-green-dark/30 bg-brand-green text-brand-black font-title-sm text-body-sm font-bold hover:bg-brand-green-dark transition-colors shadow-xs disabled:opacity-50"
              >
                <span
                  className={`material-symbols-outlined text-[18px] ${
                    descargandoId === actaActiva.id ? 'animate-spin' : ''
                  }`}
                >
                  {descargandoId === actaActiva.id ? 'sync' : 'download'}
                </span>
                <span>
                  {descargandoId === actaActiva.id
                    ? 'Descargando...'
                    : 'Descargar Acta Firmada'}
                </span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* VISOR MODAL DE VISTA PREVIA CENTRALIZADO (CSP-SAFE) */}
      {vistaPreviaAbierta && (
        <VisorPdfModal
          titulo={vistaPreviaNombre}
          subtitulo={`Vista previa del acta firmada · ${entrega.responsable}`}
          blob={vistaPreviaBlob}
          cargandoExterno={cargandoVistaPrevia}
          errorExterno={errorVistaPrevia}
          onReintentar={
            actaEnVistaPrevia
              ? () => void handlePrevisualizar(actaEnVistaPrevia)
              : undefined
          }
          onClose={cerrarVistaPrevia}
          onDescargarDocumento={() => {
            if (vistaPreviaUrl) {
              const a = document.createElement('a');
              a.href = vistaPreviaUrl;
              a.download = vistaPreviaNombre;
              document.body.appendChild(a);
              a.click();
              document.body.removeChild(a);
            } else if (actaEnVistaPrevia) {
              void handleDescargar(actaEnVistaPrevia);
            }
          }}
          descargando={
            Boolean(actaEnVistaPrevia && descargandoId === actaEnVistaPrevia.id)
          }
        />
      )}

      {/* FLUJO SUGERIDO SI ESTÁ PENDIENTE */}
      {!actaActiva && onDescargarActaOriginal && (
        <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-blue-50/70 border border-blue-200 text-blue-950">
          <div className="flex items-center gap-2.5">
            <span className="material-symbols-outlined text-blue-700 text-[22px] shrink-0">
              info
            </span>
            <div className="text-body-sm text-[13px]">
              <span className="font-bold">
                Paso 1: Generar acta en blanco.{' '}
              </span>
              Descargue el acta generada para imprimirla o enviarla a firma
              física o digital.
            </div>
          </div>
          <button
            type="button"
            onClick={onDescargarActaOriginal}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-blue-700 text-white font-title-sm text-[12px] font-bold hover:bg-blue-800 transition-colors shrink-0 shadow-xs"
          >
            <span className="material-symbols-outlined text-[15px]">
              picture_as_pdf
            </span>
            <span>Generar y Descargar</span>
          </button>
        </div>
      )}

      {/* FORMULARIO DE CARGA (UPLOADER) */}
      {puedeGestionar && (mostrarUploader || !actaActiva) && (
        <div className="flex flex-col gap-2">
          {actaActiva && (
            <div className="flex items-center justify-between px-1">
              <span className="font-title-sm text-title-sm font-bold text-on-surface">
                Cargar nueva versión del acta firmada
              </span>
              <button
                type="button"
                onClick={() => setMostrarUploader(false)}
                className="text-body-sm text-on-surface-variant hover:text-on-surface text-[12px] font-medium"
              >
                Cancelar subida
              </button>
            </div>
          )}

          <ActaUploader
            asignacionId={entrega.id}
            empleadoNombre={entrega.responsable}
            placa={entrega.placaActivo}
            correoUsuario={entrega.correoColaborador || entrega.correo}
            versionSugerida={historial.length + 1}
            onUploadSuccess={handleUploadSuccess}
            onCancel={actaActiva ? () => setMostrarUploader(false) : undefined}
          />
        </div>
      )}

      {/* HISTORIAL Y TRAZABILIDAD DE VERSIONES */}
      {historial.length > 0 && (
        <div className="rounded-xl border border-surface-container bg-surface-container-lowest p-4">
          <div className="flex items-center justify-between gap-2 border-b border-surface-container pb-2.5 mb-3">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-primary text-[20px]">
                history
              </span>
              <div>
                <h4 className="font-title-sm text-title-sm font-bold text-on-surface">
                  Historial y Trazabilidad de Entregas
                </h4>
                <p className="font-body-sm text-[12px] text-on-surface-variant">
                  {historial.length}{' '}
                  {historial.length === 1 ? 'registro' : 'versiones'} de acta
                  firmada archivadas
                </p>
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-body-sm text-on-surface">
              <thead>
                <tr className="border-b border-surface-container bg-surface-container-low/50 text-[11px] font-bold uppercase tracking-wider text-on-surface-variant font-label-caps">
                  <th className="py-2.5 px-3">Versión</th>
                  <th className="py-2.5 px-3">Fecha y Hora</th>
                  <th className="py-2.5 px-3">Documento</th>
                  <th className="py-2.5 px-3">Subido por</th>
                  <th className="py-2.5 px-3 text-right">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-container">
                {historial.map((item) => (
                  <tr
                    key={item.id}
                    className={`hover:bg-surface-container-low/40 transition-colors ${
                      item.activo ? 'bg-secondary-container/15' : ''
                    }`}
                  >
                    <td className="py-2.5 px-3 align-middle font-code-mono">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold">V{item.version}</span>
                        {item.activo && (
                          <span className="px-1.5 py-0.2 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold uppercase">
                            Vigente
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="py-2.5 px-3 align-middle text-[12px] text-on-surface-variant whitespace-nowrap">
                      {formatearFechaHora(item.fechaSubida)}
                    </td>

                    <td className="py-2.5 px-3 align-middle">
                      <div className="flex flex-col min-w-0 max-w-[220px]">
                        <span className="font-medium truncate text-on-surface text-[13px]">
                          {item.nombreArchivo}
                        </span>
                        <div className="flex items-center gap-2 text-[11px] text-on-surface-variant font-code-mono">
                          <span>{item.tamanoLegible}</span>
                          {item.observaciones && (
                            <span
                              className="truncate italic text-outline"
                              title={item.observaciones}
                            >
                              · {item.observaciones}
                            </span>
                          )}
                        </div>
                      </div>
                    </td>

                    <td className="py-2.5 px-3 align-middle text-[12px] text-on-surface-variant">
                      {item.subidoPor}
                    </td>

                    <td className="py-2.5 px-3 align-middle text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handlePrevisualizar(item)}
                          className="p-1 rounded text-on-surface-variant hover:text-primary hover:bg-surface-container transition-colors"
                          title="Vista previa"
                        >
                          <span className="material-symbols-outlined text-[17px]">
                            visibility
                          </span>
                        </button>
                        <button
                          type="button"
                          disabled={descargandoId === item.id}
                          onClick={() => void handleDescargar(item)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-surface-container-low hover:bg-surface-container-high text-primary font-body-sm text-[12px] font-semibold transition-colors disabled:opacity-50"
                          title="Descargar este archivo"
                        >
                          <span
                            className={`material-symbols-outlined text-[15px] ${
                              descargandoId === item.id ? 'animate-spin' : ''
                            }`}
                          >
                            {descargandoId === item.id ? 'sync' : 'download'}
                          </span>
                          <span>Descargar</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
