import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { ComboboxCreatable } from './ComboboxCreatable';
import {
  MODAL_PRIMARY_BUTTON_CLASS,
  MODAL_SECONDARY_BUTTON_CLASS,
  ModalShell,
} from './ModalShell';
import { SelectorModeloEspecifico } from './SelectorModeloEspecifico';
import {
  ALMACENAMIENTOS,
  MEMORIAS_RAM,
  PROCESADORES_EQUIPO,
} from '../data/formOptions';
import { claveComparacionTexto, useMarcas } from '../data/marcas';
import {
  CATEGORIAS_INVENTARIO,
  ESTADOS_INVENTARIO,
  TIPOS_PRODUCTO,
  aEstadoSharePoint,
  construirNombreProducto,
  formatearFechaMovimiento,
  sonCategoriasIguales,
  unidadTipoProducto,
  type ProductoStock,
  type TipoProducto,
} from '../data/stock';
import type {
  CategoriaInventario,
  EntregaEquipo,
  EstadoInventario,
} from '../data/types';
import {
  obtenerHistorialEquipoSerializado,
  type DatosGuardarInventario,
} from '../services/inventarioService';

function sinBusquedaExterna(): string | null {
  return null;
}

/* ========================================================================== */
/* 1. MODAL DINÁMICO: CREAR / EDITAR ARTÍCULO DE INVENTARIO                   */
/* ========================================================================== */
export interface CamposVisiblesInventario {
  esEquipoComputo: boolean;
  modeloEspecifico: boolean;
  serial: boolean;
  placa: boolean;
  camposTecnicos: boolean;
  estado: boolean;
  stockFijo: boolean;
  stockCantidad: boolean;
}

/**
 * Centraliza la regla de visibilidad según Categoría y Control por serial:
 * 1. Equipo de cómputo + Sí: campos completos de equipo serializado y técnicos.
 * 2. Otra categoría (Periférico, Red, Otro) + Sí: serial y placa, oculta campos técnicos.
 * 3. Cualquier categoría + No: campos por cantidad (stock, stock mínimo).
 */
function getCamposVisibles(
  categoria: CategoriaInventario,
  controlPorSerial: boolean
): CamposVisiblesInventario {
  const esEquipoComputo = sonCategoriasIguales(categoria, 'Equipo de Cómputo');
  return {
    esEquipoComputo,
    modeloEspecifico: esEquipoComputo,
    serial: controlPorSerial,
    placa: controlPorSerial,
    camposTecnicos: esEquipoComputo && controlPorSerial,
    estado: controlPorSerial,
    stockFijo: controlPorSerial,
    stockCantidad: !controlPorSerial,
  };
}

interface ArticuloInventarioModalProps {
  open: boolean;
  productoEditar?: ProductoStock | null;
  onClose: () => void;
  onSubmit: (datos: DatosGuardarInventario, editarId?: string) => Promise<void>;
}

const SUGERENCIAS_TIPO_POR_CATEGORIA: Record<string, string[]> = {
  'Equipo de Cómputo': ['Portátil', 'Desktop', 'Todo en uno', 'Servidor', 'Tablet'],
  'Equipo de cómputo': ['Portátil', 'Desktop', 'Todo en uno', 'Servidor', 'Tablet'],
  Periférico: ['Diadema', 'Mouse', 'Teclado', 'Base', 'Combo'],
  Red: ['Switch', 'Router', 'Access Point', 'Firewall', 'Modem'],
  Otro: ['Monitor', 'Impresora', 'Proyector', 'UPS', 'Accesorio'],
};

export function ArticuloInventarioModal({
  open,
  productoEditar = null,
  onClose,
  onSubmit,
}: ArticuloInventarioModalProps) {
  const { marcas, crearMarca } = useMarcas();
  const esEdicion = Boolean(productoEditar);

  const [titulo, setTitulo] = useState('');
  const [tituloEditadoManual, setTituloEditadoManual] = useState(false);
  const [categoria, setCategoria] = useState<CategoriaInventario>('Periférico');
  const [controlPorSerial, setControlPorSerial] = useState(false);
  const [tipoProductoTexto, setTipoProductoTexto] = useState('Diadema');
  const [marca, setMarca] = useState('');
  const [modelo, setModelo] = useState('');
  const [stock, setStock] = useState('1');
  const [stockMinimo, setStockMinimo] = useState('2');
  const [serial, setSerial] = useState('');
  const [placa, setPlaca] = useState('');
  const [procesador, setProcesador] = useState('');
  const [ram, setRam] = useState('');
  const [almacenamiento, setAlmacenamiento] = useState('');
  const [propietario, setPropietario] = useState('');
  const [estado, setEstado] = useState<EstadoInventario>('Disponible');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setError(null);
    if (productoEditar) {
      const nombreAuto = construirNombreProducto(
        productoEditar.marca || '',
        productoEditar.modelo || ''
      );
      const tituloActual = productoEditar.titulo || nombreAuto;
      setTitulo(tituloActual);
      setTituloEditadoManual(
        Boolean(
          productoEditar.titulo &&
            claveComparacionTexto(productoEditar.titulo) !==
              claveComparacionTexto(nombreAuto)
        )
      );
      setCategoria(productoEditar.categoria || 'Periférico');
      setControlPorSerial(Boolean(productoEditar.controlPorSerial));
      setTipoProductoTexto(
        productoEditar.tipoProductoTexto || productoEditar.tipoProducto || 'Diadema'
      );
      setMarca(productoEditar.marca || '');
      setModelo(productoEditar.modelo || '');
      setStock(String(productoEditar.stock ?? 1));
      setStockMinimo(String(productoEditar.stockMinimo ?? 0));
      setSerial(productoEditar.serial || '');
      setPlaca(productoEditar.placa || '');
      setProcesador(productoEditar.procesador || '');
      setRam(productoEditar.ram || '');
      setAlmacenamiento(productoEditar.almacenamiento || '');
      setPropietario(productoEditar.propietario || '');
      setEstado(aEstadoSharePoint(productoEditar.estado));
    } else {
      setTitulo('');
      setTituloEditadoManual(false);
      setCategoria('Periférico');
      setControlPorSerial(false);
      setTipoProductoTexto('Diadema');
      setMarca('');
      setModelo('');
      setStock('1');
      setStockMinimo('2');
      setSerial('');
      setPlaca('');
      setProcesador('');
      setRam('');
      setAlmacenamiento('');
      setPropietario('');
      setEstado('Disponible');
    }
  }, [open, productoEditar]);

  const marcaOpciones = useMemo(() => {
    if (
      marca &&
      !marcas.some(
        (m) => claveComparacionTexto(m) === claveComparacionTexto(marca)
      )
    ) {
      return [marca, ...marcas];
    }
    return marcas;
  }, [marca, marcas]);

  const procesadorOpciones = useMemo(() => {
    if (
      procesador &&
      !PROCESADORES_EQUIPO.some(
        (proc) =>
          claveComparacionTexto(proc) === claveComparacionTexto(procesador)
      )
    ) {
      return [procesador, ...PROCESADORES_EQUIPO];
    }
    return PROCESADORES_EQUIPO;
  }, [procesador]);

  if (!open || typeof document === 'undefined') return null;

  const tituloSugerido =
    marca.trim() || modelo.trim()
      ? construirNombreProducto(marca, modelo)
      : '';
  const tituloVisible = tituloEditadoManual ? titulo : tituloSugerido;

  const handleCategoriaChange = (nueva: CategoriaInventario) => {
    const eraEquipo = sonCategoriasIguales(categoria, 'Equipo de Cómputo');
    const seraEquipo = sonCategoriasIguales(nueva, 'Equipo de Cómputo');
    if (!sonCategoriasIguales(nueva, categoria)) {
      setModelo('');
      // Al pasar de "Equipo de cómputo" a otra categoría, limpia campos técnicos que se ocultan
      if (eraEquipo && !seraEquipo) {
        setProcesador('');
        setRam('');
        setAlmacenamiento('');
        setPropietario('');
      }
    }
    setCategoria(nueva);
    const sugerencias =
      SUGERENCIAS_TIPO_POR_CATEGORIA[nueva] ??
      SUGERENCIAS_TIPO_POR_CATEGORIA['Equipo de Cómputo'];
    if (sugerencias && sugerencias.length > 0) {
      setTipoProductoTexto(sugerencias[0]);
    }
    if (!esEdicion) {
      if (seraEquipo) {
        setControlPorSerial(true);
      } else if (sonCategoriasIguales(nueva, 'Periférico')) {
        setControlPorSerial(false);
        setSerial('');
        setPlaca('');
        setProcesador('');
        setRam('');
        setAlmacenamiento('');
        setPropietario('');
      }
    }
  };

  const handleControlPorSerialChange = (nuevoControl: boolean) => {
    if (controlPorSerial && !nuevoControl) {
      // Al pasar de Sí a No, limpia los campos que se ocultan (serial, placa, técnicos)
      setSerial('');
      setPlaca('');
      setProcesador('');
      setRam('');
      setAlmacenamiento('');
      setPropietario('');
    }
    setControlPorSerial(nuevoControl);
  };

  const stockFijoSerializado = estado === 'Disponible' ? 1 : 0;
  const unidad =
    categoria === 'Periférico' && tipoProductoTexto === 'Combo' ? 'cajas' : 'uds.';
  const camposVisibles = getCamposVisibles(categoria, controlPorSerial);

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (guardando) return;
    setError(null);

    const camposVisibles = getCamposVisibles(categoria, controlPorSerial);

    if (!marca.trim() || !modelo.trim()) {
      setError(
        camposVisibles.modeloEspecifico
          ? 'Complete la marca y el modelo específico del equipo.'
          : 'Complete la marca y el modelo del artículo.'
      );
      return;
    }

    if (camposVisibles.serial && !serial.trim()) {
      setError('El serial es obligatorio cuando el control por serial está activo.');
      return;
    }

    if (camposVisibles.camposTecnicos) {
      if (!procesador.trim()) {
        setError('Seleccione el procesador del equipo.');
        return;
      }
      if (!ram.trim()) {
        setError('Seleccione la memoria RAM del equipo.');
        return;
      }
      if (!almacenamiento.trim()) {
        setError('Seleccione el almacenamiento del equipo.');
        return;
      }
    }

    if (camposVisibles.stockCantidad) {
      const stockNum = Number(stock);
      const minNum = Number(stockMinimo);
      if (!Number.isInteger(stockNum) || stockNum < 0) {
        setError('El stock debe ser un número entero mayor o igual a 0.');
        return;
      }
      if (!Number.isInteger(minNum) || minNum < 0) {
        setError('El stock mínimo debe ser un número entero mayor o igual a 0.');
        return;
      }
    }

    setGuardando(true);
    try {
      const esEquipoComputo = sonCategoriasIguales(
        categoria,
        'Equipo de Cómputo'
      );
      await onSubmit(
        {
          titulo: tituloVisible.trim() || construirNombreProducto(marca, modelo),
          categoria,
          tipoProductoTexto: tipoProductoTexto.trim() || categoria,
          marca: marca.trim(),
          modelo: modelo.trim(),
          controlPorSerial,
          stock: controlPorSerial ? stockFijoSerializado : Number(stock),
          stockMinimo: controlPorSerial ? 0 : Number(stockMinimo),
          serial: controlPorSerial ? serial.trim() : '',
          placa: controlPorSerial ? placa.trim() : '',
          procesador: esEquipoComputo && controlPorSerial ? (procesador.trim() || null) : null,
          ram: esEquipoComputo && controlPorSerial ? (ram.trim() || null) : null,
          almacenamiento: esEquipoComputo && controlPorSerial ? (almacenamiento.trim() || null) : null,
          propietario: esEquipoComputo && controlPorSerial ? (propietario.trim() || null) : null,
          estado: controlPorSerial ? estado : 'Disponible',
        },
        productoEditar?.id
      );
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo guardar el artículo en el inventario.'
      );
    } finally {
      setGuardando(false);
    }
  };

  return (
    <ModalShell
      titleId="modal-articulo-inventario-titulo"
      icon={esEdicion ? 'edit_square' : 'add_circle'}
      title={
        esEdicion
          ? 'Editar artículo de inventario'
          : 'Nuevo artículo de inventario'
      }
      subtitle={
        esEdicion
          ? `Actualizando ${productoEditar?.nombreProducto}`
          : 'Registra equipos serializados o artículos por cantidad en Inventario_Stock'
      }
      onClose={onClose}
      disableClose={guardando}
      onSubmit={handleFormSubmit}
      footer={
        <>
          <button
            type="button"
            disabled={guardando}
            onClick={onClose}
            className={MODAL_SECONDARY_BUTTON_CLASS}
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={guardando}
            className={MODAL_PRIMARY_BUTTON_CLASS}
          >
            {guardando
              ? 'Guardando...'
              : esEdicion
                ? 'Guardar cambios'
                : 'Crear artículo'}
          </button>
        </>
      }
    >
      {error && (
            <div
              role="alert"
              className="rounded-lg bg-error-container/70 text-on-error-container px-3.5 py-2.5 font-body-sm text-body-sm flex items-center gap-2"
            >
              <span className="material-symbols-outlined text-[18px] text-error shrink-0">
                error
              </span>
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Categoría */}
            <div className="flex flex-col gap-1.5">
              <label className="font-label-caps text-label-caps text-on-surface-variant uppercase font-semibold">
                Categoría <span className="text-error">*</span>
              </label>
              <select
                value={categoria}
                onChange={(e) =>
                  handleCategoriaChange(e.target.value as CategoriaInventario)
                }
                className="w-full h-10 px-3 bg-surface-container-lowest rounded-lg font-body-base text-body-base text-on-surface border border-surface-container-highest focus:border-primary focus:outline-none"
              >
                {CATEGORIAS_INVENTARIO.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            {/* Control por serial */}
            <div className="flex flex-col gap-1.5">
              <label className="font-label-caps text-label-caps text-on-surface-variant uppercase font-semibold">
                Control por serial <span className="text-error">*</span>
              </label>
              <div className="grid grid-cols-2 gap-2 h-10 p-1 rounded-lg bg-surface-container-low border border-surface-container-highest">
                <button
                  type="button"
                  onClick={() => handleControlPorSerialChange(false)}
                  className={`rounded-md font-title-sm text-body-sm transition-colors ${
                    !controlPorSerial
                      ? 'bg-brand-green text-brand-black font-bold shadow-xs'
                      : 'text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  No (Por cantidad)
                </button>
                <button
                  type="button"
                  onClick={() => handleControlPorSerialChange(true)}
                  className={`rounded-md font-title-sm text-body-sm transition-colors ${
                    controlPorSerial
                      ? 'bg-brand-green text-brand-black font-bold shadow-xs'
                      : 'text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  Sí (Unidad única)
                </button>
              </div>
            </div>

            {/* Tipo de producto / subtipo */}
            <div className="flex flex-col gap-1.5">
              <label className="font-label-caps text-label-caps text-on-surface-variant uppercase font-semibold">
                Tipo de artículo <span className="text-error">*</span>
              </label>
              {categoria === 'Periférico' ? (
                <select
                  value={
                    TIPOS_PRODUCTO.includes(tipoProductoTexto as TipoProducto)
                      ? tipoProductoTexto
                      : 'Diadema'
                  }
                  onChange={(e) => setTipoProductoTexto(e.target.value)}
                  className="w-full h-10 px-3 bg-surface-container-lowest rounded-lg font-body-base text-body-base text-on-surface border border-surface-container-highest focus:border-primary focus:outline-none"
                >
                  {TIPOS_PRODUCTO.map((tipo) => (
                    <option key={tipo} value={tipo}>
                      {tipo === 'Combo' ? 'Combo (Teclado + Mouse en cajas)' : tipo}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  list="sugerencias-tipo-inventario"
                  required
                  value={tipoProductoTexto}
                  onChange={(e) => setTipoProductoTexto(e.target.value)}
                  placeholder="Ej: Portátil, Desktop, Switch, Monitor..."
                  className="w-full h-10 px-3.5 bg-surface-container-lowest rounded-lg font-body-base text-body-base text-on-surface border border-surface-container-highest focus:border-primary focus:outline-none"
                />
              )}
              <datalist id="sugerencias-tipo-inventario">
                {SUGERENCIAS_TIPO_POR_CATEGORIA[categoria].map((sug) => (
                  <option key={sug} value={sug} />
                ))}
              </datalist>
            </div>

            {/* Título (Title en Inventario_Stock) */}
            <div className="flex flex-col gap-1.5">
              <label className="font-label-caps text-label-caps text-on-surface-variant uppercase font-semibold">
                Título
              </label>
              <input
                type="text"
                value={tituloVisible}
                onChange={(e) => {
                  setTitulo(e.target.value);
                  setTituloEditadoManual(Boolean(e.target.value.trim()));
                }}
                placeholder="Se sugiere automáticamente con Marca y Modelo..."
                className="w-full h-10 px-3.5 bg-surface-container-lowest rounded-lg font-body-base text-body-base text-on-surface placeholder:text-outline border border-surface-container-highest focus:border-primary focus:outline-none"
              />
            </div>

            {/* Marca (ComboboxCreatable compartido con Nueva entrega) */}
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="articulo-inventario-marca"
                className="font-label-caps text-label-caps text-on-surface-variant uppercase font-semibold"
              >
                Marca <span className="text-error">*</span>
              </label>
              <ComboboxCreatable
                id="articulo-inventario-marca"
                ariaLabel="Marca del artículo"
                value={marca}
                onChange={setMarca}
                options={marcaOpciones}
                onCreateOption={crearMarca}
                disabled={guardando}
                placeholder="Seleccione o escriba una marca..."
              />
            </div>

            {/* Modelo: SelectorModeloEspecifico para 'Equipo de cómputo', input libre para Periférico / Red / Otro */}
            {sonCategoriasIguales(categoria, 'Equipo de Cómputo') ? (
              <SelectorModeloEspecifico
                value={modelo}
                onChange={setModelo}
                disabled={guardando}
              />
            ) : (
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="articulo-inventario-modelo"
                  className="font-label-caps text-label-caps text-on-surface-variant uppercase font-semibold"
                >
                  Modelo <span className="text-error">*</span>
                </label>
                <input
                  id="articulo-inventario-modelo"
                  type="text"
                  required
                  value={modelo}
                  onChange={(e) => setModelo(e.target.value)}
                  disabled={guardando}
                  placeholder="Escribe el modelo..."
                  className="w-full h-10 px-3.5 bg-surface-container-lowest rounded-lg font-body-base text-body-base text-on-surface placeholder:text-outline border border-surface-container-highest focus:border-primary focus:outline-none"
                />
              </div>
            )}

            {/* Serial y Placa */}
            {camposVisibles.serial && (
              <>
                <div className="flex flex-col gap-1.5">
                  <label className="font-label-caps text-label-caps text-on-surface-variant uppercase font-semibold">
                    Serial (único) <span className="text-error">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={serial}
                    onChange={(e) => setSerial(e.target.value.toUpperCase())}
                    placeholder="Ej: 5CG3421XYZ"
                    className="w-full h-10 px-3.5 bg-surface-container-lowest rounded-lg font-code-mono text-code-mono text-on-surface border border-surface-container-highest focus:border-primary focus:outline-none uppercase"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="font-label-caps text-label-caps text-on-surface-variant uppercase font-semibold">
                    Placa
                  </label>
                  <input
                    type="text"
                    value={placa}
                    onChange={(e) => setPlaca(e.target.value.toUpperCase())}
                    placeholder="Ej: AF-10452"
                    className="w-full h-10 px-3.5 bg-surface-container-lowest rounded-lg font-code-mono text-code-mono text-on-surface border border-surface-container-highest focus:border-primary focus:outline-none uppercase"
                  />
                </div>
              </>
            )}

            {/* Campos técnicos (solo para "Equipo de cómputo" con Control por serial) */}
            {camposVisibles.camposTecnicos && (
              <>
                {/* Procesador (mismo ComboboxCreatable y PROCESADORES_EQUIPO) */}
                <div className="flex flex-col gap-1.5">
                  <label className="font-label-caps text-label-caps text-on-surface-variant uppercase font-semibold">
                    Procesador <span className="text-error">*</span>
                  </label>
                  <ComboboxCreatable
                    creatable={false}
                    value={procesador}
                    options={procesadorOpciones}
                    onChange={setProcesador}
                    buscarExistente={sinBusquedaExterna}
                    disabled={guardando}
                    placeholder="Seleccione o busque un procesador..."
                    ariaLabel="Procesador del equipo"
                    etiquetaLimpiar="Limpiar procesador"
                    etiquetaMostrar="Mostrar procesadores"
                    textoVacio="No hay procesadores disponibles."
                    textoSinCoincidencias="No se encontraron procesadores que coincidan con la búsqueda."
                  />
                </div>

                {/* Memoria RAM (mismas opciones MEMORIAS_RAM) */}
                <div className="flex flex-col gap-1.5">
                  <label className="font-label-caps text-label-caps text-on-surface-variant uppercase font-semibold">
                    Memoria RAM <span className="text-error">*</span>
                  </label>
                  <div className="relative">
                    <select
                      value={ram}
                      onChange={(e) => setRam(e.target.value)}
                      disabled={guardando}
                      className="w-full h-10 pl-3.5 pr-8 bg-surface-container-lowest rounded-lg font-body-base text-body-base text-on-surface border border-surface-container-highest focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none appearance-none transition-all shadow-sm"
                    >
                      <option value="">Seleccione la RAM...</option>
                      {ram && !MEMORIAS_RAM.includes(ram) && (
                        <option value={ram}>{ram}</option>
                      )}
                      {MEMORIAS_RAM.map((opcionRam) => (
                        <option key={opcionRam} value={opcionRam}>
                          {opcionRam}
                        </option>
                      ))}
                    </select>
                    <span className="material-symbols-outlined absolute right-3 top-1/2 -translate-y-1/2 text-outline pointer-events-none text-[18px]">
                      expand_more
                    </span>
                  </div>
                </div>

                {/* Almacenamiento (mismas opciones ALMACENAMIENTOS) */}
                <div className="flex flex-col gap-1.5">
                  <label className="font-label-caps text-label-caps text-on-surface-variant uppercase font-semibold">
                    Almacenamiento <span className="text-error">*</span>
                  </label>
                  <div className="relative">
                    <select
                      value={almacenamiento}
                      onChange={(e) => setAlmacenamiento(e.target.value)}
                      disabled={guardando}
                      className="w-full h-10 pl-3.5 pr-8 bg-surface-container-lowest rounded-lg font-body-base text-body-base text-on-surface border border-surface-container-highest focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none appearance-none transition-all shadow-sm"
                    >
                      <option value="">Seleccione almacenamiento...</option>
                      {almacenamiento &&
                        !ALMACENAMIENTOS.includes(almacenamiento) && (
                          <option value={almacenamiento}>
                            {almacenamiento}
                          </option>
                        )}
                      {ALMACENAMIENTOS.map((alm) => (
                        <option key={alm} value={alm}>
                          {alm}
                        </option>
                      ))}
                    </select>
                    <span className="material-symbols-outlined absolute right-3 top-1/2 -translate-y-1/2 text-outline pointer-events-none text-[18px]">
                      expand_more
                    </span>
                  </div>
                </div>

                {/* Propietario (texto libre guardado en columna Propietario de Inventario_Stock) */}
                <div className="flex flex-col gap-1.5">
                  <label className="font-label-caps text-label-caps text-on-surface-variant uppercase font-semibold">
                    Propietario
                  </label>
                  <input
                    type="text"
                    value={propietario}
                    onChange={(e) => setPropietario(e.target.value)}
                    disabled={guardando}
                    placeholder="Ej: Propio, Renting, Leasing..."
                    className="w-full h-10 px-3.5 bg-surface-container-lowest rounded-lg font-body-base text-body-base text-on-surface border border-surface-container-highest focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none transition-all shadow-sm"
                  />
                </div>
              </>
            )}

            {/* Estado y Stock fijo por serial */}
            {camposVisibles.estado && (
              <>
                <div className="flex flex-col gap-1.5">
                  <label className="font-label-caps text-label-caps text-on-surface-variant uppercase font-semibold">
                    Estado <span className="text-error">*</span>
                  </label>
                  <select
                    value={estado}
                    onChange={(e) => setEstado(e.target.value as EstadoInventario)}
                    className="w-full h-10 px-3 bg-surface-container-lowest rounded-lg font-body-base text-body-base text-on-surface border border-surface-container-highest focus:border-primary focus:outline-none"
                  >
                    {ESTADOS_INVENTARIO.map((est) => (
                      <option key={est} value={est}>
                        {est}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="font-label-caps text-label-caps text-on-surface-variant uppercase font-semibold">
                    Stock (fijo por serial)
                  </label>
                  <input
                    type="number"
                    disabled
                    readOnly
                    value={stockFijoSerializado}
                    className="w-full h-10 px-3.5 bg-surface-container-low rounded-lg font-code-mono text-code-mono text-on-surface-variant border border-surface-container-highest cursor-not-allowed"
                  />
                </div>
              </>
            )}

            {/* Campos para control por cantidad */}
            {camposVisibles.stockCantidad && (
              <>
                <div className="flex flex-col gap-1.5">
                  <label className="font-label-caps text-label-caps text-on-surface-variant uppercase font-semibold">
                    Stock ({unidad}) <span className="text-error">*</span>
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    required
                    value={stock}
                    onChange={(e) => setStock(e.target.value)}
                    className="w-full h-10 px-3.5 bg-surface-container-lowest rounded-lg font-code-mono text-code-mono text-on-surface border border-surface-container-highest focus:border-primary focus:outline-none"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="font-label-caps text-label-caps text-on-surface-variant uppercase font-semibold">
                    Stock mínimo ({unidad}) <span className="text-error">*</span>
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    required
                    value={stockMinimo}
                    onChange={(e) => setStockMinimo(e.target.value)}
                    className="w-full h-10 px-3.5 bg-surface-container-lowest rounded-lg font-code-mono text-code-mono text-on-surface border border-surface-container-highest focus:border-primary focus:outline-none"
                  />
                </div>
              </>
            )}
          </div>
    </ModalShell>
  );
}

/* ========================================================================== */
/* 2. MODAL: ENTRADA DE STOCK (+N)                                            */
/* ========================================================================== */
interface EntradaStockModalProps {
  producto: ProductoStock | null;
  onClose: () => void;
  onSubmit: (
    productoId: string,
    cantidad: number,
    nota: string
  ) => Promise<void>;
}

export function EntradaStockModal({
  producto,
  onClose,
  onSubmit,
}: EntradaStockModalProps) {
  const [cantidad, setCantidad] = useState('1');
  const [nota, setNota] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!producto || typeof document === 'undefined') return null;

  const unidad = unidadTipoProducto(producto.tipoProducto);
  const cantidadEntera = Number(cantidad);
  const stockResultante =
    Number.isInteger(cantidadEntera) && cantidadEntera > 0
      ? producto.stock + cantidadEntera
      : producto.stock;

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (guardando) return;
    setError(null);

    if (!Number.isInteger(cantidadEntera) || cantidadEntera <= 0) {
      setError('La cantidad a ingresar debe ser un número entero mayor que 0.');
      return;
    }

    setGuardando(true);
    try {
      await onSubmit(producto.id, cantidadEntera, nota.trim());
      setCantidad('1');
      setNota('');
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo registrar la entrada de stock.'
      );
    } finally {
      setGuardando(false);
    }
  };

  return createPortal(
    <div
      className="ui-modal-portal"
      onMouseDown={(e) => {
        if (!guardando && e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className="ui-modal-portal__backdrop"
        onClick={() => !guardando && onClose()}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="entrada-stock-titulo"
        className="ui-modal-card max-w-md"
      >
        <div className="px-6 py-4 bg-surface-container-low border-b border-surface-container flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-brand-green-50 text-brand-green-action border border-brand-green-dark/20 flex items-center justify-center">
              <span className="material-symbols-outlined text-[20px]">
                add_box
              </span>
            </div>
            <div>
              <h3
                id="entrada-stock-titulo"
                className="font-headline-sm text-headline-sm text-brand-black font-bold"
              >
                Entrada de stock (+N)
              </h3>
              <p className="font-body-sm text-body-sm text-on-surface-variant">
                {producto.nombreProducto} ({producto.tipoProductoTexto})
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={guardando}
            onClick={onClose}
            aria-label="Cerrar modal"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-outline hover:bg-surface-container"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        <form onSubmit={handleFormSubmit} className="p-4 sm:p-6 flex flex-col gap-4 flex-1 overflow-y-auto min-h-0">
          {error && (
            <div
              role="alert"
              className="rounded-lg bg-error-container/70 text-on-error-container px-3.5 py-2.5 font-body-sm text-body-sm flex items-center gap-2"
            >
              <span className="material-symbols-outlined text-[18px] text-error shrink-0">
                error
              </span>
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 rounded-lg bg-surface-container-low p-3 text-center">
            <div>
              <span className="font-label-caps text-label-caps uppercase text-outline block">
                Stock actual
              </span>
              <span className="font-stat-lg text-headline-md text-on-surface font-code-mono">
                {producto.stock} {unidad}
              </span>
            </div>
            <div>
              <span className="font-label-caps text-label-caps uppercase text-outline block">
                Stock después
              </span>
              <span className="font-stat-lg text-headline-md text-emerald-700 font-code-mono">
                {stockResultante} {unidad}
              </span>
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="font-label-caps text-label-caps text-on-surface-variant uppercase font-semibold">
              Cantidad a ingresar (+N {unidad}){' '}
              <span className="text-error">*</span>
            </label>
            <input
              type="number"
              min={1}
              step={1}
              required
              value={cantidad}
              onChange={(e) => setCantidad(e.target.value)}
              className="w-full h-10 px-3.5 bg-surface-container-lowest rounded-lg font-code-mono text-code-mono text-on-surface border border-surface-container-highest focus:border-primary focus:outline-none"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="font-label-caps text-label-caps text-on-surface-variant uppercase font-semibold">
              Nota / Observación
            </label>
            <input
              type="text"
              value={nota}
              onChange={(e) => setNota(e.target.value)}
              placeholder="Ej: Compra de lote TI / ingreso de inventario"
              className="w-full h-10 px-3.5 bg-surface-container-lowest rounded-lg font-body-base text-body-base text-on-surface border border-surface-container-highest focus:border-primary focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-surface-container">
            <button
              type="button"
              disabled={guardando}
              onClick={onClose}
              className="h-10 px-4 rounded-lg bg-surface-container text-brand-black hover:bg-surface-container-high border border-outline-variant/30 font-title-sm text-title-sm transition-colors focus:outline-none focus:ring-2 focus:ring-brand-green-dark"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={guardando}
              className="h-10 px-5 rounded-lg bg-brand-green text-brand-black hover:bg-brand-green-dark border border-brand-green-dark/30 font-title-sm text-title-sm font-bold shadow-sm transition-all focus:outline-none focus:ring-2 focus:ring-brand-green-dark focus:ring-offset-2 disabled:opacity-60"
            >
              {guardando ? 'Registrando...' : 'Registrar entrada'}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}

/* ========================================================================== */
/* 3. MODAL: AJUSTAR STOCK (NOTA OBLIGATORIA)                                 */
/* ========================================================================== */
interface AjustarStockModalProps {
  producto: ProductoStock | null;
  onClose: () => void;
  onSubmit: (
    productoId: string,
    nuevoStock: number,
    nota: string
  ) => Promise<void>;
}

export function AjustarStockModal({
  producto,
  onClose,
  onSubmit,
}: AjustarStockModalProps) {
  const [nuevoStock, setNuevoStock] = useState(() =>
    producto ? String(producto.stock) : '0'
  );
  const [nota, setNota] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!producto || typeof document === 'undefined') return null;

  const unidad = unidadTipoProducto(producto.tipoProducto);
  const stockEntero = Number(nuevoStock);

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (guardando) return;
    setError(null);

    if (!Number.isInteger(stockEntero) || stockEntero < 0) {
      setError('El nuevo stock debe ser un número entero mayor o igual a 0.');
      return;
    }
    if (!nota.trim()) {
      setError('La nota explicativa es obligatoria para ajustar el stock.');
      return;
    }

    setGuardando(true);
    try {
      await onSubmit(producto.id, stockEntero, nota.trim());
      setNota('');
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'No se pudo ajustar el stock.'
      );
    } finally {
      setGuardando(false);
    }
  };

  return createPortal(
    <div
      className="ui-modal-portal"
      onMouseDown={(e) => {
        if (!guardando && e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className="ui-modal-portal__backdrop"
        onClick={() => !guardando && onClose()}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="ajustar-stock-titulo"
        className="ui-modal-card max-w-md"
      >
        <div className="px-6 py-4 bg-surface-container-low border-b border-surface-container flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center">
              <span className="material-symbols-outlined text-[20px]">
                tune
              </span>
            </div>
            <div>
              <h3
                id="ajustar-stock-titulo"
                className="font-headline-sm text-headline-sm text-brand-black font-bold"
              >
                Ajustar stock
              </h3>
              <p className="font-body-sm text-body-sm text-on-surface-variant">
                {producto.nombreProducto} · Stock actual: {producto.stock}{' '}
                {unidad}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={guardando}
            onClick={onClose}
            aria-label="Cerrar modal"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-outline hover:bg-surface-container"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        <form onSubmit={handleFormSubmit} className="p-4 sm:p-6 flex flex-col gap-4 flex-1 overflow-y-auto min-h-0">
          {error && (
            <div
              role="alert"
              className="rounded-lg bg-error-container/70 text-on-error-container px-3.5 py-2.5 font-body-sm text-body-sm flex items-center gap-2"
            >
              <span className="material-symbols-outlined text-[18px] text-error shrink-0">
                error
              </span>
              <span>{error}</span>
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <label className="font-label-caps text-label-caps text-on-surface-variant uppercase font-semibold">
              Nuevo stock ({unidad}, entero &ge; 0){' '}
              <span className="text-error">*</span>
            </label>
            <input
              type="number"
              min={0}
              step={1}
              required
              value={nuevoStock}
              onChange={(e) => setNuevoStock(e.target.value)}
              className="w-full h-10 px-3.5 bg-surface-container-lowest rounded-lg font-code-mono text-code-mono text-on-surface border border-surface-container-highest focus:border-primary focus:outline-none"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="font-label-caps text-label-caps text-on-surface-variant uppercase font-semibold">
              Nota obligatoria (Motivo del ajuste){' '}
              <span className="text-error">*</span>
            </label>
            <textarea
              rows={3}
              required
              value={nota}
              onChange={(e) => setNota(e.target.value)}
              placeholder="Explique el motivo del conteo físico o ajuste de inventario..."
              className="w-full p-3 bg-surface-container-lowest rounded-lg font-body-base text-body-base text-on-surface border border-surface-container-highest focus:border-primary focus:outline-none resize-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-surface-container">
            <button
              type="button"
              disabled={guardando}
              onClick={onClose}
              className="h-10 px-4 rounded-lg bg-surface-container text-brand-black hover:bg-surface-container-high border border-outline-variant/30 font-title-sm text-title-sm transition-colors focus:outline-none focus:ring-2 focus:ring-brand-green-dark"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={guardando}
              className="h-10 px-5 rounded-lg bg-brand-green text-brand-black hover:bg-brand-green-dark border border-brand-green-dark/30 font-title-sm text-title-sm font-bold shadow-sm transition-all focus:outline-none focus:ring-2 focus:ring-brand-green-dark focus:ring-offset-2 disabled:opacity-60"
            >
              {guardando ? 'Aplicando ajuste...' : 'Guardar ajuste'}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}

/* ========================================================================== */
/* 4. MODAL: DETALLE E HISTORIAL DE EQUIPO SERIALIZADO (PASO 5.9)             */
/* ========================================================================== */
interface DetalleEquipoSerializadoModalProps {
  producto: ProductoStock | null;
  entregas: EntregaEquipo[];
  onClose: () => void;
  onEdit?: (producto: ProductoStock) => void;
  onAbrirFichaTecnica?: (producto: ProductoStock) => void;
}

export function DetalleEquipoSerializadoModal({
  producto,
  entregas,
  onClose,
  onEdit,
  onAbrirFichaTecnica,
}: DetalleEquipoSerializadoModalProps) {
  if (!producto || typeof document === 'undefined') return null;

  const historial = obtenerHistorialEquipoSerializado(producto, entregas);

  return createPortal(
    <div
      className="ui-modal-portal"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className="ui-modal-portal__backdrop"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="detalle-equipo-serializado-titulo"
        className="ui-modal-card max-w-2xl"
      >
        <div className="px-6 py-4 bg-surface-container-low border-b border-surface-container flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-brand-green-50 text-brand-green-action border border-brand-green-dark/20 flex items-center justify-center">
              <span className="material-symbols-outlined text-[20px]">
                devices
              </span>
            </div>
            <div>
              <h3
                id="detalle-equipo-serializado-titulo"
                className="font-headline-sm text-headline-sm text-brand-black font-bold"
              >
                {producto.nombreProducto}
              </h3>
              <p className="font-body-sm text-body-sm text-on-surface-variant">
                {producto.categoria} · {producto.tipoProductoTexto} · S/N:{' '}
                <span className="font-code-mono font-semibold text-on-surface">
                  {producto.serial || '—'}
                </span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar detalle"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-outline hover:bg-surface-container"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        <div className="p-4 sm:p-6 flex flex-col gap-5 flex-1 overflow-y-auto min-h-0">
          {/* Ficha técnica */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 rounded-lg bg-surface-container-low p-3.5 border border-surface-container">
            <div>
              <span className="font-label-caps text-label-caps uppercase text-outline block">
                Estado actual
              </span>
              <span className="font-title-sm text-body-sm font-bold text-on-surface">
                {producto.estado}
              </span>
            </div>
            <div>
              <span className="font-label-caps text-label-caps uppercase text-outline block">
                Serial
              </span>
              <span className="font-code-mono text-code-mono font-bold text-on-surface">
                {producto.serial || '—'}
              </span>
            </div>
            <div>
              <span className="font-label-caps text-label-caps uppercase text-outline block">
                Placa
              </span>
              <span className="font-code-mono text-code-mono text-on-surface">
                {producto.placa || '—'}
              </span>
            </div>
            <div>
              <span className="font-label-caps text-label-caps uppercase text-outline block">
                Procesador
              </span>
              <span className="font-body-sm text-body-sm text-on-surface">
                {producto.procesador || '—'}
              </span>
            </div>
            <div>
              <span className="font-label-caps text-label-caps uppercase text-outline block">
                RAM / Almacenamiento
              </span>
              <span className="font-body-sm text-body-sm text-on-surface">
                {[producto.ram, producto.almacenamiento].filter(Boolean).join(' · ') || '—'}
              </span>
            </div>
            <div>
              <span className="font-label-caps text-label-caps uppercase text-outline block">
                Entrega asignada
              </span>
              <span className="font-code-mono text-code-mono text-on-surface">
                {producto.entregaAsignada ? `#${producto.entregaAsignada}` : 'Ninguna'}
              </span>
            </div>
          </div>

          {/* Historial de entregas y devoluciones */}
          <div>
            <h4 className="font-title-sm text-title-sm font-bold text-brand-black mb-2.5 flex items-center gap-1.5">
              <span className="material-symbols-outlined text-[18px] text-brand-green-action">
                history
              </span>
              Historial de entregas y devoluciones ({historial.length})
            </h4>

            {historial.length === 0 ? (
              <div className="rounded-lg border border-surface-container bg-surface-container-lowest p-6 text-center font-body-sm text-body-sm text-on-surface-variant">
                Este equipo aún no registra entregas asociadas en el historial.
              </div>
            ) : (
              <div className="flex flex-col gap-2.5">
                {historial.map((reg) => (
                  <div
                    key={reg.entregaId}
                    className="rounded-lg border border-surface-container bg-surface-container-lowest p-3.5 flex flex-col gap-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-code-mono text-body-sm font-bold text-brand-black">
                          Entrega #{reg.entregaId}
                        </span>{' '}
                        <span className="font-title-sm text-body-sm font-semibold text-on-surface">
                          · {reg.responsable}
                        </span>
                        {reg.cargo && (
                          <span className="font-body-sm text-body-sm text-on-surface-variant">
                            {' '}
                            ({reg.cargo})
                          </span>
                        )}
                      </div>
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                          reg.estadoEntrega === 'Activa'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : reg.estadoEntrega === 'Devuelta parcial'
                              ? 'bg-amber-50 text-amber-800 border border-amber-200'
                              : reg.estadoEntrega === 'Devuelta'
                                ? 'bg-sky-50 text-sky-700 border border-sky-200'
                                : 'bg-rose-50 text-rose-700 border border-rose-200'
                        }`}
                      >
                        {reg.estadoEntrega}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs text-on-surface-variant pt-1 border-t border-surface-container/60">
                      <div>
                        <strong className="text-on-surface">Fecha entrega:</strong>{' '}
                        {reg.fechaEntrega || '—'}
                      </div>
                      <div>
                        <strong className="text-on-surface">Fecha devolución:</strong>{' '}
                        {reg.fechaDevolucion
                          ? formatearFechaMovimiento(reg.fechaDevolucion)
                          : 'En curso'}
                      </div>
                      <div>
                        <strong className="text-on-surface">Condición:</strong>{' '}
                        <span className="font-semibold text-on-surface">
                          {reg.condicion}
                        </span>
                      </div>
                    </div>

                    {reg.observacionesDevolucion && (
                      <div className="text-xs text-on-surface-variant bg-surface-container-low rounded px-2.5 py-1.5">
                        <strong className="text-on-surface">Notas devolución:</strong>{' '}
                        {reg.observacionesDevolucion}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-surface-container flex-wrap">
            {onAbrirFichaTecnica && (producto.placa || producto.serial) && (
              <button
                type="button"
                onClick={() => onAbrirFichaTecnica(producto)}
                className="h-10 px-4 rounded-lg bg-brand-green-50 text-brand-green-action hover:bg-brand-green/20 border border-brand-green-dark/25 font-title-sm text-title-sm font-semibold transition-colors cursor-pointer"
              >
                Ver ficha técnica
              </button>
            )}
            {onEdit && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onEdit(producto);
                }}
                className="h-10 px-4 rounded-lg bg-surface-container text-brand-black hover:bg-surface-container-high border border-outline-variant/30 font-title-sm text-title-sm transition-colors"
              >
                Editar artículo
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="h-10 px-5 rounded-lg bg-brand-green text-brand-black hover:bg-brand-green-dark border border-brand-green-dark/30 font-title-sm text-title-sm font-bold shadow-sm transition-all"
            >
              Cerrar
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
