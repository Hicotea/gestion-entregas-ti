import { type ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { ComboboxCreatable } from './ComboboxCreatable';
import { registerActiveModal } from './modalManager';
import {
  coincideBusquedaProcesador,
  useProcesadoresEquipo,
} from '../data/catalogosFormulario';
import { claveComparacionTexto } from '../data/marcas';

interface SelectorProcesadorProps {
  id?: string;
  value: string;
  onChange: (nuevoProcesador: string) => void;
  disabled?: boolean;
  etiquetaAdicional?: ReactNode;
  onNotify?: (title: string, message: string, icon: string) => void;
}

export function SelectorProcesador({
  id = 'campo-procesador-equipo',
  value,
  onChange,
  disabled = false,
  etiquetaAdicional,
  onNotify,
}: SelectorProcesadorProps) {
  const {
    procesadores: procesadoresCatalogo,
    crearProcesador,
    eliminarProcesador,
    buscarProcesadorExistente,
  } = useProcesadoresEquipo();

  const [modalGestionAbierto, setModalGestionAbierto] = useState(false);
  const [procesadorConfirmandoEliminar, setProcesadorConfirmandoEliminar] =
    useState<string | null>(null);
  const [eliminandoProcesador, setEliminandoProcesador] = useState(false);
  const [busquedaGestion, setBusquedaGestion] = useState('');
  const [procesadoresEliminados, setProcesadoresEliminados] = useState<
    string[]
  >([]);

  const cerrarModalGestion = useCallback(
    (e?: React.SyntheticEvent) => {
      e?.stopPropagation();
      if (
        value &&
        procesadoresEliminados.includes(claveComparacionTexto(value))
      ) {
        onChange('');
      }
      setModalGestionAbierto(false);
      setProcesadorConfirmandoEliminar(null);
      setBusquedaGestion('');
    },
    [value, onChange, procesadoresEliminados]
  );

  useEffect(() => {
    if (!modalGestionAbierto) return;
    return registerActiveModal(
      'modal-gestionar-procesadores',
      () => {
        if (procesadorConfirmandoEliminar) {
          setProcesadorConfirmandoEliminar(null);
          return;
        }
        cerrarModalGestion();
      },
      60,
      true
    );
  }, [modalGestionAbierto, procesadorConfirmandoEliminar, cerrarModalGestion]);

  const procesadorOpciones = useMemo(() => {
    if (
      value &&
      !procesadoresEliminados.includes(claveComparacionTexto(value)) &&
      !procesadoresCatalogo.some(
        (proc) => claveComparacionTexto(proc) === claveComparacionTexto(value)
      )
    ) {
      return [value, ...procesadoresCatalogo];
    }
    return procesadoresCatalogo;
  }, [value, procesadoresCatalogo, procesadoresEliminados]);

  const procesadoresFiltradosGestion = useMemo(() => {
    if (!busquedaGestion.trim()) return procesadoresCatalogo;
    return procesadoresCatalogo.filter((proc) =>
      coincideBusquedaProcesador(proc, busquedaGestion)
    );
  }, [procesadoresCatalogo, busquedaGestion]);

  const handleCrearProcesador = useCallback(
    async (texto: string) => {
      const res = await crearProcesador(texto);
      const claveCreada = claveComparacionTexto(res.marca);
      setProcesadoresEliminados((prev) =>
        prev.filter((clave) => clave !== claveCreada)
      );
      if (!res.yaExistia) {
        onNotify?.(
          'Procesador agregado',
          `El procesador «${res.marca}» se agregó a las opciones y quedó seleccionado.`,
          'check_circle'
        );
      }
      return res;
    },
    [crearProcesador, onNotify]
  );

  const handleConfirmarEliminarProcesador = async (proc: string) => {
    if (eliminandoProcesador) return;
    setEliminandoProcesador(true);
    try {
      await eliminarProcesador(proc);
      const claveEliminada = claveComparacionTexto(proc);
      setProcesadoresEliminados((prev) =>
        prev.includes(claveEliminada) ? prev : [...prev, claveEliminada]
      );
      if (claveComparacionTexto(value) === claveEliminada) {
        onChange('');
      }
      setProcesadorConfirmandoEliminar(null);
      onNotify?.(
        'Procesador eliminado',
        `El procesador «${proc}» se quitó de las opciones disponibles.`,
        'check_circle'
      );
    } catch (err) {
      onNotify?.(
        'Error al eliminar',
        err instanceof Error
          ? err.message
          : 'No se pudo eliminar el procesador.',
        'error'
      );
    } finally {
      setEliminandoProcesador(false);
    }
  };

  const modalGestion =
    modalGestionAbierto && typeof document !== 'undefined'
      ? createPortal(
          <div
            className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
            style={{ zIndex: 60 }}
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-gestionar-procesadores-titulo"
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
                    id="modal-gestionar-procesadores-titulo"
                    className="font-title-md text-title-md text-on-surface font-bold"
                  >
                    Gestionar Procesadores
                  </h3>
                  <p className="font-body-sm text-[12px] text-on-surface-variant mt-0.5">
                    Elimine procesadores que ya no se utilizan. No afectará entregas registradas.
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
                    value={busquedaGestion}
                    onChange={(e) => setBusquedaGestion(e.target.value)}
                    onClick={(e) => e.stopPropagation()}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        e.stopPropagation();
                      }
                    }}
                    placeholder="Buscar procesador..."
                    className="w-full h-9 pl-9 pr-3 bg-surface-container-lowest rounded-lg font-body-sm text-body-sm text-on-surface placeholder:text-outline border border-surface-container-highest focus:border-primary focus:outline-none"
                  />
                </div>
              </div>

              {/* Lista de procesadores */}
              <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-1.5">
                {procesadoresFiltradosGestion.length === 0 ? (
                  <div className="py-8 text-center text-outline font-body-sm text-body-sm">
                    No se encontraron procesadores.
                  </div>
                ) : (
                  procesadoresFiltradosGestion.map((proc) => {
                    const estaConfirmando =
                      procesadorConfirmandoEliminar === proc;
                    const estaSeleccionado =
                      claveComparacionTexto(value) ===
                      claveComparacionTexto(proc);

                    if (estaConfirmando) {
                      return (
                        <div
                          key={proc}
                          className="p-3 rounded-lg bg-error-container/25 border border-error/30 flex flex-col gap-2"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="flex items-start gap-2">
                            <span className="material-symbols-outlined text-[18px] text-error shrink-0 mt-0.5">
                              warning
                            </span>
                            <div className="flex flex-col text-left min-w-0">
                              <span className="font-body-sm text-body-sm font-semibold text-on-surface">
                                ¿Eliminar el procesador «{proc}»?
                              </span>
                              <span className="font-body-sm text-[11px] text-on-surface-variant leading-tight">
                                Se quitará de las opciones disponibles. NO modifica ni borra entregas ya registradas.
                              </span>
                            </div>
                          </div>
                          <div className="flex items-center justify-end gap-2 mt-1">
                            <button
                              type="button"
                              disabled={eliminandoProcesador}
                              onClick={(e) => {
                                e.stopPropagation();
                                setProcesadorConfirmandoEliminar(null);
                              }}
                              className="px-2.5 py-1 rounded-md font-body-sm text-body-sm font-medium text-on-surface-variant bg-surface-container-lowest hover:bg-surface-container border border-outline-variant transition-colors"
                            >
                              Cancelar
                            </button>
                            <button
                              type="button"
                              disabled={eliminandoProcesador}
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleConfirmarEliminarProcesador(proc);
                              }}
                              className="px-2.5 py-1 rounded-md font-body-sm text-body-sm font-semibold text-white bg-error hover:bg-error/90 transition-colors flex items-center gap-1 shadow-sm disabled:opacity-60"
                            >
                              {eliminandoProcesador ? (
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
                        key={proc}
                        className="flex items-center justify-between p-2.5 rounded-lg bg-surface-container-lowest border border-surface-container hover:border-outline-variant/60 transition-colors"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="material-symbols-outlined text-[18px] text-outline shrink-0">
                            memory
                          </span>
                          <span className="font-body-base text-body-base text-on-surface truncate font-medium">
                            {proc}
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
                            setProcesadorConfirmandoEliminar(proc);
                          }}
                          title={`Eliminar procesador ${proc}`}
                          aria-label={`Eliminar procesador ${proc}`}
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
      <div className="flex items-center justify-between flex-wrap gap-1">
        <label
          htmlFor={id}
          className="font-label-caps text-label-caps text-on-surface-variant uppercase font-semibold"
        >
          Procesador <span className="text-error">*</span>{' '}
          {etiquetaAdicional}
        </label>
        <button
          type="button"
          disabled={disabled}
          onClick={(e) => {
            e.stopPropagation();
            setModalGestionAbierto(true);
            setBusquedaGestion('');
            setProcesadorConfirmandoEliminar(null);
          }}
          className="text-[12px] font-medium text-outline hover:text-on-surface flex items-center gap-0.5 transition-colors disabled:opacity-50"
          title="Gestionar y borrar procesadores"
        >
          <span className="material-symbols-outlined text-[15px]">
            settings
          </span>
          <span>Gestionar procesadores</span>
        </button>
      </div>

      <ComboboxCreatable
        id={id}
        value={value}
        options={procesadorOpciones}
        onChange={onChange}
        onCreateOption={handleCrearProcesador}
        buscarExistente={buscarProcesadorExistente}
        coincideBusqueda={coincideBusquedaProcesador}
        disabled={disabled}
        placeholder="Seleccione o busque un procesador..."
        ariaLabel="Procesador del equipo"
        etiquetaLimpiar="Limpiar procesador"
        etiquetaMostrar="Mostrar procesadores"
        textoVacio="No hay procesadores disponibles. Escriba para agregar uno."
        textoSinCoincidencias="No se encontraron procesadores que coincidan con la búsqueda."
      />

      {modalGestion}
    </div>
  );
}
