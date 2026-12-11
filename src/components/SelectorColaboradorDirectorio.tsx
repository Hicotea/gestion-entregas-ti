import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  Briefcase,
  CheckCircle2,
  Info,
  Loader2,
  Mail,
  Search,
  UserCheck,
  UserPen,
  X,
} from 'lucide-react';
import { VerDetallesError } from './ErrorBoundary';
import {
  DEBOUNCE_BUSQUEDA_MS,
  directorioService as directorioServicePorDefecto,
  MIN_CARACTERES_BUSQUEDA,
  type DirectorioService,
  type PerfilColaboradorDirectorio,
  type ResultadoBusquedaColaborador,
} from '../services/directorioService';
import {
  extraerDetalleErrorConector,
  type DetalleErrorConector,
} from '../services/errorConector';

const LIMITE_RESULTADOS_SELECTOR = 8;

interface PosicionListbox {
  top: number;
  left: number;
  width: number;
}

function obtenerEmpresaPorDominio(
  correo: string
): { etiqueta: string; clase: string } | null {
  const limpio = correo.trim().toLowerCase();
  const arroba = limpio.lastIndexOf('@');
  if (arroba === -1) return null;
  const dominio = limpio.slice(arroba + 1);
  if (!dominio) return null;

  if (dominio === 'example.com' || dominio.endsWith('.example.com')) {
    return {
      etiqueta: 'Contoso TIC',
      clase:
        'bg-brand-green-50 text-brand-green-action border border-brand-green-dark/30',
    };
  }
  if (dominio.endsWith('.pe')) {
    return {
      etiqueta: 'Perú',
      clase:
        'bg-surface-container-high text-on-surface-variant border border-outline-variant/60',
    };
  }
  return null;
}

export type ModoCapturaColaborador = 'directorio' | 'manual';

interface SelectorColaboradorDirectorioProps {
  modo: ModoCapturaColaborador;
  onCambiarModo: (modo: ModoCapturaColaborador) => void;
  onSeleccionarColaborador: (perfil: PerfilColaboradorDirectorio) => void;
  colaboradorSeleccionadoNombre?: string;
  colaboradorSeleccionadoUPN?: string;
  disabled?: boolean;
  /** Permite inyectar otro servicio en pruebas automatizadas. */
  servicio?: DirectorioService;
}

export function SelectorColaboradorDirectorio({
  modo,
  onCambiarModo,
  onSeleccionarColaborador,
  colaboradorSeleccionadoNombre,
  colaboradorSeleccionadoUPN,
  disabled = false,
  servicio = directorioServicePorDefecto,
}: SelectorColaboradorDirectorioProps) {
  const conectorDisponible = servicio.estaDisponible();
  const [termino, setTermino] = useState('');
  const [resultados, setResultados] = useState<ResultadoBusquedaColaborador[]>(
    []
  );
  const [fotosEfimeras, setFotosEfimeras] = useState<Record<string, string>>(
    {}
  );
  const [terminoBuscado, setTerminoBuscado] = useState('');
  const [buscandoEnCurso, setBuscandoEnCurso] = useState(false);
  const [cargandoPerfilId, setCargandoPerfilId] = useState<string | null>(null);
  const [abierto, setAbierto] = useState(false);
  const [indiceActivo, setIndiceActivo] = useState(-1);
  const [posicionListbox, setPosicionListbox] = useState<PosicionListbox | null>(
    null
  );
  const [errorDetalle, setErrorDetalle] = useState<DetalleErrorConector | null>(
    null
  );

  const contenedorRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listboxRef = useRef<HTMLDivElement | null>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const secuenciaRef = useRef(0);
  const listboxId = useId();
  const inputId = useId();

  const calcularPosicionInput = useCallback((): PosicionListbox | null => {
    const el = inputRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    return {
      top: rect.bottom + 4,
      left: rect.left,
      width: rect.width,
    };
  }, []);

  // Cerrar desplegable al hacer clic fuera (considerando tanto el contenedor como el portal en document.body)
  useEffect(() => {
    if (!abierto) return;
    const manejarClickAfuera = (ev: MouseEvent) => {
      const target = ev.target as Node | null;
      if (!target) return;
      const dentroContenedor = contenedorRef.current?.contains(target) ?? false;
      const dentroListbox = listboxRef.current?.contains(target) ?? false;
      if (!dentroContenedor && !dentroListbox) {
        setAbierto(false);
        setIndiceActivo(-1);
      }
    };
    document.addEventListener('mousedown', manejarClickAfuera);
    return () => document.removeEventListener('mousedown', manejarClickAfuera);
  }, [abierto]);

  const terminoLimpio = termino.trim();
  const cumpleMinimo = terminoLimpio.length >= MIN_CARACTERES_BUSQUEDA;

  // Autocompletado con mínimo 3 caracteres y debounce de 300 ms (máx. 8 resultados)
  useEffect(() => {
    if (modo !== 'directorio' || !conectorDisponible || disabled || !cumpleMinimo) {
      return;
    }

    const seq = ++secuenciaRef.current;

    const timer = window.setTimeout(() => {
      setBuscandoEnCurso(true);
      setErrorDetalle(null);
      const pos = calcularPosicionInput();
      if (pos) setPosicionListbox(pos);

      void servicio
        .buscarColaboradores(terminoLimpio, LIMITE_RESULTADOS_SELECTOR)
        .then((lista) => {
          if (seq !== secuenciaRef.current) return;
          const acotada = lista.slice(0, LIMITE_RESULTADOS_SELECTOR);
          setResultados(acotada);
          setTerminoBuscado(terminoLimpio);
          setAbierto(true);
          setIndiceActivo(acotada.length > 0 ? 0 : -1);
          const posActual = calcularPosicionInput();
          if (posActual) setPosicionListbox(posActual);

          // Carga efímera (solo en memoria) de fotos si el conector soporta UserPhoto_V2.
          // Nunca se guarda en SharePoint ni en almacenamiento del navegador.
          for (const item of acotada) {
            const clave = item.userPrincipalName || item.id;
            if (!clave) continue;
            void servicio.obtenerFotoEfimera(clave).then((fotoUrl) => {
              if (!fotoUrl || seq !== secuenciaRef.current) return;
              setFotosEfimeras((prev) =>
                prev[clave] ? prev : { ...prev, [clave]: fotoUrl }
              );
            });
          }
        })
        .catch((err: unknown) => {
          if (seq !== secuenciaRef.current) return;
          setResultados([]);
          setTerminoBuscado(terminoLimpio);
          setAbierto(true);
          setIndiceActivo(-1);
          const posActual = calcularPosicionInput();
          if (posActual) setPosicionListbox(posActual);
          setErrorDetalle(
            extraerDetalleErrorConector(
              err,
              'No pudimos consultar el directorio corporativo. Puedes ingresar los datos manualmente.',
              'Office 365 Users'
            )
          );
        })
        .finally(() => {
          if (seq === secuenciaRef.current) {
            setBuscandoEnCurso(false);
          }
        });
    }, DEBOUNCE_BUSQUEDA_MS);

    return () => window.clearTimeout(timer);
  }, [
    terminoLimpio,
    cumpleMinimo,
    modo,
    conectorDisponible,
    disabled,
    servicio,
    calcularPosicionInput,
  ]);

  const resultadosVisibles = cumpleMinimo
    ? resultados.slice(0, LIMITE_RESULTADOS_SELECTOR)
    : [];
  const buscando = cumpleMinimo && buscandoEnCurso;
  const busquedaEjecutada = cumpleMinimo && terminoBuscado === terminoLimpio;

  const manejarSeleccion = async (item: ResultadoBusquedaColaborador) => {
    if (disabled || cargandoPerfilId) return;
    const identificador = item.userPrincipalName || item.mail || item.id;
    setAbierto(false);
    setIndiceActivo(-1);
    setCargandoPerfilId(item.id || identificador);
    setErrorDetalle(null);

    try {
      const perfil = await servicio.obtenerPerfilCompleto(identificador, item);
      onSeleccionarColaborador(perfil);
      setTermino('');
      setResultados([]);
      setTerminoBuscado('');
    } catch (err: unknown) {
      setErrorDetalle(
        extraerDetalleErrorConector(
          err,
          'No pudimos cargar el perfil completo desde el directorio. Puedes completar o editar los campos manualmente.',
          'Office 365 Users'
        )
      );
    } finally {
      setCargandoPerfilId(null);
    }
  };

  const mostrarLista =
    modo === 'directorio' &&
    conectorDisponible &&
    abierto &&
    !disabled &&
    (buscando ||
      Boolean(errorDetalle) ||
      resultadosVisibles.length > 0 ||
      (busquedaEjecutada && cumpleMinimo));

  // Recalcular posición fija del portal en scroll (capture: true) y resize; limpiar al cerrar
  useEffect(() => {
    if (!mostrarLista) return;
    const actualizar = () => {
      const pos = calcularPosicionInput();
      if (pos) {
        setPosicionListbox(pos);
      }
    };
    const rafId = window.requestAnimationFrame(actualizar);
    window.addEventListener('scroll', actualizar, true);
    window.addEventListener('resize', actualizar);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', actualizar, true);
      window.removeEventListener('resize', actualizar);
    };
  }, [mostrarLista, calcularPosicionInput]);

  const manejarTeclado = (ev: React.KeyboardEvent<HTMLInputElement>) => {
    if (ev.key === 'Escape' && (abierto || mostrarLista)) {
      ev.preventDefault();
      setAbierto(false);
      setIndiceActivo(-1);
      return;
    }
    if (!mostrarLista || resultadosVisibles.length === 0) return;
    if (ev.key === 'ArrowDown') {
      ev.preventDefault();
      setIndiceActivo((prev) => {
        const siguiente = (prev + 1) % resultadosVisibles.length;
        window.requestAnimationFrame(() => {
          optionRefs.current[siguiente]?.scrollIntoView({ block: 'nearest' });
        });
        return siguiente;
      });
    } else if (ev.key === 'ArrowUp') {
      ev.preventDefault();
      setIndiceActivo((prev) => {
        const siguiente =
          prev <= 0 ? resultadosVisibles.length - 1 : prev - 1;
        window.requestAnimationFrame(() => {
          optionRefs.current[siguiente]?.scrollIntoView({ block: 'nearest' });
        });
        return siguiente;
      });
    } else if (ev.key === 'Enter' && indiceActivo >= 0) {
      ev.preventDefault();
      const elegido = resultadosVisibles[indiceActivo];
      if (elegido) {
        void manejarSeleccion(elegido);
      }
    }
  };

  return (
    <div
      ref={contenedorRef}
      className="rounded-xl border border-surface-container-highest bg-surface-container-low/70 p-4 flex flex-col gap-3"
    >
      {/* Cabecera y selector de modalidad */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex flex-col gap-0.5 min-w-0">
          <span className="font-title-sm text-body-sm font-bold text-on-surface flex items-center gap-1.5">
            <UserCheck size={16} className="text-primary shrink-0" />
            <span>Origen de datos del colaborador</span>
          </span>
          <span className="font-body-sm text-[12px] text-on-surface-variant">
            {modo === 'directorio'
              ? 'Busca en Microsoft Entra ID para autollenar los datos (todos los campos siguen siendo editables).'
              : 'Modo manual activo para personas externas o fuera del directorio corporativo.'}
          </span>
        </div>

        <div
          role="group"
          aria-label="Modo de ingreso del colaborador"
          className="inline-flex rounded-lg bg-surface-container p-1 border border-surface-container-highest shrink-0 self-start sm:self-auto"
        >
          <button
            type="button"
            disabled={disabled || !conectorDisponible}
            onClick={() => {
              setErrorDetalle(null);
              onCambiarModo('directorio');
            }}
            className={`px-2.5 py-1.5 rounded-md font-label-caps text-[11px] font-bold transition-all inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
              modo === 'directorio' && conectorDisponible
                ? 'bg-primary text-on-primary shadow-xs'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
            title={
              conectorDisponible
                ? 'Buscar colaborador en el directorio de la organización'
                : 'El conector Office 365 Users no está disponible'
            }
          >
            <Search size={13} />
            <span>Directorio</span>
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              setAbierto(false);
              setTermino('');
              setResultados([]);
              setErrorDetalle(null);
              onCambiarModo('manual');
            }}
            className={`px-2.5 py-1.5 rounded-md font-label-caps text-[11px] font-bold transition-all inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
              modo === 'manual' || !conectorDisponible
                ? 'bg-primary text-on-primary shadow-xs'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            <UserPen size={13} />
            <span>Ingresar manualmente</span>
          </button>
        </div>
      </div>

      {/* Aviso si el conector de Office 365 Users no está configurado / disponible */}
      {!conectorDisponible && (
        <div
          role="status"
          className="rounded-lg border border-outline-variant/50 bg-surface-container-lowest px-3.5 py-2.5 flex items-start gap-2.5 text-on-surface-variant"
        >
          <Info size={16} className="text-primary shrink-0 mt-0.5" />
          <div className="text-[12px] leading-snug">
            <strong className="text-on-surface font-semibold">
              Búsqueda en el directorio no disponible todavía.
            </strong>{' '}
            El conector de Office 365 Users aún no está habilitado para esta
            sesión; el formulario continúa funcionando normalmente en{' '}
            <strong>modo manual</strong>.
          </div>
        </div>
      )}

      {/* Buscador con autocompletado cuando el modo directorio está activo */}
      {modo === 'directorio' && conectorDisponible && (
        <div className="relative flex flex-col gap-1.5">
          <label
            htmlFor={inputId}
            className="font-label-caps text-label-caps text-on-surface-variant uppercase font-semibold"
          >
            Buscar colaborador
          </label>
          <div className="relative">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-outline">
              {buscando || cargandoPerfilId ? (
                <Loader2 size={16} className="animate-spin text-primary" />
              ) : (
                <Search size={16} />
              )}
            </span>
            <input
              ref={inputRef}
              id={inputId}
              type="text"
              role="combobox"
              aria-expanded={mostrarLista}
              aria-controls={listboxId}
              aria-autocomplete="list"
              aria-activedescendant={
                mostrarLista && indiceActivo >= 0 && resultadosVisibles[indiceActivo]
                  ? `${listboxId}-opcion-${indiceActivo}`
                  : undefined
              }
              disabled={disabled || Boolean(cargandoPerfilId)}
              value={termino}
              onChange={(e) => {
                const siguiente = e.target.value;
                setTermino(siguiente);
                if (siguiente.trim().length >= MIN_CARACTERES_BUSQUEDA) {
                  const pos = calcularPosicionInput();
                  if (pos) setPosicionListbox(pos);
                  setAbierto(true);
                } else {
                  setAbierto(false);
                  setResultados([]);
                  setTerminoBuscado('');
                  setErrorDetalle(null);
                  setIndiceActivo(-1);
                }
              }}
              onFocus={() => {
                if (
                  cumpleMinimo &&
                  (resultadosVisibles.length > 0 || busquedaEjecutada)
                ) {
                  const pos = calcularPosicionInput();
                  if (pos) setPosicionListbox(pos);
                  setAbierto(true);
                }
              }}
              onKeyDown={manejarTeclado}
              placeholder="Escribe al menos 3 caracteres (nombre o correo corporativo)..."
              className="w-full h-10 pl-9 pr-9 bg-surface-container-lowest rounded-lg font-body-base text-body-base text-on-surface placeholder:text-outline border border-surface-container-highest focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none transition-all shadow-xs disabled:opacity-60"
            />
            {termino && !disabled && (
              <button
                type="button"
                onClick={() => {
                  setTermino('');
                  setResultados([]);
                  setAbierto(false);
                  setTerminoBuscado('');
                  setErrorDetalle(null);
                  setIndiceActivo(-1);
                  inputRef.current?.focus();
                }}
                aria-label="Limpiar búsqueda de colaborador"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded flex items-center justify-center text-outline hover:text-on-surface hover:bg-surface-container transition-colors"
              >
                <X size={14} />
              </button>
            )}
          </div>

          {termino.trim().length > 0 &&
            termino.trim().length < MIN_CARACTERES_BUSQUEDA && (
              <span className="text-[11px] text-outline">
                Escribe al menos {MIN_CARACTERES_BUSQUEDA} caracteres para
                buscar en el directorio.
              </span>
            )}

          {cargandoPerfilId && (
            <span className="text-[12px] text-primary font-medium flex items-center gap-1.5">
              <Loader2 size={13} className="animate-spin" />
              <span>Consultando perfil y jefe directo en el directorio…</span>
            </span>
          )}

          {/* Lista desplegable renderizada vía Portal en document.body para evitar clipping / stacking context */}
          {mostrarLista &&
            posicionListbox &&
            typeof document !== 'undefined' &&
            createPortal(
              <div
                ref={listboxRef}
                id={listboxId}
                role="listbox"
                aria-label="Resultados de colaboradores"
                style={{
                  position: 'fixed',
                  top: `${posicionListbox.top}px`,
                  left: `${posicionListbox.left}px`,
                  width: `${posicionListbox.width}px`,
                  zIndex: 9999,
                  maxHeight: '20rem',
                  backgroundColor: '#ffffff',
                }}
                className="max-h-80 overflow-y-auto rounded-xl border border-outline-variant bg-surface-container-lowest shadow-xl divide-y divide-surface-container"
              >
                {buscando && resultadosVisibles.length === 0 ? (
                  <div className="px-4 py-4 flex items-center gap-2 text-body-sm text-on-surface-variant">
                    <Loader2 size={15} className="animate-spin text-primary" />
                    <span>Buscando…</span>
                  </div>
                ) : errorDetalle ? (
                  <div className="px-4 py-3.5 flex flex-col gap-2 text-body-sm text-on-error-container bg-error-container/60">
                    <div className="flex items-start gap-2">
                      <AlertCircle
                        size={15}
                        className="text-error shrink-0 mt-0.5"
                      />
                      <span>{errorDetalle.mensajeUsuario}</span>
                    </div>
                    <button
                      type="button"
                      onMouseDown={(ev) => {
                        ev.preventDefault();
                        setAbierto(false);
                        setIndiceActivo(-1);
                        onCambiarModo('manual');
                      }}
                      className="self-start inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-surface-container-lowest border border-outline-variant/60 hover:bg-surface-container text-on-surface font-semibold text-[12px] transition-colors cursor-pointer"
                    >
                      <UserPen size={13} />
                      <span>Ingresar manualmente</span>
                    </button>
                  </div>
                ) : resultadosVisibles.length === 0 ? (
                  <div className="px-4 py-4 flex flex-col gap-2 text-body-sm text-on-surface-variant">
                    <span className="font-semibold text-on-surface">
                      Sin resultados
                    </span>
                    <span className="text-[12px]">
                      No se encontraron colaboradores con «{termino.trim()}».
                    </span>
                    <button
                      type="button"
                      onMouseDown={(ev) => {
                        ev.preventDefault();
                        setAbierto(false);
                        setIndiceActivo(-1);
                        onCambiarModo('manual');
                      }}
                      className="self-start inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-surface-container hover:bg-surface-container-high text-on-surface font-semibold text-[12px] transition-colors cursor-pointer"
                    >
                      <UserPen size={13} />
                      <span>Ingresar manualmente</span>
                    </button>
                  </div>
                ) : (
                  resultadosVisibles.map((item, idx) => {
                    const claveFoto = item.userPrincipalName || item.id;
                    const fotoUrl = claveFoto
                      ? fotosEfimeras[claveFoto] || item.fotoPreviewUrl
                      : item.fotoPreviewUrl;
                    const esActivo = idx === indiceActivo;
                    const correoCompleto =
                      item.correoPrincipal ||
                      item.mail ||
                      item.userPrincipalName;
                    const empresa =
                      obtenerEmpresaPorDominio(correoCompleto) ??
                      obtenerEmpresaPorDominio(item.userPrincipalName);

                    return (
                      <button
                        key={`${item.id || correoCompleto}-${idx}`}
                        ref={(el) => {
                          optionRefs.current[idx] = el;
                        }}
                        id={`${listboxId}-opcion-${idx}`}
                        type="button"
                        role="option"
                        aria-selected={esActivo}
                        onMouseEnter={() => setIndiceActivo(idx)}
                        onMouseDown={(ev) => {
                          ev.preventDefault();
                          void manejarSeleccion(item);
                        }}
                        className={`w-full text-left px-3.5 py-2.5 flex items-center gap-3 transition-colors cursor-pointer ${
                          esActivo
                            ? 'bg-brand-green-50'
                            : 'bg-white hover:bg-surface-container-low'
                        }`}
                      >
                        {fotoUrl ? (
                          <img
                            src={fotoUrl}
                            alt={item.displayName}
                            className="w-9 h-9 rounded-full object-cover border border-outline-variant/40 shrink-0"
                          />
                        ) : (
                          <span className="w-9 h-9 rounded-full bg-brand-green-50 text-brand-green-action border border-brand-green-dark/30 font-title-sm text-[12px] font-bold flex items-center justify-center shrink-0">
                            {item.iniciales}
                          </span>
                        )}

                        <div className="flex flex-col min-w-0 flex-1 gap-0.5">
                          <div className="flex items-center justify-between gap-2 min-w-0">
                            <span className="font-title-sm text-body-base font-bold text-on-surface truncate">
                              {item.displayName}
                            </span>
                            {empresa && (
                              <span
                                className={`inline-flex items-center px-2 py-1 rounded-full text-[11px] leading-none font-bold uppercase tracking-wide shrink-0 ${empresa.clase}`}
                              >
                                {empresa.etiqueta}
                              </span>
                            )}
                          </div>

                          {correoCompleto && (
                            <div
                              title={correoCompleto}
                              className="flex items-center gap-1 min-w-0 text-[12px] text-on-surface-variant"
                            >
                              <Mail
                                size={12}
                                className="text-outline shrink-0"
                              />
                              <span className="truncate font-code-mono text-[11px]">
                                {correoCompleto}
                              </span>
                            </div>
                          )}

                          {item.jobTitle && (
                            <div className="flex items-center gap-1 min-w-0 text-[12px] text-outline">
                              <Briefcase
                                size={12}
                                className="text-outline shrink-0"
                              />
                              <span className="truncate">{item.jobTitle}</span>
                            </div>
                          )}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>,
              document.body
            )}
        </div>
      )}

      {/* Colaborador vinculado actualmente */}
      {colaboradorSeleccionadoNombre &&
        colaboradorSeleccionadoUPN &&
        modo === 'directorio' && (
          <div className="rounded-lg border border-brand-green-dark/25 bg-brand-green-50/70 px-3 py-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <CheckCircle2
                size={16}
                className="text-brand-green-action shrink-0"
              />
              <div className="text-[12px] min-w-0">
                <span className="font-semibold text-on-surface">
                  Seleccionado del directorio:{' '}
                </span>
                <span className="text-on-surface">
                  {colaboradorSeleccionadoNombre}
                </span>{' '}
                <span className="font-code-mono text-[11px] text-on-surface-variant">
                  ({colaboradorSeleccionadoUPN})
                </span>
              </div>
            </div>
            {!disabled && (
              <button
                type="button"
                onClick={() => onCambiarModo('manual')}
                className="text-[11px] font-semibold text-primary hover:underline cursor-pointer shrink-0"
              >
                Cambiar a ingreso manual
              </button>
            )}
          </div>
        )}

      {/* Error sanitizado con "Ver detalles" y salida inmediata a modo manual */}
      {errorDetalle && (
        <div
          role="alert"
          className="rounded-lg border border-error/30 bg-error-container/60 px-3.5 py-2.5 flex flex-col gap-1.5 text-on-error-container"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2 min-w-0">
              <AlertCircle size={16} className="text-error shrink-0 mt-0.5" />
              <div className="text-[12px] leading-snug">
                <p className="font-semibold text-on-surface">
                  No se pudo consultar el directorio corporativo
                </p>
                <p className="mt-0.5">{errorDetalle.mensajeUsuario}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setErrorDetalle(null);
                onCambiarModo('manual');
              }}
              className="px-2.5 py-1 rounded-md bg-surface-container-lowest border border-error/30 text-on-surface text-[11px] font-semibold hover:bg-surface-container shrink-0 cursor-pointer"
            >
              Usar modo manual
            </button>
          </div>
          <VerDetallesError detalle={errorDetalle} />
        </div>
      )}
    </div>
  );
}
