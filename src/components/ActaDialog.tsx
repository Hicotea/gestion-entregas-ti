import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { leerSesion } from '../auth/sesion';
import {
  construirDatosActa,
  crearDatosDialogoPorDefecto,
  formatearFechaActa,
  guardarDatosDialogoEnSesion,
  leerDatosDialogoGuardados,
  type DatosDialogoActa,
} from '../data/actaDatos';
import {
  descargarPdf,
  generarActaPdf,
  nombreArchivoActa,
} from '../data/actaPdf';
import { LOGO_CONTOSO_DATA_URI } from '../data/logoContoso';
import {
  RESPONSABLE_TIC_CARGO,
  RESPONSABLE_TIC_NOMBRE,
} from '../data/firmaResponsableTic';
import {
  correoValido,
  estadoFirmaBloqueado,
  etiquetaEstadoFirma,
  formatearFechaFirma,
  normalizarEstadoFirma,
} from '../data/firma';
import {
  OTROS_ACCESORIOS_DEFECTO,
  SOFTWARE_CONFIGURACION_DEFECTO,
  type IdAccesorioActa,
  type IdSoftwareActa,
} from '../data/plantillaActa';
import {
  enviarActaParaFirma,
  obtenerEntregaSharePoint,
} from '../data/sharepoint';
import type { EntregaEquipo } from '../data/types';
import type { RegistroActaFirmada } from '../data/actasFirmadasTypes';
import {
  obtenerUltimaActaFirmada,
  suscribirCambiosActas,
} from '../services/actasFirmadasService';
import { ActaFirmadaPanel } from './ActaFirmadaPanel';
import { EstadoFirmaBadge } from './EstadoFirmaBadge';

/**
 * Genera el archivo PDF del Acta de Entrega con pdf-lib (JavaScript puro).
 * Valida permisos dentro de `construirDatosActa`.
 */
async function generarPdfActa(
  entrega: EntregaEquipo,
  dialogo: DatosDialogoActa
): Promise<{
  bytes: Uint8Array;
  nombreArchivo: string;
  codigoActa: string;
}> {
  const datos = construirDatosActa(entrega, dialogo, new Date());
  const bytes = await generarActaPdf(datos, LOGO_CONTOSO_DATA_URI);
  const nombreArchivo = nombreArchivoActa(datos.usuario.nombres, datos.revision);
  return { bytes, nombreArchivo, codigoActa: datos.codigo };
}

/**
 * Genera el archivo PDF del Acta de Entrega y dispara la descarga directa.
 */
async function generarYDescargarActaPdf(
  entrega: EntregaEquipo,
  dialogo: DatosDialogoActa
): Promise<{ nombreArchivo: string; codigoActa: string }> {
  const generado = await generarPdfActa(entrega, dialogo);
  descargarPdf(generado.bytes, generado.nombreArchivo);
  return {
    nombreArchivo: generado.nombreArchivo,
    codigoActa: generado.codigoActa,
  };
}

/**
 * El Responsable TIC es siempre el mismo, sin importar el usuario logueado ni los datos guardados.
 */
function conResponsableTicFijo(datos: DatosDialogoActa): DatosDialogoActa {
  return {
    ...datos,
    entregaResponsableTic: RESPONSABLE_TIC_NOMBRE,
    cargoResponsableTic: RESPONSABLE_TIC_CARGO,
  };
}

interface ActaDialogProps {
  entrega: EntregaEquipo | null;
  onClose: () => void;
  onSuccess?: (nombreArchivo: string, codigoActa: string) => void;
  onNotificar?: (titulo: string, descripcion: string, icono?: string) => void;
  onActaEnviada?: (entrega: EntregaEquipo) => void;
  onSincronizarEntrega?: (entrega: EntregaEquipo) => void;
  pestanaInicial?: 'generar' | 'firmada';
}

type SeccionPlegableId = 'general' | 'accesorios' | 'monitor' | 'software';

export function ActaDialog({
  entrega,
  onClose,
  onSuccess,
  onNotificar,
  onActaEnviada,
  onSincronizarEntrega,
  pestanaInicial = 'generar',
}: ActaDialogProps) {
  const [pestanaActiva, setPestanaActiva] = useState<'generar' | 'firmada'>(
    pestanaInicial
  );
  const entregaId = entrega?.id ?? '';
  const [entregaFresca, setEntregaFresca] = useState<EntregaEquipo | null>(
    null
  );
  const [actaFirmadaEstado, setActaFirmadaEstado] = useState<{
    entregaId: string;
    acta: RegistroActaFirmada | null;
  } | null>(null);

  useEffect(() => {
    if (!entregaId) return;
    let activo = true;
    obtenerEntregaSharePoint(entregaId)
      .then((actualizada) => {
        if (!activo) return;
        setEntregaFresca(actualizada);
        onSincronizarEntrega?.(actualizada);
      })
      .catch((err) => {
        console.warn(
          'No se pudo consultar la entrega en tiempo real al abrir el acta:',
          err
        );
      });
    return () => {
      activo = false;
    };
  }, [entregaId, onSincronizarEntrega]);

  useEffect(() => {
    if (!entregaId) return;
    let activo = true;
    const actualizar = () => {
      obtenerUltimaActaFirmada(entregaId)
        .then((acta) => {
          if (activo) setActaFirmadaEstado({ entregaId, acta });
        })
        .catch(() => {});
    };
    actualizar();
    const desuscribir = suscribirCambiosActas(actualizar);
    return () => {
      activo = false;
      desuscribir();
    };
  }, [entregaId]);

  const [datos, setDatos] = useState<DatosDialogoActa>(() =>
    conResponsableTicFijo(
      entrega
        ? leerDatosDialogoGuardados(entrega.id)
        : crearDatosDialogoPorDefecto()
    )
  );

  const [seccionesAbiertas, setSeccionesAbiertas] = useState<
    Record<SeccionPlegableId, boolean>
  >({
    general: true,
    accesorios: false,
    monitor: false,
    software: false,
  });

  const [generando, setGenerando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorTitulo, setErrorTitulo] = useState(
    'Error al generar el Acta de Entrega'
  );

  if (!entrega) return null;

  const entregaActual =
    entregaFresca && entregaFresca.id === entrega.id ? entregaFresca : entrega;

  const actaFirmadaActiva =
    actaFirmadaEstado?.entregaId === entregaActual.id
      ? actaFirmadaEstado.acta
      : null;
  const codigoVistaPrevia = `ACTA-${entregaActual.placaActivo?.trim() || entregaActual.id || 'SINCODIGO'}-R1`;
  const tieneCombo = Boolean(entregaActual.comboEntregado?.trim());
  const tieneRutaPdf = Boolean(entregaActual.rutaPdf?.trim());
  const estadoEnvioTexto = (entregaActual.estadoEnvio ?? '').trim();
  const estadoEfectivo =
    !tieneRutaPdf || !estadoEnvioTexto || estadoEnvioTexto === 'Borrador'
      ? 'Borrador'
      : entregaActual.estadoFirma && entregaActual.estadoFirma !== 'Borrador'
        ? entregaActual.estadoFirma
        : estadoEnvioTexto;
  const estadoFirma = normalizarEstadoFirma(estadoEfectivo);
  const bloqueada = estadoFirmaBloqueado(estadoFirma);
  const puedeEnviarActa =
    estadoFirma === 'Borrador' || estadoFirma === 'Rechazado';
  const correoColaborador = (
    entregaActual.correoColaborador?.trim() ||
    entregaActual.correo?.trim() ||
    ''
  ).trim();
  const ocupado = generando || enviando;

  const alternarSeccion = (id: SeccionPlegableId) => {
    setSeccionesAbiertas((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const actualizarCampoSimple = <
    K extends
      | 'entregaResponsableTic'
      | 'cargoResponsableTic'
      | 'areaDependencia'
      | 'tamanoPantallaEquipo',
  >(
    campo: K,
    valor: DatosDialogoActa[K]
  ) => {
    setDatos((prev) => {
      const siguiente = { ...prev, [campo]: valor };
      guardarDatosDialogoEnSesion(entrega.id, siguiente);
      return siguiente;
    });
  };

  const alternarAccesorio = (id: IdAccesorioActa) => {
    setDatos((prev) => {
      const siguiente: DatosDialogoActa = {
        ...prev,
        otrosAccesorios: {
          ...prev.otrosAccesorios,
          [id]: !prev.otrosAccesorios[id],
        },
      };
      guardarDatosDialogoEnSesion(entrega.id, siguiente);
      return siguiente;
    });
  };

  const actualizarMonitor = (
    campo: keyof DatosDialogoActa['monitor'],
    valor: string
  ) => {
    setDatos((prev) => {
      const siguiente: DatosDialogoActa = {
        ...prev,
        monitor: {
          ...prev.monitor,
          [campo]: valor,
        },
      };
      guardarDatosDialogoEnSesion(entrega.id, siguiente);
      return siguiente;
    });
  };

  const alternarSoftware = (id: IdSoftwareActa) => {
    setDatos((prev) => {
      const actual = prev.software[id];
      const siguiente: DatosDialogoActa = {
        ...prev,
        software: {
          ...prev.software,
          [id]: {
            marcado: !actual.marcado,
            detalle: actual.detalle,
          },
        },
      };
      guardarDatosDialogoEnSesion(entrega.id, siguiente);
      return siguiente;
    });
  };

  const actualizarDetalleSoftware = (id: IdSoftwareActa, detalle: string) => {
    setDatos((prev) => {
      const actual = prev.software[id];
      const siguiente: DatosDialogoActa = {
        ...prev,
        software: {
          ...prev.software,
          [id]: {
            marcado: actual.marcado,
            detalle,
          },
        },
      };
      guardarDatosDialogoEnSesion(entrega.id, siguiente);
      return siguiente;
    });
  };

  const restaurarPorDefecto = () => {
    const porDefecto = conResponsableTicFijo(crearDatosDialogoPorDefecto());
    setDatos(porDefecto);
    guardarDatosDialogoEnSesion(entrega.id, porDefecto);
    setErrorMsg(null);
  };

  const handleGenerarPdf = async (e: React.FormEvent) => {
    e.preventDefault();
    if (ocupado) return;
    setErrorTitulo('Error al generar el Acta de Entrega');
    setErrorMsg(null);
    setGenerando(true);
    try {
      const datosFijos = conResponsableTicFijo(datos);
      guardarDatosDialogoEnSesion(entrega.id, datosFijos);
      const impreso = await generarYDescargarActaPdf(entrega, datosFijos);
      onSuccess?.(impreso.nombreArchivo, impreso.codigoActa);
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'No se pudo generar el PDF del Acta de Entrega. Intente nuevamente.'
      );
    } finally {
      setGenerando(false);
    }
  };

  const handleEnviarActa = async () => {
    if (ocupado || !puedeEnviarActa) return;
    if (
      !window.confirm(
        '¿El acta está completa? No podrá editarse después.'
      )
    ) {
      return;
    }

    setErrorTitulo('No se pudo enviar el acta para firma');
    setErrorMsg(null);

    if (!correoColaborador || !correoValido(correoColaborador)) {
      setErrorMsg(
        'El correo del colaborador no está registrado o no es válido. Actualice el correo de la entrega antes de enviar el acta.'
      );
      return;
    }

    setEnviando(true);
    try {
      const datosFijos = conResponsableTicFijo(datos);
      guardarDatosDialogoEnSesion(entrega.id, datosFijos);
      const generado = await generarPdfActa(entrega, datosFijos);
      const sesion = leerSesion();
      const generadoPor =
        sesion?.nombre?.trim() || sesion?.usuario?.trim() || 'usuario';
      const resultado = await enviarActaParaFirma({
        id: entrega.id,
        codigoActa: generado.codigoActa,
        pdf: generado.bytes,
        generadoPor,
        correoColaborador,
      });
      setEntregaFresca(resultado.entrega);
      onActaEnviada?.(resultado.entrega);
      if (!onActaEnviada) {
        onNotificar?.(
          'Acta enviada para firma',
          `El acta de ${entrega.responsable} quedó pendiente de firma y ya no puede editarse.`,
          'send'
        );
      }
    } catch (err) {
      console.error('Error al enviar el acta a SharePoint:', err);
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'No se pudo enviar el acta para firma. Intente nuevamente.'
      );
    } finally {
      setEnviando(false);
    }
  };

  const accesoriosMarcadosCount = Object.values(datos.otrosAccesorios).filter(
    Boolean
  ).length;
  const softwareMarcadoCount = Object.values(datos.software).filter(
    (s) => s.marcado
  ).length;
  const monitorConDatos = Boolean(
    datos.monitor.marca.trim() ||
      datos.monitor.numeroActivo.trim() ||
      datos.monitor.tamano.trim() ||
      datos.monitor.serie.trim() ||
      datos.monitor.placaTic.trim()
  );

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="ui-modal-portal"
      onMouseDown={(e) => {
        if (!ocupado && e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className="ui-modal-portal__backdrop"
        onClick={() => !ocupado && onClose()}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="acta-dialog-titulo"
        className="ui-modal-card max-w-4xl"
      >
        {/* Encabezado del diálogo */}
        <header className="flex items-start justify-between gap-4 border-b border-surface-container bg-surface-container-low px-4 sm:px-6 py-3.5 sm:py-4 shrink-0">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-green/20 text-primary shrink-0">
              <span className="material-symbols-outlined text-[22px]">
                {pestanaActiva === 'firmada' ? 'draw' : 'picture_as_pdf'}
              </span>
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id="acta-dialog-titulo"
                  className="font-headline-sm text-headline-sm font-bold text-brand-black"
                >
                  Gestión de Acta de Entrega TIC
                </h2>
                <span className="rounded bg-secondary-container px-2 py-0.5 font-code-mono text-code-mono font-bold text-on-secondary-fixed">
                  {codigoVistaPrevia}
                </span>
                <EstadoFirmaBadge estado={estadoFirma} />
                {actaFirmadaActiva && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-bold">
                    <span className="material-symbols-outlined text-[13px]">
                      verified
                    </span>
                    Documento firmado (V{actaFirmadaActiva.version})
                  </span>
                )}
              </div>
              <p className="mt-0.5 font-body-sm text-body-sm text-on-surface-variant">
                Expediente de entrega para{' '}
                <strong className="text-on-surface">
                  {entrega.responsable}
                </strong>{' '}
                · Placa: {entrega.placaActivo || 'Sin placa'}
              </p>
              {estadoFirma === 'Firmado' && (
                <p className="mt-1 font-body-sm text-body-sm text-emerald-800">
                  Firmado por{' '}
                  <strong>{entrega.firmadoPor || '—'}</strong>
                  {entrega.fechaFirma
                    ? ` · ${formatearFechaFirma(entrega.fechaFirma)}`
                    : ''}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            disabled={ocupado}
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-on-surface-variant hover:bg-surface-container disabled:opacity-40"
            aria-label="Cerrar diálogo de acta"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </header>

        {/* Pestañas de navegación unificada */}
        <div className="flex border-b border-surface-container bg-surface-container-low px-6 pt-1 gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setPestanaActiva('generar')}
            className={`inline-flex items-center gap-2 border-b-2 py-2.5 px-3.5 font-title-sm text-body-sm font-semibold transition-colors ${
              pestanaActiva === 'generar'
                ? 'border-brand-green-dark text-brand-black bg-surface-container-lowest rounded-t-lg shadow-2xs font-bold'
                : 'border-transparent text-on-surface-variant hover:text-on-surface hover:bg-surface-container/50'
            }`}
          >
            <span className="material-symbols-outlined text-[18px]">
              description
            </span>
            <span>Generar y Descargar Acta</span>
          </button>

          <button
            type="button"
            onClick={() => setPestanaActiva('firmada')}
            className={`inline-flex items-center gap-2 border-b-2 py-2.5 px-3.5 font-title-sm text-body-sm font-semibold transition-colors ${
              pestanaActiva === 'firmada'
                ? 'border-brand-green-dark text-brand-black bg-surface-container-lowest rounded-t-lg shadow-2xs font-bold'
                : 'border-transparent text-on-surface-variant hover:text-on-surface hover:bg-surface-container/50'
            }`}
          >
            <span className="material-symbols-outlined text-[18px]">
              draw
            </span>
            <span>Cargar y Gestionar Acta Firmada</span>
            {actaFirmadaActiva ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 text-emerald-800 px-2 py-0.2 text-[10px] font-bold">
                <span className="material-symbols-outlined text-[11px]">check</span>
                Firmada
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 text-amber-800 px-2 py-0.2 text-[10px] font-bold">
                Pendiente
              </span>
            )}
          </button>
        </div>

        {/* Contenido según la pestaña activa */}
        {pestanaActiva === 'firmada' ? (
          <div className="flex flex-1 flex-col overflow-hidden">
            <div className="flex-1 overflow-y-auto p-6">
              <ActaFirmadaPanel
                entrega={entregaActual}
                onSuccess={(msg) =>
                  onNotificar?.('Acta firmada', msg, 'verified')
                }
                onDescargarActaOriginal={() => setPestanaActiva('generar')}
                onActaSubida={(acta) => {
                  const actualizada: EntregaEquipo = {
                    ...entregaActual,
                    tieneActaFirmada: true,
                    actaFirmadaRuta:
                      acta.actaFirmadaRuta || entregaActual.actaFirmadaRuta,
                  };
                  setEntregaFresca(actualizada);
                  onSincronizarEntrega?.(actualizada);
                }}
              />
            </div>
            <footer className="flex items-center justify-end border-t border-surface-container bg-surface-container-low px-6 py-3.5 shrink-0">
              <button
                type="button"
                onClick={onClose}
                className="h-10 rounded-lg border border-outline-variant/40 bg-surface-container-lowest px-5 font-title-sm text-title-sm text-on-surface hover:bg-surface-container transition-colors"
              >
                Cerrar
              </button>
            </footer>
          </div>
        ) : (
          <form
            onSubmit={(e) => void handleGenerarPdf(e)}
            className="flex flex-1 flex-col overflow-hidden"
          >
            <div className="flex-1 overflow-y-auto p-6 space-y-4">
              {estadoFirma === 'Rechazado' && (
                <div className="flex items-start gap-2.5 rounded-xl border border-error/30 bg-error-container/60 px-4 py-3 font-body-sm text-body-sm text-on-error-container">
                  <span className="material-symbols-outlined text-[20px] text-error shrink-0">
                    cancel
                  </span>
                  <div className="flex-1">
                    <strong className="block font-semibold">
                      Acta rechazada
                    </strong>
                    <span className="block whitespace-pre-wrap">
                      {entrega.comentarioFirma?.trim() ||
                        'No se registró un comentario de rechazo.'}
                    </span>
                    <span className="mt-1 block text-[12px] opacity-80">
                      Puede corregir los datos y volver a enviarla para firma.
                    </span>
                  </div>
                </div>
              )}

              {bloqueada && (
                <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 font-body-sm text-body-sm text-amber-900">
                  <span className="material-symbols-outlined text-[20px] text-amber-700 shrink-0">
                    lock
                  </span>
                  <div className="flex-1">
                    <strong className="block font-semibold">
                      Acta bloqueada para edición
                    </strong>
                    <span className="block">
                      El acta ya fue enviada para firma (estado:{' '}
                      {etiquetaEstadoFirma(estadoFirma)}).
                      {entregaActual.fechaEnvioFirma
                        ? ` Enviada el ${formatearFechaFirma(entregaActual.fechaEnvioFirma)}.`
                        : ''}
                      {correoColaborador
                        ? ` Correo del colaborador: ${correoColaborador}.`
                        : ''}
                    </span>
                  </div>
                </div>
              )}

              {actaFirmadaActiva && (
                <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-950 font-body-sm text-[13px]">
                  <div className="flex items-center gap-2.5">
                    <span className="material-symbols-outlined text-[20px] text-emerald-700 shrink-0">
                      verified
                    </span>
                    <div>
                      <span className="font-bold">Acta firmada cargada: </span>
                      Esta entrega ya cuenta con un acta firmada vigente ({actaFirmadaActiva.nombreArchivo}).
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPestanaActiva('firmada')}
                    className="inline-flex items-center gap-1 h-8 px-3 rounded-lg bg-emerald-700 text-white font-title-sm text-[12px] font-bold hover:bg-emerald-800 transition-colors shrink-0 shadow-xs"
                  >
                    <span className="material-symbols-outlined text-[15px]">
                      visibility
                    </span>
                    <span>Consultar acta firmada</span>
                  </button>
                </div>
              )}
            {errorMsg && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-error/30 bg-error-container/70 px-4 py-3 font-body-sm text-body-sm text-on-error-container"
              >
                <span className="material-symbols-outlined text-[20px] text-error shrink-0">
                  error
                </span>
                <div className="flex-1">
                  <strong className="font-semibold block">
                    {errorTitulo}
                  </strong>
                  <span>{errorMsg}</span>
                </div>
              </div>
            )}

            {/* Resumen de solo lectura de la entrega en SharePoint */}
            <section
              aria-label="Resumen de la entrega"
              className="rounded-xl border border-surface-container-highest bg-surface-container-low/70 p-4"
            >
              <div className="flex items-center justify-between gap-2 mb-2.5">
                <div className="flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-[18px] text-primary">
                    fact_check
                  </span>
                  <span className="font-label-caps text-label-caps uppercase font-bold text-on-surface">
                    Resumen de la entrega (solo lectura · Relacion-Entregas)
                  </span>
                </div>
                <span className="font-code-mono text-code-mono text-on-surface-variant">
                  Fecha:{' '}
                  {formatearFechaActa(entrega.fechaEntrega) || 'Sin fecha'}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <div className="rounded-lg bg-surface-container-lowest p-2.5 border border-surface-container">
                  <span className="font-label-caps text-label-caps uppercase text-outline block">
                    Responsable que recibe
                  </span>
                  <span className="font-body-sm text-body-sm font-semibold text-on-surface block truncate">
                    {entrega.responsable || '—'}
                  </span>
                  <span className="font-body-sm text-body-sm text-on-surface-variant block truncate">
                    {entrega.cargo || 'Sin cargo'}{' '}
                    {entrega.centroOperativo
                      ? `· ${entrega.centroOperativo}`
                      : ''}
                  </span>
                </div>

                <div className="rounded-lg bg-surface-container-lowest p-2.5 border border-surface-container">
                  <span className="font-label-caps text-label-caps uppercase text-outline block">
                    Equipo y Placa TIC
                  </span>
                  <div className="flex items-center gap-1.5">
                    <span className="font-code-mono text-code-mono font-bold text-primary">
                      {entrega.placaActivo || 'Sin placa'}
                    </span>
                    <span className="text-outline">·</span>
                    <span className="font-body-sm text-body-sm font-semibold text-on-surface truncate">
                      {entrega.equipoNombre || '—'}
                    </span>
                  </div>
                  <span className="font-code-mono text-code-mono text-on-surface-variant block truncate">
                    {[entrega.marca, entrega.modelo]
                      .filter(Boolean)
                      .join(' ') || '—'}{' '}
                    {entrega.serialEquipo ? `(S/N: ${entrega.serialEquipo})` : ''}
                  </span>
                </div>

                <div className="rounded-lg bg-surface-container-lowest p-2.5 border border-surface-container">
                  <span className="font-label-caps text-label-caps uppercase text-outline block">
                    Periféricos registrados
                  </span>
                  <div className="mt-0.5 flex flex-col gap-0.5 font-body-sm text-body-sm text-on-surface">
                    {tieneCombo && (
                      <div className="text-[12px]">
                        <strong className="text-primary">
                          Combo: {entrega.comboEntregado}
                        </strong>
                        <span className="block font-code-mono text-[11px] text-on-surface-variant">
                          Caja: {entrega.serieCaja || '—'} · Tec:{' '}
                          {entrega.serieTeclado || '—'} · Mou:{' '}
                          {entrega.serieMouse || '—'}
                        </span>
                      </div>
                    )}
                    {entrega.perifericos
                      .filter(
                        (p) =>
                          !tieneCombo ||
                          (p.categoria !== 'teclado' && p.categoria !== 'mouse')
                      )
                      .map((p) => (
                        <div
                          key={p.categoria}
                          className="flex items-center justify-between gap-1 text-[12px]"
                        >
                          <span className="truncate">{p.nombre}</span>
                          {p.serial && (
                            <span className="font-code-mono text-[11px] text-on-surface-variant shrink-0">
                              {p.serial}
                            </span>
                          )}
                        </div>
                      ))}
                    {!tieneCombo && entrega.perifericos.length === 0 && (
                      <span className="text-outline italic">
                        Sin periféricos asignados
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </section>

            {/* SECCIÓN PLEGABLE 1: Responsable TIC, Área y Tamaño de pantalla */}
            <div className="rounded-xl border border-surface-container overflow-hidden bg-surface-container-lowest">
              <button
                type="button"
                onClick={() => alternarSeccion('general')}
                className="flex w-full items-center justify-between gap-3 bg-surface-container-low/60 px-4 py-3 text-left hover:bg-surface-container transition-colors"
                aria-expanded={seccionesAbiertas.general}
              >
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-[20px] text-primary">
                    badge
                  </span>
                  <span className="font-title-sm text-title-sm font-bold text-on-surface">
                    1. Responsable TIC, Área y Pantalla del Equipo
                  </span>
                </div>
                <span className="material-symbols-outlined text-[20px] text-on-surface-variant">
                  {seccionesAbiertas.general ? 'expand_less' : 'expand_more'}
                </span>
              </button>

              {seccionesAbiertas.general && (
                <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2 border-t border-surface-container">
                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="acta-entrega-tic"
                      className="font-label-caps text-label-caps uppercase text-on-surface-variant font-semibold"
                    >
                      Entrega (responsable TIC)
                    </label>
                    <input
                      id="acta-entrega-tic"
                      type="text"
                      value={RESPONSABLE_TIC_NOMBRE}
                      readOnly
                      aria-readonly="true"
                      placeholder="Nombre completo de quien realiza la entrega TIC"
                      className="h-10 cursor-not-allowed rounded-lg border border-surface-container-highest bg-surface-container-low px-3 font-body-sm text-body-sm text-on-surface-variant focus:outline-none"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="acta-cargo-tic"
                      className="font-label-caps text-label-caps uppercase text-on-surface-variant font-semibold"
                    >
                      Cargo del responsable TIC
                    </label>
                    <input
                      id="acta-cargo-tic"
                      type="text"
                      value={RESPONSABLE_TIC_CARGO}
                      readOnly
                      aria-readonly="true"
                      placeholder="Auxiliar General de Soporte TIC"
                      className="h-10 cursor-not-allowed rounded-lg border border-surface-container-highest bg-surface-container-low px-3 font-body-sm text-body-sm text-on-surface-variant focus:outline-none"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="acta-area-dependencia"
                      className="font-label-caps text-label-caps uppercase text-on-surface-variant font-semibold"
                    >
                      Área / Dependencia (opcional)
                    </label>
                    <input
                      id="acta-area-dependencia"
                      type="text"
                      value={datos.areaDependencia}
                      disabled={bloqueada}
                      onChange={(e) =>
                        actualizarCampoSimple('areaDependencia', e.target.value)
                      }
                      placeholder="Ej. Gestión Humana, Ingeniería, Contabilidad..."
                      className="h-10 rounded-lg border border-surface-container-highest bg-surface-container-lowest px-3 font-body-sm text-body-sm text-on-surface focus:border-primary focus:outline-none"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="acta-tamano-pantalla"
                      className="font-label-caps text-label-caps uppercase text-on-surface-variant font-semibold"
                    >
                      Tamaño de pantalla del equipo (opcional)
                    </label>
                    <input
                      id="acta-tamano-pantalla"
                      type="text"
                      value={datos.tamanoPantallaEquipo}
                      disabled={bloqueada}
                      onChange={(e) =>
                        actualizarCampoSimple(
                          'tamanoPantallaEquipo',
                          e.target.value
                        )
                      }
                      placeholder="Ej. 14 in, 15.6 in..."
                      className="h-10 rounded-lg border border-surface-container-highest bg-surface-container-lowest px-3 font-body-sm text-body-sm text-on-surface focus:border-primary focus:outline-none"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* SECCIÓN PLEGABLE 2: Otros accesorios */}
            <div className="rounded-xl border border-surface-container overflow-hidden bg-surface-container-lowest">
              <button
                type="button"
                onClick={() => alternarSeccion('accesorios')}
                className="flex w-full items-center justify-between gap-3 bg-surface-container-low/60 px-4 py-3 text-left hover:bg-surface-container transition-colors"
                aria-expanded={seccionesAbiertas.accesorios}
              >
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-[20px] text-primary">
                    cable
                  </span>
                  <span className="font-title-sm text-title-sm font-bold text-on-surface">
                    2. Otros accesorios ({accesoriosMarcadosCount}{' '}
                    seleccionados)
                  </span>
                </div>
                <span className="material-symbols-outlined text-[20px] text-on-surface-variant">
                  {seccionesAbiertas.accesorios ? 'expand_less' : 'expand_more'}
                </span>
              </button>

              {seccionesAbiertas.accesorios && (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2.5 p-4 border-t border-surface-container">
                  {OTROS_ACCESORIOS_DEFECTO.map((acc) => {
                    const checked = Boolean(datos.otrosAccesorios[acc.id]);
                    return (
                      <label
                        key={acc.id}
                        className={`flex items-center gap-2.5 rounded-lg border px-3 py-2 cursor-pointer transition-colors ${
                          checked
                            ? 'border-primary/40 bg-secondary-container/40 text-on-surface font-semibold'
                            : 'border-surface-container bg-surface-container-lowest text-on-surface-variant hover:bg-surface-container-low'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={bloqueada}
                          onChange={() => alternarAccesorio(acc.id)}
                          className="h-4 w-4 accent-brand-green-action rounded disabled:opacity-60"
                        />
                        <span className="font-body-sm text-body-sm">
                          {acc.etiqueta}
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            {/* SECCIÓN PLEGABLE 3: Pantalla / Monitor */}
            <div className="rounded-xl border border-surface-container overflow-hidden bg-surface-container-lowest">
              <button
                type="button"
                onClick={() => alternarSeccion('monitor')}
                className="flex w-full items-center justify-between gap-3 bg-surface-container-low/60 px-4 py-3 text-left hover:bg-surface-container transition-colors"
                aria-expanded={seccionesAbiertas.monitor}
              >
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-[20px] text-primary">
                    desktop_windows
                  </span>
                  <span className="font-title-sm text-title-sm font-bold text-on-surface">
                    3. Pantalla / Monitor adicional{' '}
                    {monitorConDatos ? '(con datos)' : '(opcional)'}
                  </span>
                </div>
                <span className="material-symbols-outlined text-[20px] text-on-surface-variant">
                  {seccionesAbiertas.monitor ? 'expand_less' : 'expand_more'}
                </span>
              </button>

              {seccionesAbiertas.monitor && (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3 p-4 border-t border-surface-container">
                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="monitor-marca"
                      className="font-label-caps text-label-caps uppercase text-on-surface-variant font-semibold"
                    >
                      Marca
                    </label>
                    <input
                      id="monitor-marca"
                      type="text"
                      value={datos.monitor.marca}
                      disabled={bloqueada}
                      onChange={(e) =>
                        actualizarMonitor('marca', e.target.value)
                      }
                      placeholder="Ej. Dell, LG..."
                      className="h-9 rounded-lg border border-surface-container-highest bg-surface-container-lowest px-2.5 font-body-sm text-body-sm text-on-surface focus:border-primary focus:outline-none"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="monitor-activo"
                      className="font-label-caps text-label-caps uppercase text-on-surface-variant font-semibold"
                    >
                      N.º activo
                    </label>
                    <input
                      id="monitor-activo"
                      type="text"
                      value={datos.monitor.numeroActivo}
                      disabled={bloqueada}
                      onChange={(e) =>
                        actualizarMonitor('numeroActivo', e.target.value)
                      }
                      placeholder="Ej. AF0000-M"
                      className="h-9 rounded-lg border border-surface-container-highest bg-surface-container-lowest px-2.5 font-code-mono text-code-mono text-on-surface focus:border-primary focus:outline-none"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="monitor-tamano"
                      className="font-label-caps text-label-caps uppercase text-on-surface-variant font-semibold"
                    >
                      Tamaño
                    </label>
                    <input
                      id="monitor-tamano"
                      type="text"
                      value={datos.monitor.tamano}
                      disabled={bloqueada}
                      onChange={(e) =>
                        actualizarMonitor('tamano', e.target.value)
                      }
                      placeholder="Ej. 24 in"
                      className="h-9 rounded-lg border border-surface-container-highest bg-surface-container-lowest px-2.5 font-body-sm text-body-sm text-on-surface focus:border-primary focus:outline-none"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="monitor-serie"
                      className="font-label-caps text-label-caps uppercase text-on-surface-variant font-semibold"
                    >
                      Serie
                    </label>
                    <input
                      id="monitor-serie"
                      type="text"
                      value={datos.monitor.serie}
                      disabled={bloqueada}
                      onChange={(e) =>
                        actualizarMonitor('serie', e.target.value)
                      }
                      placeholder="Serie del monitor"
                      className="h-9 rounded-lg border border-surface-container-highest bg-surface-container-lowest px-2.5 font-code-mono text-code-mono text-on-surface focus:border-primary focus:outline-none"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="monitor-placa"
                      className="font-label-caps text-label-caps uppercase text-on-surface-variant font-semibold"
                    >
                      Placa TIC
                    </label>
                    <input
                      id="monitor-placa"
                      type="text"
                      value={datos.monitor.placaTic}
                      disabled={bloqueada}
                      onChange={(e) =>
                        actualizarMonitor('placaTic', e.target.value)
                      }
                      placeholder="Placa TIC"
                      className="h-9 rounded-lg border border-surface-container-highest bg-surface-container-lowest px-2.5 font-code-mono text-code-mono text-on-surface focus:border-primary focus:outline-none"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* SECCIÓN PLEGABLE 4: Software y configuración */}
            <div className="rounded-xl border border-surface-container overflow-hidden bg-surface-container-lowest">
              <button
                type="button"
                onClick={() => alternarSeccion('software')}
                className="flex w-full items-center justify-between gap-3 bg-surface-container-low/60 px-4 py-3 text-left hover:bg-surface-container transition-colors"
                aria-expanded={seccionesAbiertas.software}
              >
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-[20px] text-primary">
                    apps
                  </span>
                  <span className="font-title-sm text-title-sm font-bold text-on-surface">
                    4. Software y configuración ({softwareMarcadoCount} de{' '}
                    {SOFTWARE_CONFIGURACION_DEFECTO.length} marcados)
                  </span>
                </div>
                <span className="material-symbols-outlined text-[20px] text-on-surface-variant">
                  {seccionesAbiertas.software ? 'expand_less' : 'expand_more'}
                </span>
              </button>

              {seccionesAbiertas.software && (
                <div className="p-4 border-t border-surface-container">
                  <p className="mb-3 font-body-sm text-body-sm text-on-surface-variant">
                    Si el detalle es distinto de «Ok» y no está vacío, se
                    imprimirá entre paréntesis junto al nombre del software.
                  </p>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                    {SOFTWARE_CONFIGURACION_DEFECTO.map((sw) => {
                      const estado = datos.software[sw.id];
                      const marcado = Boolean(estado?.marcado);
                      return (
                        <div
                          key={sw.id}
                          className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 ${
                            marcado
                              ? 'border-primary/30 bg-secondary-container/25'
                              : 'border-surface-container bg-surface-container-lowest'
                          }`}
                        >
                          <label className="flex items-center gap-2 cursor-pointer min-w-0 flex-1">
                            <input
                              type="checkbox"
                              checked={marcado}
                              disabled={bloqueada}
                              onChange={() => alternarSoftware(sw.id)}
                              className="h-4 w-4 accent-brand-green-action rounded shrink-0 disabled:opacity-60"
                            />
                            <span className="font-body-sm text-body-sm text-on-surface truncate">
                              {sw.etiqueta}
                            </span>
                          </label>
                          <input
                            type="text"
                            value={estado?.detalle ?? ''}
                            disabled={bloqueada}
                            onChange={(e) =>
                              actualizarDetalleSoftware(sw.id, e.target.value)
                            }
                            placeholder="Detalle"
                            aria-label={`Detalle de ${sw.etiqueta}`}
                            className="h-7 w-28 rounded border border-surface-container-highest bg-surface-container-lowest px-2 font-body-sm text-[12px] text-on-surface focus:border-primary focus:outline-none shrink-0"
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Pie de acciones del diálogo */}
          <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-surface-container bg-surface-container-low px-6 py-3.5 shrink-0">
            <button
              type="button"
              disabled={ocupado || bloqueada}
              onClick={restaurarPorDefecto}
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 font-body-sm text-body-sm font-semibold text-on-surface-variant hover:bg-surface-container disabled:opacity-40"
            >
              <span className="material-symbols-outlined text-[16px]">
                restart_alt
              </span>
              <span>Restaurar valores por defecto</span>
            </button>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                disabled={ocupado}
                onClick={onClose}
                className="h-10 rounded-lg border border-outline-variant/40 bg-surface-container-lowest px-4 font-title-sm text-title-sm text-on-surface hover:bg-surface-container disabled:opacity-40"
              >
                Cancelar
              </button>
              {puedeEnviarActa && (
                <button
                  type="button"
                  disabled={ocupado}
                  onClick={() => void handleEnviarActa()}
                  className="inline-flex h-10 items-center gap-2 rounded-lg border border-brand-green-dark/30 bg-brand-green px-4 font-title-sm text-title-sm font-bold text-brand-black shadow-sm hover:bg-brand-green-dark disabled:opacity-60"
                >
                  <span
                    className={`material-symbols-outlined text-[18px] ${
                      enviando ? 'animate-spin' : ''
                    }`}
                  >
                    {enviando ? 'sync' : 'send'}
                  </span>
                  <span>
                    {enviando
                      ? 'Enviando acta...'
                      : estadoFirma === 'Rechazado'
                        ? 'Reenviar para firma'
                        : 'Enviar para firma'}
                  </span>
                </button>
              )}
              <button
                type="submit"
                disabled={ocupado}
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-brand-green-dark/30 bg-brand-green px-5 font-title-sm text-title-sm font-bold text-brand-black shadow-sm hover:bg-brand-green-dark disabled:opacity-60"
              >
                <span
                  className={`material-symbols-outlined text-[18px] ${
                    generando ? 'animate-spin' : ''
                  }`}
                >
                  {generando ? 'sync' : 'download'}
                </span>
                <span>
                  {generando ? 'Generando PDF...' : 'Descargar acta en PDF'}
                </span>
              </button>
            </div>
          </footer>
        </form>
        )}
      </div>
    </div>,
    document.body
  );
}
