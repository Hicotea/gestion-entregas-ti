import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { usePermisos } from '../auth/usePermisos';
import { EstadoFirmaBadge } from './EstadoFirmaBadge';
import { PanelActaDevolucion } from './PanelActaDevolucion';
import {
  datosEntregaBloqueados,
  formatearFechaFirma,
  normalizarEstadoFirma,
  operacionDevolucionPermitida,
} from '../data/firma';
import { esSinSerie } from '../data/stock';
import type {
  CategoriaPeriferico,
  EntregaEquipo,
  FichaTecnicaTarget,
} from '../data/types';
import type { RegistroActaFirmada } from '../data/actasFirmadasTypes';
import {
  obtenerUltimaActaFirmada,
  suscribirCambiosActas,
} from '../services/actasFirmadasService';

const FILAS_PERIFERICOS: {
  categoria: CategoriaPeriferico;
  etiqueta: string;
  etiquetaSerie: string;
  icono: string;
}[] = [
  { categoria: 'diadema', etiqueta: 'Diadema', etiquetaSerie: 'Serie de la diadema', icono: 'headset_mic' },
  { categoria: 'mouse', etiqueta: 'Mouse', etiquetaSerie: 'Serie del mouse', icono: 'mouse' },
  { categoria: 'teclado', etiqueta: 'Teclado', etiquetaSerie: 'Serie del teclado', icono: 'keyboard' },
  { categoria: 'dock', etiqueta: 'Base', etiquetaSerie: '', icono: 'hub' },
];

interface EntregaDetailModalProps {
  entrega: EntregaEquipo | null;
  onClose: () => void;
  onDescargarActa?: (
    entrega: EntregaEquipo,
    pestana?: 'generar' | 'firmada'
  ) => void;
  onAbrirFichaTecnica?: (target: FichaTecnicaTarget) => void;
  onRegistrarDevolucion?: (entrega: EntregaEquipo) => void;
  onAnularEntrega?: (entrega: EntregaEquipo) => void;
}

export function EntregaDetailModal({
  entrega,
  onClose,
  onDescargarActa,
  onAbrirFichaTecnica,
  onRegistrarDevolucion,
  onAnularEntrega,
}: EntregaDetailModalProps) {
  const permisos = usePermisos();
  const [visiblePasswordId, setVisiblePasswordId] = useState<string | null>(
    null
  );
  const [serieCopiada, setSerieCopiada] = useState<string | null>(null);
  const [abriendoDevolucionId, setAbriendoDevolucionId] = useState<
    string | null
  >(null);
  const entregaId = entrega?.id ?? '';
  const [actaFirmadaEstado, setActaFirmadaEstado] = useState<{
    entregaId: string;
    acta: RegistroActaFirmada | null;
  } | null>(null);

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

  const copiarSerie = (clave: string, serie: string) => {
    void navigator.clipboard?.writeText(serie).then(() => {
      setSerieCopiada(clave);
      window.setTimeout(() => setSerieCopiada(null), 1800);
    });
  };

  if (!entrega) return null;

  const abriendoDevolucion = abriendoDevolucionId === entrega.id;

  const actaFirmada =
    actaFirmadaEstado?.entregaId === entrega.id
      ? actaFirmadaEstado.acta
      : null;
  const showPassword = visiblePasswordId === entrega.id;
  const estadoFirma = normalizarEstadoFirma(entrega.estadoFirma);
  const colorEstadoFirma =
    estadoFirma === 'Firmado'
      ? 'text-emerald-700'
      : estadoFirma === 'Rechazado'
        ? 'text-error'
        : estadoFirma === 'Borrador'
          ? 'text-on-surface-variant'
          : 'text-amber-700';
  const iconoEstadoFirma =
    estadoFirma === 'Firmado'
      ? 'verified'
      : estadoFirma === 'Rechazado'
        ? 'cancel'
        : estadoFirma === 'Borrador'
          ? 'edit_note'
          : 'pending_actions';

  const fields = [
    ['Responsable', entrega.responsable],
    ['Correo', entrega.correo],
    ['Cargo', entrega.cargo],
    ['CC', entrega.cedula],
    ...(entrega.departamento ? [['Departamento', entrega.departamento]] : []),
    ...(entrega.sede ? [['Sede', entrega.sede]] : []),
    ...(entrega.jefeNombre ? [['Jefe directo', entrega.jefeNombre]] : []),
    ...(entrega.correoJefe ? [['Correo del jefe', entrega.correoJefe]] : []),
    ['Centro operativo', entrega.centroOperativo],
    ['Ubicación', entrega.ubicacion],
    ['Contacto', entrega.celular],
    ['Nombre del equipo', entrega.equipoNombre],
    ['Marca', entrega.marca],
    ['Modelo', entrega.modelo],
    ['Placa', entrega.placaActivo],
    ['Serie del equipo', entrega.serialEquipo],
    ['Procesador', entrega.procesador],
    ['Almacenamiento', entrega.almacenamiento],
    ['RAM', entrega.memoriaRam],
    ['Fecha de entrega', entrega.fechaEntrega],
    ['Propietario', entrega.propietario],
  ];

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 flex justify-end"
      style={{ zIndex: 'var(--z-modal)' }}
    >
      <button
        type="button"
        className="fixed inset-0 bg-inverse-surface/35 backdrop-blur-[2px]"
        style={{ zIndex: -1 }}
        onClick={onClose}
        aria-label="Cerrar detalle"
      />
      <aside
        aria-label="Detalle de entrega"
        className="relative flex h-full w-full max-w-full sm:max-w-[560px] flex-col overflow-hidden border-l border-outline-variant bg-surface-container-lowest shadow-xl"
        style={{ maxHeight: '100dvh' }}
      >
        <header className="flex items-start justify-between gap-4 border-b border-surface-container bg-surface-container-low/50 p-4 sm:p-6 shrink-0">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-code-mono text-code-mono text-primary">
                {entrega.id}
              </span>
              <EstadoFirmaBadge estado={estadoFirma} />
              <span
                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                  (entrega.estadoEntrega || 'Activa') === 'Activa'
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : entrega.estadoEntrega === 'Devuelta parcial'
                      ? 'bg-amber-50 text-amber-800 border border-amber-200'
                      : entrega.estadoEntrega === 'Devuelta'
                        ? 'bg-sky-50 text-sky-700 border border-sky-200'
                        : 'bg-rose-50 text-rose-700 border border-rose-200'
                }`}
              >
                {entrega.estadoEntrega || 'Activa'}
              </span>
            </div>
            <h2 className="mt-1 font-headline-sm text-headline-sm text-on-surface">
              Detalle de entrega
            </h2>
            <p className="font-body-sm text-body-sm text-on-surface-variant">
              {entrega.responsable} · {entrega.placaActivo}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {permisos.generarActa && onDescargarActa && (
              <button
                type="button"
                onClick={() => onDescargarActa(entrega)}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-brand-green-dark/30 bg-brand-green px-3.5 font-title-sm text-title-sm font-bold text-brand-black shadow-xs hover:bg-brand-green-dark transition-colors"
                aria-label={`Descargar acta de ${entrega.responsable}`}
              >
                <span className="material-symbols-outlined text-[18px]">
                  picture_as_pdf
                </span>
                <span>Descargar acta</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-on-surface-variant hover:bg-surface-container"
              aria-label="Cerrar detalle"
            >
              <span className="material-symbols-outlined text-[20px]">
                close
              </span>
            </button>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {onAbrirFichaTecnica && (
            <div className="flex flex-wrap items-center gap-2">
              {(entrega.placaActivo || entrega.serialEquipo) && (
                <button
                  type="button"
                  onClick={() =>
                    onAbrirFichaTecnica({
                      modo: 'equipo',
                      consulta: entrega.placaActivo || entrega.serialEquipo,
                    })
                  }
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-brand-green-dark/25 bg-brand-green-50 px-3 text-xs font-semibold text-brand-green-action hover:bg-brand-green/20 transition-colors cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[15px]">
                    description
                  </span>
                  <span>Ficha técnica del equipo</span>
                </button>
              )}
              {(entrega.correo || entrega.responsable) && (
                <button
                  type="button"
                  onClick={() =>
                    onAbrirFichaTecnica({
                      modo: 'persona',
                      consulta: entrega.correo || entrega.responsable,
                    })
                  }
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-outline-variant/50 bg-surface-container-low px-3 text-xs font-semibold text-on-surface hover:bg-surface-container transition-colors cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[15px]">
                    person_search
                  </span>
                  <span>Equipos de esta persona</span>
                </button>
              )}
            </div>
          )}

          {/* PASO 5.1: Estado de la entrega y acciones de devolución / anulación */}
          <div className="rounded-xl border border-surface-container bg-surface-container-low/70 p-3.5 shadow-2xs flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="block font-label-caps text-label-caps uppercase text-outline">
                  Estado de entrega e inventario
                </span>
                <span className="mt-0.5 inline-block font-title-sm text-body-sm font-bold text-on-surface">
                  {entrega.estadoEntrega || 'Activa'}
                </span>
                {(datosEntregaBloqueados(entrega) || Boolean(actaFirmada)) && (
                  <span className="mt-0.5 block text-[11px] text-emerald-800">
                    Datos de entrega bloqueados por acta firmada · Devolución permitida
                  </span>
                )}
              </div>

              {(onRegistrarDevolucion || onAnularEntrega) && (
                <div className="flex flex-wrap items-center gap-2">
                  {onRegistrarDevolucion && (
                    <button
                      type="button"
                      disabled={
                        !operacionDevolucionPermitida(entrega) ||
                        abriendoDevolucion
                      }
                      title={
                        !operacionDevolucionPermitida(entrega)
                          ? `La entrega ya se encuentra en estado "${entrega.estadoEntrega}".`
                          : 'Registrar devolución total o parcial'
                      }
                      onClick={() => {
                        if (
                          !operacionDevolucionPermitida(entrega) ||
                          abriendoDevolucion
                        ) {
                          return;
                        }
                        setAbriendoDevolucionId(entrega.id);
                        onRegistrarDevolucion(entrega);
                      }}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-brand-green px-3 text-xs font-bold text-brand-black border border-brand-green-dark/30 hover:bg-brand-green-dark transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      <span className="material-symbols-outlined text-[16px]">
                        assignment_return
                      </span>
                      <span>Registrar devolución</span>
                    </button>
                  )}
                  {onAnularEntrega && (
                    <button
                      type="button"
                      disabled={
                        !operacionDevolucionPermitida(entrega) ||
                        abriendoDevolucion
                      }
                      title={
                        !operacionDevolucionPermitida(entrega)
                          ? `La entrega ya se encuentra en estado "${entrega.estadoEntrega}".`
                          : 'Anular entrega'
                      }
                      onClick={() => {
                        if (
                          !operacionDevolucionPermitida(entrega) ||
                          abriendoDevolucion
                        ) {
                          return;
                        }
                        setAbriendoDevolucionId(entrega.id);
                        onAnularEntrega(entrega);
                      }}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-error-container px-3 text-xs font-bold text-on-error-container hover:opacity-90 transition-opacity disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      <span className="material-symbols-outlined text-[16px]">
                        cancel
                      </span>
                      <span>Anular entrega</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {(entrega.fechaDevolucion ||
              entrega.devueltoPor ||
              entrega.observacionesDevolucion) && (
              <div className="border-t border-surface-container pt-2 text-xs text-on-surface-variant flex flex-col gap-1">
                {(entrega.fechaDevolucion || entrega.devueltoPor) && (
                  <div>
                    <strong className="text-on-surface">Última devolución:</strong>{' '}
                    {entrega.fechaDevolucion
                      ? formatearFechaFirma(entrega.fechaDevolucion)
                      : '—'}
                    {entrega.devueltoPor
                      ? ` · Registrado por: ${entrega.devueltoPor}`
                      : ''}
                  </div>
                )}
                {entrega.observacionesDevolucion && (
                  <div className="whitespace-pre-wrap break-words bg-surface-container-lowest rounded p-2 border border-surface-container text-on-surface">
                    {entrega.observacionesDevolucion}
                  </div>
                )}
              </div>
            )}
          </div>

          {(entrega.estadoEntrega === 'Devuelta' ||
            entrega.estadoEntrega === 'Devuelta parcial') && (
            <PanelActaDevolucion
              entrega={entrega}
              puedeSubir={permisos.editarEntrega && !permisos.soloLectura}
            />
          )}

          {/* Estado del flujo de firma */}
          <div className="rounded-xl border border-surface-container bg-surface-container-low/70 p-3.5 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  className={`material-symbols-outlined shrink-0 text-[26px] ${colorEstadoFirma}`}
                >
                  {iconoEstadoFirma}
                </span>
                <div>
                  <span className="block font-label-caps text-label-caps uppercase text-outline">
                    Estado del flujo de firma
                  </span>
                  <EstadoFirmaBadge
                    estado={estadoFirma}
                    className="mt-1"
                  />
                </div>
              </div>
              {(estadoFirma === 'Pendiente' ||
                estadoFirma === 'Enviado') && (
                <span className="text-[12px] text-on-surface-variant">
                  {entrega.fechaEnvioFirma
                    ? `Enviada el ${formatearFechaFirma(entrega.fechaEnvioFirma)}`
                    : 'Enviada para firma'}
                </span>
              )}
            </div>

            {estadoFirma === 'Firmado' && (
              <p className="mt-2 border-t border-surface-container pt-2 text-body-sm text-emerald-800">
                Firmado por{' '}
                <strong>{entrega.firmadoPor || '—'}</strong>
                {entrega.fechaFirma
                  ? ` · ${formatearFechaFirma(entrega.fechaFirma)}`
                  : ''}
              </p>
            )}

            {estadoFirma === 'Rechazado' && (
              <p className="mt-2 border-t border-surface-container pt-2 text-body-sm text-on-error-container">
                <strong>Comentario de rechazo: </strong>
                {entrega.comentarioFirma?.trim() ||
                  'Sin comentario registrado.'}
              </p>
            )}

            {(estadoFirma === 'Pendiente' ||
              estadoFirma === 'Enviado') &&
              entrega.correoColaborador && (
                <p className="mt-2 border-t border-surface-container pt-2 text-body-sm text-on-surface-variant">
                  Correo del colaborador:{' '}
                  <strong className="text-on-surface">
                    {entrega.correoColaborador}
                  </strong>
                </p>
              )}
          </div>

          {/* Tarjeta de estado y gestión de Acta Firmada */}
          <div className="rounded-xl border border-surface-container bg-surface-container-low/70 p-3.5 flex items-center justify-between gap-3 shadow-2xs">
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className={`material-symbols-outlined text-[26px] shrink-0 ${
                  actaFirmada ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {actaFirmada ? 'verified' : 'pending_actions'}
              </span>
              <div className="min-w-0">
                <span className="block font-title-sm text-body-sm font-bold text-on-surface">
                  {actaFirmada
                    ? 'Acta de Entrega Firmada (Cargada)'
                    : 'Acta de Entrega: Pendiente de Firma'}
                </span>
                <span className="block text-[12px] text-on-surface-variant truncate">
                  {actaFirmada
                    ? `${actaFirmada.nombreArchivo} (${actaFirmada.tamanoLegible}) · V${actaFirmada.version}`
                    : 'Aún no se ha cargado el documento firmado en el sistema'}
                </span>
              </div>
            </div>

            {permisos.generarActa && onDescargarActa && (
              <button
                type="button"
                onClick={() => onDescargarActa(entrega, 'firmada')}
                className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-body-sm font-bold transition-colors shrink-0 shadow-xs ${
                  actaFirmada
                    ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                    : 'bg-brand-green text-brand-black hover:bg-brand-green-dark border border-brand-green-dark/30'
                }`}
              >
                <span className="material-symbols-outlined text-[16px]">
                  {actaFirmada ? 'visibility' : 'upload_file'}
                </span>
                <span>{actaFirmada ? 'Ver Acta' : 'Subir Acta'}</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {fields.map(([label, value]) => (
              <div
                key={label}
                className="rounded-lg bg-surface-container-low p-3"
              >
                <div className="font-label-caps text-label-caps uppercase text-outline">
                  {label}
                </div>
                <div className="mt-1 break-words font-body-sm text-body-sm text-on-surface">
                  {value || '—'}
                </div>
              </div>
            ))}

            {Boolean(entrega.comboEntregado?.trim()) && (
              <div className="rounded-lg bg-surface-container-low p-3 sm:col-span-2">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-surface-container pb-2">
                  <div className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-[18px] text-primary">
                      inventory_2
                    </span>
                    <span className="font-label-caps text-label-caps uppercase text-outline font-semibold">
                      Combo teclado + mouse
                    </span>
                  </div>
                  <span className="font-body-sm font-semibold text-on-surface">
                    {entrega.comboEntregado}
                  </span>
                </div>
                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {[
                    {
                      clave: `${entrega.id}-combo-caja`,
                      etiqueta: 'Caja',
                      serie: entrega.serieCaja,
                    },
                    {
                      clave: `${entrega.id}-combo-teclado`,
                      etiqueta: 'Teclado',
                      serie: entrega.serieTeclado,
                    },
                    {
                      clave: `${entrega.id}-combo-mouse`,
                      etiqueta: 'Mouse',
                      serie: entrega.serieMouse,
                    },
                  ].map((item) => {
                    const valorSerie = item.serie?.trim() || '—';
                    return (
                      <div
                        key={item.etiqueta}
                        className="flex flex-col justify-between gap-2 rounded-lg bg-surface-container-lowest p-2.5 border border-surface-container"
                      >
                        <span className="font-label-caps text-label-caps uppercase text-outline">
                          {item.etiqueta}
                        </span>
                        <div className="flex items-center justify-between gap-1.5">
                          <span
                            title={`Serie ${item.etiqueta}: ${valorSerie}`}
                            className="rounded bg-secondary-container px-2 py-0.5 font-code-mono text-code-mono font-bold text-on-secondary-fixed break-all"
                          >
                            {valorSerie}
                          </span>
                          <button
                            type="button"
                            disabled={valorSerie === '—'}
                            onClick={() => copiarSerie(item.clave, valorSerie)}
                            className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-body-sm font-semibold text-primary hover:bg-surface-container shrink-0 disabled:opacity-40 disabled:cursor-not-allowed"
                            aria-label={`Copiar serie de ${item.etiqueta.toLowerCase()}`}
                          >
                            <span className="material-symbols-outlined text-[14px]">
                              {serieCopiada === item.clave ? 'check' : 'content_copy'}
                            </span>
                            {serieCopiada === item.clave ? 'Copiado' : 'Copiar'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {(!entrega.comboEntregado?.trim() ||
              entrega.perifericos.some(
                (p) => p.categoria !== 'teclado' && p.categoria !== 'mouse'
              )) && (
              <div className="rounded-lg bg-surface-container-low p-3 sm:col-span-2">
                <div className="font-label-caps text-label-caps uppercase text-outline">
                  {entrega.comboEntregado?.trim()
                    ? 'Otros periféricos'
                    : 'Periféricos'}
                </div>
                <ul className="mt-2 flex flex-col gap-2">
                  {(entrega.comboEntregado?.trim()
                    ? FILAS_PERIFERICOS.filter(
                        (f) =>
                          f.categoria !== 'teclado' && f.categoria !== 'mouse'
                      )
                    : FILAS_PERIFERICOS
                  ).map((fila) => {
                    const item = entrega.perifericos.find(
                      (p) => p.categoria === fila.categoria
                    );
                    const clave = `${entrega.id}-${fila.categoria}`;
                    const tieneSerie =
                      Boolean(item?.serial) && fila.categoria !== 'dock';
                    return (
                      <li
                        key={fila.categoria}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface-container-lowest px-3 py-2 border border-surface-container"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="material-symbols-outlined text-[18px] text-primary">
                            {fila.icono}
                          </span>
                          <div className="flex min-w-0 flex-col">
                            <span className="font-label-caps text-label-caps uppercase text-outline">
                              {fila.etiqueta}
                            </span>
                            <span className="break-words font-body-sm text-body-sm text-on-surface">
                              {item ? item.nombre : 'No incluye'}
                            </span>
                          </div>
                        </div>
                        {item && tieneSerie && (
                          <div
                            className="flex items-center gap-1.5"
                            title={fila.etiquetaSerie}
                          >
                            <span
                              aria-label={fila.etiquetaSerie}
                              className="rounded bg-secondary-container px-2 py-0.5 font-code-mono text-code-mono font-bold text-on-secondary-fixed"
                            >
                              {item.serial}
                            </span>
                            {!esSinSerie(item.serial) && (
                              <button
                                type="button"
                                onClick={() => copiarSerie(clave, item.serial)}
                                className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-body-sm font-semibold text-primary hover:bg-surface-container"
                                aria-label={`Copiar ${fila.etiquetaSerie.toLowerCase()}`}
                              >
                                <span className="material-symbols-outlined text-[14px]">
                                  {serieCopiada === clave
                                    ? 'check'
                                    : 'content_copy'}
                                </span>
                                {serieCopiada === clave ? 'Copiado' : 'Copiar'}
                              </button>
                            )}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}            <div className="rounded-lg bg-surface-container-low p-3">
              <div className="font-label-caps text-label-caps uppercase text-outline">
                Contraseña
              </div>
              <div className="mt-1 flex items-center justify-between gap-2">
                <span className="break-all font-code-mono text-code-mono text-on-surface">
                  {entrega.contrasena
                    ? showPassword
                      ? entrega.contrasena
                      : '••••••••'
                    : '—'}
                </span>
                {entrega.contrasena && (
                  <button
                    type="button"
                    onClick={() =>
                      setVisiblePasswordId((currentId) =>
                        currentId === entrega.id ? null : entrega.id
                      )
                    }
                    className="text-body-sm font-semibold text-primary"
                  >
                    {showPassword ? 'Ocultar' : 'Mostrar'}
                  </button>
                )}
              </div>
            </div>
            <div className="rounded-lg bg-surface-container-low p-3 sm:col-span-2">
              <div className="font-label-caps text-label-caps uppercase text-outline">
                Observaciones
              </div>
              <div className="mt-1 whitespace-pre-wrap break-words font-body-sm text-body-sm text-on-surface">
                {entrega.observaciones || '—'}
              </div>
            </div>

            {entrega.itemsInventario && entrega.itemsInventario.length > 0 && (
              <div className="rounded-lg bg-surface-container-low p-3 sm:col-span-2">
                <div className="font-label-caps text-label-caps uppercase text-outline">
                  Artículos trazables de inventario ({entrega.itemsInventario.length})
                </div>
                <ul className="mt-2 flex flex-col gap-1.5">
                  {entrega.itemsInventario.map((it, idx) => (
                    <li
                      key={`${it.idInventario}-${idx}`}
                      className="flex flex-wrap items-center justify-between gap-2 rounded bg-surface-container-lowest px-2.5 py-1.5 border border-surface-container text-xs"
                    >
                      <div>
                        <strong className="text-on-surface">{it.nombre}</strong>{' '}
                        <span className="text-on-surface-variant">
                          ({it.categoria} · x{it.cantidad})
                        </span>
                        {it.serial && (
                          <span className="ml-1.5 font-code-mono font-bold text-primary">
                            S/N: {it.serial}
                          </span>
                        )}
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full font-semibold ${
                          it.devuelto
                            ? 'bg-emerald-100 text-emerald-800'
                            : (it.cantidadDevuelta ?? 0) > 0
                              ? 'bg-amber-100 text-amber-900'
                              : 'bg-surface-container text-on-surface-variant'
                        }`}
                      >
                        {it.devuelto
                          ? `Devuelto (${it.condicion || 'OK'})`
                          : (it.cantidadDevuelta ?? 0) > 0
                            ? `Devuelto ${it.cantidadDevuelta}/${it.cantidad}`
                            : 'En entrega'}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      </aside>
    </div>,
    document.body
  );
}
