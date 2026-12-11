import { useEffect, useMemo, useRef, useState } from 'react';
import {
  buscarMarcaExistente,
  claveComparacionTexto,
  normalizarEspacios,
} from '../data/marcas';

interface ComboboxCreatableProps {
  id?: string;
  value: string;
  onChange: (nuevoValor: string) => void;
  options: string[];
  onCreateOption?: (
    texto: string
  ) => Promise<{ marca: string; yaExistia: boolean }>;
  /** Si es `false`, funciona como Combobox de solo selección (no permite crear valores nuevos). */
  creatable?: boolean;
  /** Si se proporciona, permite eliminar opciones del catálogo previa confirmación. */
  onDeleteOption?: (opcion: string) => Promise<void> | void;
  placeholder?: string;
  disabled?: boolean;
  ariaLabel?: string;
  /** Por defecto busca en el catálogo de marcas; otros usos pueden aportar su propia búsqueda. */
  buscarExistente?: (texto: string) => string | null;
  /** Filtro personalizado de coincidencias; por defecto compara subcadena insensible a mayúsculas/tildes. */
  coincideBusqueda?: (opcion: string, consulta: string) => boolean;
  /** Etiquetas accesibles y mensajes (por defecto, los de marcas). */
  etiquetaLimpiar?: string;
  etiquetaMostrar?: string;
  etiquetaEliminar?: string;
  textoVacio?: string;
  textoSinCoincidencias?: string;
}

export function ComboboxCreatable({
  id,
  value,
  onChange,
  options,
  onCreateOption,
  creatable = true,
  onDeleteOption,
  placeholder = 'Buscar o escribir una marca...',
  disabled = false,
  ariaLabel,
  buscarExistente = buscarMarcaExistente,
  coincideBusqueda,
  etiquetaLimpiar = 'Limpiar marca',
  etiquetaMostrar = 'Mostrar opciones de marca',
  etiquetaEliminar = 'Eliminar opción del catálogo',
  textoVacio = 'No hay marcas registradas. Escriba para agregar una.',
  textoSinCoincidencias = 'No se encontraron coincidencias.',
}: ComboboxCreatableProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState(value);
  const [isFiltering, setIsFiltering] = useState(false);
  const [activeIndex, setActiveIndex] = useState<number>(-1);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [opcionConfirmandoEliminar, setOpcionConfirmandoEliminar] = useState<
    string | null
  >(null);
  const [deleting, setDeleting] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const listboxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
        setIsFiltering(false);
        setActiveIndex(-1);
        setOpcionConfirmandoEliminar(null);
        setQuery(value);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [value]);

  useEffect(() => {
    if (!open || activeIndex < 0 || !listboxRef.current) return;
    const itemEl = listboxRef.current.querySelector<HTMLElement>(
      `[data-combobox-index="${activeIndex}"]`
    );
    itemEl?.scrollIntoView({ block: 'nearest' });
  }, [open, activeIndex]);

  const queryNormalizado = normalizarEspacios(query);
  const claveBusqueda = claveComparacionTexto(queryNormalizado);

  const opcionesFiltradas = useMemo(() => {
    if (!isFiltering || !claveBusqueda) return options;
    if (coincideBusqueda) {
      return options.filter((opcion) =>
        coincideBusqueda(opcion, queryNormalizado)
      );
    }
    return options.filter((opcion) =>
      claveComparacionTexto(opcion).includes(claveBusqueda)
    );
  }, [options, isFiltering, claveBusqueda, coincideBusqueda, queryNormalizado]);

  const coincidenciaExacta = useMemo(() => {
    if (!claveBusqueda) return null;
    return (
      options.find((opcion) => claveComparacionTexto(opcion) === claveBusqueda) ??
      buscarExistente(queryNormalizado)
    );
  }, [options, claveBusqueda, queryNormalizado, buscarExistente]);

  const mostrarOpcionAgregar = Boolean(
    creatable &&
      onCreateOption &&
      isFiltering &&
      queryNormalizado &&
      !coincidenciaExacta
  );
  const totalItemsNavegables =
    opcionesFiltradas.length + (mostrarOpcionAgregar ? 1 : 0);

  const handleSelectOption = (opcion: string) => {
    setErrorMsg(null);
    setOpcionConfirmandoEliminar(null);
    setIsFiltering(false);
    setQuery(opcion);
    onChange(opcion);
    setOpen(false);
    setActiveIndex(-1);
  };

  const handleCrearOSeleccionar = async (textoEntrada: string) => {
    if (!creatable || !onCreateOption) return;
    const limpio = normalizarEspacios(textoEntrada);
    if (!limpio || creating) return;
    setErrorMsg(null);
    setOpcionConfirmandoEliminar(null);
    setCreating(true);
    try {
      const resultado = await onCreateOption(limpio);
      setIsFiltering(false);
      setQuery(resultado.marca);
      onChange(resultado.marca);
      setOpen(false);
      setActiveIndex(-1);
    } catch (error) {
      setErrorMsg(
        error instanceof Error
          ? error.message
          : 'No tiene permiso para escribir en el catálogo.'
      );
    } finally {
      setCreating(false);
    }
  };

  const handleConfirmarEliminar = async (opcion: string) => {
    if (!onDeleteOption || deleting) return;
    setErrorMsg(null);
    setDeleting(true);
    try {
      await onDeleteOption(opcion);
      if (claveComparacionTexto(value) === claveComparacionTexto(opcion)) {
        onChange('');
        setQuery('');
      }
      setOpcionConfirmandoEliminar(null);
      setActiveIndex(-1);
    } catch (error) {
      setErrorMsg(
        error instanceof Error
          ? error.message
          : 'No se pudo eliminar la opción del catálogo.'
      );
    } finally {
      setDeleting(false);
    }
  };

  const listboxId = id ? `${id}-listbox` : 'combobox-marcas-listbox';

  return (
    <div ref={containerRef} className="relative flex flex-col gap-1">
      <div className="relative">
        <input
          id={id}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-autocomplete="list"
          aria-controls={listboxId}
          aria-label={ariaLabel}
          value={open ? query : value}
          disabled={disabled}
          placeholder={placeholder}
          onFocus={() => {
            if (!disabled) {
              setQuery(value);
              setIsFiltering(false);
              setOpcionConfirmandoEliminar(null);
              setOpen(true);
              setActiveIndex(-1);
            }
          }}
          onChange={(e) => {
            setErrorMsg(null);
            setOpcionConfirmandoEliminar(null);
            setIsFiltering(true);
            setQuery(e.target.value);
            setActiveIndex(-1);
            if (!open) setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              if (opcionConfirmandoEliminar) {
                setOpcionConfirmandoEliminar(null);
                return;
              }
              setOpen(false);
              setIsFiltering(false);
              setActiveIndex(-1);
              setQuery(value);
              return;
            }
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              if (!open) {
                setQuery(value);
                setIsFiltering(false);
                setOpen(true);
                setActiveIndex(totalItemsNavegables > 0 ? 0 : -1);
                return;
              }
              if (totalItemsNavegables > 0) {
                setActiveIndex((prev) =>
                  prev + 1 >= totalItemsNavegables ? 0 : prev + 1
                );
              }
              return;
            }
            if (e.key === 'ArrowUp') {
              e.preventDefault();
              if (!open) {
                setQuery(value);
                setIsFiltering(false);
                setOpen(true);
                setActiveIndex(
                  totalItemsNavegables > 0 ? totalItemsNavegables - 1 : -1
                );
                return;
              }
              if (totalItemsNavegables > 0) {
                setActiveIndex((prev) =>
                  prev <= 0 ? totalItemsNavegables - 1 : prev - 1
                );
              }
              return;
            }
            if (e.key === 'Enter') {
              e.preventDefault();
              if (
                open &&
                activeIndex >= 0 &&
                activeIndex < opcionesFiltradas.length
              ) {
                handleSelectOption(opcionesFiltradas[activeIndex]);
                return;
              }
              if (
                open &&
                mostrarOpcionAgregar &&
                activeIndex === opcionesFiltradas.length
              ) {
                void handleCrearOSeleccionar(queryNormalizado);
                return;
              }
              if (!queryNormalizado) {
                onChange('');
                setIsFiltering(false);
                setOpen(false);
                setActiveIndex(-1);
                return;
              }
              if (coincidenciaExacta) {
                handleSelectOption(coincidenciaExacta);
              } else if (!creatable) {
                if (opcionesFiltradas.length === 1) {
                  handleSelectOption(opcionesFiltradas[0]);
                }
              } else {
                void handleCrearOSeleccionar(queryNormalizado);
              }
            }
          }}
          className="w-full h-10 pl-3.5 pr-16 bg-surface-container-lowest rounded-lg font-body-base text-body-base text-on-surface placeholder:text-outline border border-surface-container-highest focus:border-brand-green-dark focus:ring-2 focus:ring-brand-green/30 focus:outline-none transition-all shadow-sm disabled:opacity-60"
        />
        <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
          {(value || (open && query)) && !disabled && (
            <button
              type="button"
              onClick={() => {
                setErrorMsg(null);
                setOpcionConfirmandoEliminar(null);
                setIsFiltering(false);
                setQuery('');
                onChange('');
                setActiveIndex(-1);
              }}
              className="w-6 h-6 flex items-center justify-center rounded text-outline hover:text-brand-black hover:bg-surface-container transition-colors focus:outline-none focus:ring-2 focus:ring-brand-green-dark"
              title={etiquetaLimpiar}
              aria-label={etiquetaLimpiar}
            >
              <span className="material-symbols-outlined text-[16px]">
                close
              </span>
            </button>
          )}
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              if (!disabled) {
                setOpen((prev) => {
                  const next = !prev;
                  if (next) {
                    setQuery(value);
                    setIsFiltering(false);
                    setOpcionConfirmandoEliminar(null);
                  }
                  setActiveIndex(-1);
                  return next;
                });
              }
            }}
            className="w-6 h-6 flex items-center justify-center rounded text-outline hover:text-brand-black transition-colors focus:outline-none focus:ring-2 focus:ring-brand-green-dark"
            tabIndex={-1}
            aria-label={etiquetaMostrar}
          >
            <span className="material-symbols-outlined text-[18px]">
              {open ? 'expand_less' : 'expand_more'}
            </span>
          </button>
        </div>
      </div>

      {open && !disabled && (
        <div
          ref={listboxRef}
          id={listboxId}
          role="listbox"
          className="absolute left-0 right-0 top-11 z-40 max-h-60 overflow-y-auto rounded-xl bg-surface-container-lowest border border-outline-variant shadow-xl p-1.5 flex flex-col gap-0.5"
        >
          {opcionesFiltradas.map((opcion, idx) => {
            const isSelected =
              Boolean(value) &&
              claveComparacionTexto(opcion) === claveComparacionTexto(value);
            const isHighlighted = activeIndex === idx;
            const confirmandoEsta = opcionConfirmandoEliminar === opcion;

            if (confirmandoEsta && onDeleteOption) {
              return (
                <div
                  key={opcion}
                  data-combobox-index={idx}
                  role="alertdialog"
                  aria-label={`Confirmar eliminación de ${opcion}`}
                  onClick={(e) => e.stopPropagation()}
                  className="w-full px-3 py-2.5 rounded-lg bg-error-container/25 border border-error/30 flex flex-col gap-2 my-0.5"
                >
                  <div className="flex items-start gap-2">
                    <span className="material-symbols-outlined text-[18px] text-error shrink-0 mt-0.5">
                      warning
                    </span>
                    <div className="flex flex-col text-left min-w-0">
                      <span className="font-body-sm text-body-sm font-semibold text-on-surface break-words">
                        ¿Eliminar &ldquo;{opcion}&rdquo;?
                      </span>
                      <span className="font-body-sm text-[11px] text-on-surface-variant leading-tight">
                        Se quitará de las opciones disponibles sin afectar entregas históricas.
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      disabled={deleting}
                      onClick={(e) => {
                        e.stopPropagation();
                        setOpcionConfirmandoEliminar(null);
                      }}
                      className="px-2.5 py-1 rounded-md font-body-sm text-body-sm font-medium text-on-surface-variant bg-surface-container-lowest hover:bg-surface-container border border-outline-variant transition-colors"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      disabled={deleting}
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleConfirmarEliminar(opcion);
                      }}
                      className="px-2.5 py-1 rounded-md font-body-sm text-body-sm font-semibold text-white bg-error hover:bg-error/90 transition-colors flex items-center gap-1 disabled:opacity-60"
                    >
                      <span className="material-symbols-outlined text-[14px]">
                        delete
                      </span>
                      <span>{deleting ? 'Eliminando...' : 'Eliminar'}</span>
                    </button>
                  </div>
                </div>
              );
            }

            return (
              <div
                key={opcion}
                data-combobox-index={idx}
                role="option"
                aria-selected={isSelected}
                onMouseEnter={() => setActiveIndex(idx)}
                className={`w-full rounded-lg font-body-base text-body-base flex items-center justify-between transition-colors ${
                  isSelected
                    ? 'bg-brand-green-50 text-brand-black font-semibold border-l-2 border-brand-green-dark'
                    : isHighlighted
                      ? 'bg-surface-container text-brand-black'
                      : 'text-on-surface hover:bg-surface-container-low'
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleSelectOption(opcion)}
                  className="flex-1 min-w-0 text-left px-3 py-2 flex items-center justify-between gap-2 focus:outline-none"
                >
                  <span className="truncate">{opcion}</span>
                  {isSelected && (
                    <span className="material-symbols-outlined text-[16px] text-brand-green-action shrink-0">
                      check
                    </span>
                  )}
                </button>
                {onDeleteOption && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setErrorMsg(null);
                      setOpcionConfirmandoEliminar(opcion);
                    }}
                    title={`${etiquetaEliminar}: ${opcion}`}
                    aria-label={`${etiquetaEliminar}: ${opcion}`}
                    className="mr-1.5 w-7 h-7 shrink-0 flex items-center justify-center rounded-md text-outline/70 hover:text-error hover:bg-error-container/40 transition-colors focus:outline-none focus:ring-1 focus:ring-error"
                  >
                    <span className="material-symbols-outlined text-[16px]">
                      delete
                    </span>
                  </button>
                )}
              </div>
            );
          })}

          {mostrarOpcionAgregar && (
            <button
              type="button"
              data-combobox-index={opcionesFiltradas.length}
              role="option"
              aria-selected={activeIndex === opcionesFiltradas.length}
              disabled={creating}
              onMouseEnter={() => setActiveIndex(opcionesFiltradas.length)}
              onClick={() => void handleCrearOSeleccionar(queryNormalizado)}
              className={`w-full text-left px-3 py-2 rounded-lg text-brand-green-action border border-brand-green-dark/30 font-title-sm text-body-sm flex items-center gap-2 transition-colors mt-0.5 focus:outline-none focus:ring-2 focus:ring-brand-green-dark ${
                activeIndex === opcionesFiltradas.length
                  ? 'bg-brand-green-50/90 ring-1 ring-brand-green-dark'
                  : 'bg-brand-green-50 hover:bg-brand-green-50/80'
              }`}
            >
              <span className="material-symbols-outlined text-[18px]">
                add_circle
              </span>
              <span className="truncate">
                + Agregar &ldquo;{queryNormalizado}&rdquo;
              </span>
            </button>
          )}

          {creatable &&
            isFiltering &&
            queryNormalizado &&
            coincidenciaExacta &&
            queryNormalizado !== coincidenciaExacta && (
              <button
                type="button"
                onClick={() => handleSelectOption(coincidenciaExacta)}
                className="w-full text-left px-3 py-1.5 rounded-lg bg-surface-container-low text-on-surface-variant font-body-sm text-body-sm flex items-center justify-between transition-colors mt-0.5 focus:outline-none focus:ring-2 focus:ring-brand-green-dark"
              >
                <span>
                  Ya existe como <strong>{coincidenciaExacta}</strong>{' '}
                  (seleccionar)
                </span>
                <span className="material-symbols-outlined text-[16px] text-brand-green-action">
                  check_circle
                </span>
              </button>
            )}

          {opcionesFiltradas.length === 0 && !mostrarOpcionAgregar && (
            <div className="px-3 py-2 text-body-sm text-outline">
              {isFiltering && queryNormalizado
                ? textoSinCoincidencias
                : textoVacio}
            </div>
          )}
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-error-container/60 text-on-error-container font-body-sm text-body-sm"
        >
          <span className="material-symbols-outlined text-[16px] text-error shrink-0">
            error
          </span>
          <span>{errorMsg}</span>
        </div>
      )}
    </div>
  );
}
