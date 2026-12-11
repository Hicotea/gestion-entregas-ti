import { type ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { registerActiveModal } from './modalManager';
import { useModelosEquipo } from '../data/catalogosFormulario';
import { claveComparacionTexto, normalizarEspacios } from '../data/marcas';

interface SelectorModeloEspecificoProps {
  value: string;
  onChange: (nuevoModelo: string) => void;
  disabled?: boolean;
  etiquetaAdicional?: ReactNode;
  onNotify?: (title: string, message: string, icon: string) => void;
}

export function SelectorModeloEspecifico({
  value,
  onChange,
  disabled = false,
  etiquetaAdicional,
  onNotify,
}: SelectorModeloEspecificoProps) {
  const {
    modelos: modelosOpciones,
    crearModelo,
    eliminarModelo,
    buscarModeloExistente,
  } = useModelosEquipo();

  const [mostrarAgregarModelo, setMostrarAgregarModelo] = useState(false);
  const [nuevoModeloTexto, setNuevoModeloTexto] = useState('');
  const [guardandoModelo, setGuardandoModelo] = useState(false);
  const [errorModelo, setErrorModelo] = useState<string | null>(null);

  const [modalGestionarModelosAbierto, setModalGestionarModelosAbierto] =
    useState(false);
  const [modeloConfirmandoEliminar, setModeloConfirmandoEliminar] = useState<
    string | null
  >(null);
  const [eliminandoModelo, setEliminandoModelo] = useState(false);
  const [busquedaGestionModelos, setBusquedaGestionModelos] = useState('');
  const [modelosEliminados, setModelosEliminados] = useState<string[]>([]);

  const cerrarModalGestion = useCallback(
    (e?: React.SyntheticEvent) => {
      e?.stopPropagation();
      if (
        value &&
        modelosEliminados.includes(claveComparacionTexto(value))
      ) {
        onChange('');
      }
      setModalGestionarModelosAbierto(false);
      setModeloConfirmandoEliminar(null);
      setBusquedaGestionModelos('');
    },
    [value, onChange, modelosEliminados]
  );

  useEffect(() => {
    if (!modalGestionarModelosAbierto) return;
    return registerActiveModal(
      'modal-gestionar-modelos',
      () => {
        if (modeloConfirmandoEliminar) {
          setModeloConfirmandoEliminar(null);
          return;
        }
        cerrarModalGestion();
      },
      60,
      true
    );
  }, [modalGestionarModelosAbierto, modeloConfirmandoEliminar, cerrarModalGestion]);

  const modelosFiltradosGestion = useMemo(() => {
    const q = claveComparacionTexto(busquedaGestionModelos);
    if (!q) return modelosOpciones;
    return modelosOpciones.filter((m) =>
      claveComparacionTexto(m).includes(q)
    );
  }, [modelosOpciones, busquedaGestionModelos]);

  const handleGuardarNuevoModelo = async () => {
    if (guardandoModelo) return;
    const textoNormalizado = normalizarEspacios(nuevoModeloTexto);
    if (!textoNormalizado) {
      setErrorModelo('El nombre del modelo no puede estar vacío.');
      return;
    }
    const existente = buscarModeloExistente(textoNormalizado);
    if (existente) {
      setErrorModelo(`El modelo «${existente}» ya existe en las opciones.`);
      return;
    }

    setGuardandoModelo(true);
    setErrorModelo(null);
    try {
      const res = await crearModelo(textoNormalizado);
      onChange(res.marca);
      setNuevoModeloTexto('');
      setMostrarAgregarModelo(false);
      onNotify?.(
        'Modelo agregado',
        `El modelo «${res.marca}» se agregó a las opciones y quedó seleccionado.`,
        'check_circle'
      );
    } catch (err) {
      setErrorModelo(
        err instanceof Error ? err.message : 'No se pudo agregar el modelo.'
      );
    } finally {
      setGuardandoModelo(false);
    }
  };

  const handleCancelarNuevoModelo = () => {
    setMostrarAgregarModelo(false);
    setNuevoModeloTexto('');
    setErrorModelo(null);
  };

  const handleConfirmarEliminarModelo = async (mod: string) => {
    if (eliminandoModelo) return;
    setEliminandoModelo(true);
    try {
      await eliminarModelo(mod);
      setModelosEliminados((prev) => [...prev, claveComparacionTexto(mod)]);
      if (claveComparacionTexto(value) === claveComparacionTexto(mod)) {
        onChange('');
      }
      setModeloConfirmandoEliminar(null);
      onNotify?.(
        'Modelo eliminado',
        `El modelo «${mod}» se quitó de las opciones disponibles.`,
        'check_circle'
      );
    } catch (err) {
      onNotify?.(
        'Error al eliminar',
        err instanceof Error ? err.message : 'No se pudo eliminar el modelo.',
        'error'
      );
    } finally {
      setEliminandoModelo(false);
    }
  };

  const modalGestion =
    modalGestionarModelosAbierto && typeof document !== 'undefined'
      ? createPortal(
          <div
            className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
            style={{ zIndex: 60 }}
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-gestionar-modelos-titulo"
            onClick={(e) => {
              e.stopPropagation();
              if (e.target === e.currentTarget) {
                cerrarModalGestion(e);
              }
            }}
            onMouseDown={(e) => {
              e.stopPropagation();
            }}
          >
            <div
              className="w-full max-w-md bg-surface-container-lowest rounded-xl border border-surface-container-highest shadow-2xl overflow-hidden flex flex-col max-h-[85vh] relative z-[61]"
              style={{ zIndex: 61 }}
              onClick={(e) => {
                e.stopPropagation();
              }}
              onMouseDown={(e) => {
                e.stopPropagation();
              }}
            >
              {/* Cabecera */}
              <div className="flex items-center justify-between p-4 border-b border-surface-container">
                <div>
                  <h3
                    id="modal-gestionar-modelos-titulo"
                    className="font-title-md text-title-md text-on-surface font-bold"
                  >
                    Gestionar Modelos de Equipo
                  </h3>
                  <p className="font-body-sm text-[12px] text-on-surface-variant mt-0.5">
                    Elimine modelos que ya no se utilizan. No afectará entregas ni artículos registrados.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    cerrarModalGestion(e);
                  }}
                  className="w-8 h-8 rounded-lg text-outline hover:text-on-surface hover:bg-surface-container flex items-center justify-center transition-colors"
                  aria-label="Cerrar modal"
                >
                  <span className="material-symbols-outlined text-[20px]">
                    close
                  </span>
                </button>
              </div>

              {/* Buscador dentro del modal */}
              <div className="p-3 border-b border-surface-container bg-surface-container-low">
                <div className="relative">
                  <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-outline text-[18px]">
                    search
                  </span>
                  <input
                    type="text"
                    value={busquedaGestionModelos}
                    onChange={(e) => setBusquedaGestionModelos(e.target.value)}
                    onClick={(e) => e.stopPropagation()}
                    placeholder="Buscar modelo..."
                    className="w-full h-9 pl-9 pr-3 bg-surface-container-lowest rounded-lg font-body-sm text-body-sm text-on-surface placeholder:text-outline border border-surface-container-highest focus:border-primary focus:outline-none"
                  />
                </div>
              </div>

              {/* Lista de modelos */}
              <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-1.5">
                {modelosFiltradosGestion.length === 0 ? (
                  <div className="py-8 text-center text-outline font-body-sm text-body-sm">
                    No se encontraron modelos.
                  </div>
                ) : (
                  modelosFiltradosGestion.map((mod) => {
                    const estaConfirmando = modeloConfirmandoEliminar === mod;
                    const estaSeleccionado =
                      claveComparacionTexto(value) ===
                      claveComparacionTexto(mod);

                    if (estaConfirmando) {
                      return (
                        <div
                          key={mod}
                          className="p-3 rounded-lg bg-error-container/25 border border-error/30 flex flex-col gap-2"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="flex items-start gap-2">
                            <span className="material-symbols-outlined text-[18px] text-error shrink-0 mt-0.5">
                              warning
                            </span>
                            <div className="flex flex-col text-left min-w-0">
                              <span className="font-body-sm text-body-sm font-semibold text-on-surface">
                                ¿Eliminar el modelo «{mod}»?
                              </span>
                              <span className="font-body-sm text-[11px] text-on-surface-variant leading-tight">
                                Se quitará de las opciones disponibles. NO modifica ni borra registros existentes.
                              </span>
                            </div>
                          </div>
                          <div className="flex items-center justify-end gap-2 mt-1">
                            <button
                              type="button"
                              disabled={eliminandoModelo}
                              onClick={(e) => {
                                e.stopPropagation();
                                setModeloConfirmandoEliminar(null);
                              }}
                              className="px-2.5 py-1 rounded-md font-body-sm text-body-sm font-medium text-on-surface-variant bg-surface-container-lowest hover:bg-surface-container border border-outline-variant transition-colors"
                            >
                              Cancelar
                            </button>
                            <button
                              type="button"
                              disabled={eliminandoModelo}
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleConfirmarEliminarModelo(mod);
                              }}
                              className="px-2.5 py-1 rounded-md font-body-sm text-body-sm font-semibold text-white bg-error hover:bg-error/90 transition-colors flex items-center gap-1 shadow-sm disabled:opacity-60"
                            >
                              {eliminandoModelo ? (
                                <>
                                  <span className="material-symbols-outlined text-[14px] animate-spin">
                                    progress_activity
                                  </span>
                                  <span>Eliminando…</span>
                                </>
                              ) : (
                                <>
                                  <span className="material-symbols-outlined text-[14px]">
                                    delete
                                  </span>
                                  <span>Eliminar</span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={mod}
                        className="flex items-center justify-between p-2.5 rounded-lg bg-surface-container-lowest border border-surface-container hover:border-outline-variant/60 transition-colors"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="material-symbols-outlined text-[18px] text-outline shrink-0">
                            laptop_windows
                          </span>
                          <span className="font-body-base text-body-base text-on-surface truncate font-medium">
                            {mod}
                          </span>
                          {estaSeleccionado && (
                            <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-primary-container text-on-primary shrink-0">
                              Seleccionado
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setModeloConfirmandoEliminar(mod);
                          }}
                          title={`Eliminar modelo ${mod}`}
                          aria-label={`Eliminar modelo ${mod}`}
                          className="w-8 h-8 rounded-md text-outline hover:text-error hover:bg-error-container/30 flex items-center justify-center transition-colors shrink-0"
                        >
                          <span className="material-symbols-outlined text-[18px]">
                            delete
                          </span>
                        </button>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Pie del modal */}
              <div className="p-3 border-t border-surface-container bg-surface-container-low flex justify-end">
                <button
                  type="button"
                  onClick={(e) => {
                    cerrarModalGestion(e);
                  }}
                  className="px-4 py-2 rounded-lg bg-surface-container text-on-surface-variant hover:bg-surface-container-high font-body-sm text-body-sm font-semibold transition-colors"
                >
                  Cerrar
                </button>
              </div>
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2 min-w-0">
        <label className="font-label-caps text-label-caps text-on-surface-variant uppercase font-semibold whitespace-nowrap shrink-0">
          Modelo Específico <span className="text-error">*</span>{' '}
          {etiquetaAdicional}
        </label>
        <div className="flex items-center gap-2 shrink-0">
          {!mostrarAgregarModelo && (
            <button
              type="button"
              disabled={disabled}
              onClick={() => {
                setMostrarAgregarModelo(true);
                setErrorModelo(null);
              }}
              className="text-label-caps font-semibold text-primary hover:text-primary/80 transition-colors whitespace-nowrap disabled:opacity-50"
            >
              + Agregar modelo
            </button>
          )}
          <button
            type="button"
            disabled={disabled}
            onClick={(e) => {
              e.stopPropagation();
              setModalGestionarModelosAbierto(true);
              setBusquedaGestionModelos('');
              setModeloConfirmandoEliminar(null);
            }}
            className="text-label-caps font-medium text-outline hover:text-on-surface transition-colors whitespace-nowrap disabled:opacity-50"
            title="Gestionar y borrar modelos"
          >
            Gestionar modelos
          </button>
        </div>
      </div>

      {/* Formulario inline para agregar nuevo modelo */}
      {mostrarAgregarModelo && (
        <div className="p-2.5 rounded-lg bg-surface-container-low border border-surface-container flex flex-col gap-2 shadow-sm">
          <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
            <input
              type="text"
              value={nuevoModeloTexto}
              onChange={(e) => {
                setNuevoModeloTexto(e.target.value);
                setErrorModelo(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleGuardarNuevoModelo();
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  handleCancelarNuevoModelo();
                }
              }}
              placeholder="Escriba el nombre del nuevo modelo..."
              disabled={guardandoModelo}
              autoFocus
              className="flex-1 min-w-0 h-9 px-3 bg-surface-container-lowest rounded-lg font-body-base text-body-base text-on-surface placeholder:text-outline border border-surface-container-highest focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none transition-all shadow-sm"
            />
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                disabled={guardandoModelo}
                onClick={() => void handleGuardarNuevoModelo()}
                className="h-9 px-3 rounded-lg bg-primary text-on-primary font-body-sm text-body-sm font-semibold hover:bg-primary/90 transition-colors flex items-center gap-1 shadow-sm disabled:opacity-60"
              >
                {guardandoModelo ? (
                  <>
                    <span className="material-symbols-outlined text-[16px] animate-spin">
                      progress_activity
                    </span>
                    <span>Guardando…</span>
                  </>
                ) : (
                  <span>Guardar</span>
                )}
              </button>
              <button
                type="button"
                disabled={guardandoModelo}
                onClick={handleCancelarNuevoModelo}
                className="h-9 px-3 rounded-lg bg-surface-container text-on-surface-variant font-body-sm text-body-sm font-medium hover:bg-surface-container-high transition-colors"
              >
                Cancelar
              </button>
            </div>
          </div>
          {errorModelo && (
            <span className="font-body-sm text-[12px] text-error flex items-center gap-1">
              <span className="material-symbols-outlined text-[14px]">
                error
              </span>
              <span>{errorModelo}</span>
            </span>
          )}
        </div>
      )}

      <div className="relative">
        <select
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          className="w-full h-10 pl-3.5 pr-8 bg-surface-container-lowest rounded-lg font-body-base text-body-base text-on-surface border border-surface-container-highest focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none appearance-none transition-all shadow-sm disabled:opacity-60"
        >
          <option value="">Seleccione un modelo...</option>
          {value &&
            !modelosEliminados.includes(claveComparacionTexto(value)) &&
            !modelosOpciones.some(
              (mod) =>
                claveComparacionTexto(mod) === claveComparacionTexto(value)
            ) && <option value={value}>{value}</option>}
          {modelosOpciones.map((mod) => (
            <option key={mod} value={mod}>
              {mod}
            </option>
          ))}
        </select>
        <span className="material-symbols-outlined absolute right-3 top-1/2 -translate-y-1/2 text-outline pointer-events-none text-[18px]">
          expand_more
        </span>
      </div>

      {modalGestion}
    </div>
  );
}
