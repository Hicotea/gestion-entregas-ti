import { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { FormEvent } from 'react';
import { ComboboxCreatable } from './ComboboxCreatable';
import { ModalShell } from './ModalShell';
import { claveComparacionTexto, normalizarEspacios } from '../data/marcas';
import {
  ESTADOS_DEVOLUCION,
  TIPOS_ELEMENTO,
  describirSeriesPrestamo,
  fechaHoyISO,
  formatearFechaPrestamo,
  type DatosDevolucionPrestamo,
  type DatosNuevoPrestamo,
  type EstadoDevolucionPrestamo,
  type PrestamoTemporal,
  type SeriesCombo,
  type TipoElementoPrestamo,
} from '../data/prestamos';
import {
  normalizarSerie,
  unidadTipoProducto,
  type ProductoStock,
} from '../data/stock';

/* ========================================================================== */
/* Utilidades visuales                                                        */
/* ========================================================================== */

const ICONO_POR_PRODUCTO: Record<ProductoStock['tipoProducto'], string> = {
  Diadema: 'headphones',
  Mouse: 'mouse',
  Teclado: 'keyboard',
  Base: 'dock',
  Combo: 'widgets',
};

const CLASE_INPUT =
  'w-full h-10 px-3.5 bg-surface-container-lowest rounded-lg font-body-base text-body-base text-on-surface placeholder:text-outline border border-surface-container-highest focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 transition-all';

const CLASE_LABEL =
  'font-label-caps text-label-caps text-on-surface-variant uppercase font-semibold';

const CLASE_BOTON_PRIMARIO =
  'h-10 px-5 rounded-lg bg-brand-green text-brand-black hover:bg-brand-green-dark border border-brand-green-dark/30 font-title-sm text-title-sm font-bold shadow-sm transition-all focus:outline-none focus:ring-2 focus:ring-brand-green-dark focus:ring-offset-2 disabled:opacity-60';

const CLASE_BOTON_SECUNDARIO =
  'h-10 px-4 rounded-lg bg-surface-container text-brand-black hover:bg-surface-container-high border border-outline-variant/30 font-title-sm text-title-sm transition-colors focus:outline-none focus:ring-2 focus:ring-brand-green-dark';

function AlertaError({ mensaje }: { mensaje: string }) {
  return (
    <div
      role="alert"
      className="rounded-lg bg-error-container/70 text-on-error-container px-3.5 py-2.5 font-body-sm text-body-sm flex items-center gap-2"
    >
      <span className="material-symbols-outlined text-[18px] text-error shrink-0">
        error
      </span>
      <span>{mensaje}</span>
    </div>
  );
}

/* ========================================================================== */
/* Selector de producto con búsqueda                                          */
/* ========================================================================== */

interface SelectorProductoProps {
  productos: ProductoStock[];
  seleccionado: ProductoStock | null;
  onSelect: (producto: ProductoStock) => void;
}

function SelectorProducto({
  productos,
  seleccionado,
  onSelect,
}: SelectorProductoProps) {
  const [abierto, setAbierto] = useState(false);
  const [busqueda, setBusqueda] = useState('');

  const opciones = useMemo(() => {
    const clave = claveComparacionTexto(busqueda);
    return productos
      .filter((producto) => producto.activo && producto.stock > 0)
      .filter((producto) => {
        if (!clave) return true;
        return claveComparacionTexto(
          [
            producto.nombreProducto,
            producto.marca,
            producto.modelo,
            producto.tipoProducto,
          ].join(' ')
        ).includes(clave);
      })
      .sort((a, b) =>
        a.nombreProducto.localeCompare(b.nombreProducto, 'es', {
          sensitivity: 'base',
        })
      );
  }, [productos, busqueda]);

  const unidad = seleccionado
    ? unidadTipoProducto(seleccionado.tipoProducto)
    : 'uds.';

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-3 bg-surface-container-low px-3 py-2.5 rounded-lg border border-surface-container-highest">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-surface-container text-primary flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[20px]">
              {seleccionado
                ? ICONO_POR_PRODUCTO[seleccionado.tipoProducto]
                : 'inventory_2'}
            </span>
          </div>
          {seleccionado ? (
            <div className="min-w-0">
              <p className="font-title-sm text-title-sm text-on-surface font-semibold truncate">
                {seleccionado.nombreProducto}
              </p>
              <p className="font-body-sm text-body-sm text-on-surface-variant">
                {seleccionado.tipoProducto} · Stock disponible:{' '}
                <strong className="font-code-mono text-code-mono">
                  {seleccionado.stock} {unidad}
                </strong>
              </p>
            </div>
          ) : (
            <span className="font-body-base text-body-base text-outline italic">
              Seleccione un producto del inventario
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => setAbierto((prev) => !prev)}
          className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-surface-container-lowest border border-outline-variant/40 text-on-surface hover:border-primary transition-colors font-title-sm text-[12px] shrink-0"
          aria-expanded={abierto}
        >
          <span className="material-symbols-outlined text-[17px]">
            {abierto ? 'expand_less' : 'search'}
          </span>
          <span>{seleccionado ? 'Cambiar' : 'Buscar'}</span>
        </button>
      </div>

      {abierto && (
        <div className="rounded-lg border border-outline-variant bg-surface-container-lowest p-2.5 flex flex-col gap-2 shadow-sm">
          <div className="relative">
            <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-outline text-[18px] pointer-events-none">
              search
            </span>
            <input
              autoFocus
              type="text"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar por producto, marca o tipo..."
              aria-label="Buscar producto del inventario"
              className="w-full h-9 pl-9 pr-3 bg-surface-container-low rounded-lg font-body-sm text-body-sm text-on-surface placeholder:text-outline focus:outline-none focus:ring-2 focus:ring-primary/20"
            />
          </div>

          <div className="max-h-60 overflow-y-auto flex flex-col gap-1">
            {opciones.map((producto) => {
              const esSeleccionado = seleccionado?.id === producto.id;
              return (
                <button
                  key={producto.id}
                  type="button"
                  onClick={() => {
                    onSelect(producto);
                    setAbierto(false);
                    setBusqueda('');
                  }}
                  className={`w-full text-left px-3 py-2 rounded-lg flex items-center justify-between gap-3 transition-colors ${
                    esSeleccionado
                      ? 'bg-brand-green-50 border border-brand-green-dark/20'
                      : 'hover:bg-surface-container-low'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="font-title-sm text-title-sm text-on-surface font-semibold truncate">
                      {producto.nombreProducto}
                    </p>
                    <p className="font-body-sm text-body-sm text-outline truncate">
                      {producto.tipoProducto}
                      {producto.marca ? ` · ${producto.marca}` : ''}
                      {producto.modelo ? ` ${producto.modelo}` : ''}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 px-2 py-0.5 rounded-full font-code-mono text-[11px] font-bold ${
                      producto.stock <= producto.stockMinimo
                        ? 'bg-amber-100 text-amber-900'
                        : 'bg-emerald-100 text-emerald-800'
                    }`}
                  >
                    {producto.stock} {unidadTipoProducto(producto.tipoProducto)}
                  </span>
                </button>
              );
            })}

            {opciones.length === 0 && (
              <p className="px-3 py-2 font-body-sm text-body-sm text-outline">
                No se encontraron productos activos con stock disponible.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/* ========================================================================== */
/* Modal: Nuevo préstamo                                                      */
/* ========================================================================== */

interface NuevoPrestamoModalProps {
  productos: ProductoStock[];
  centrosOperativos: string[];
  nombreSesion: string;
  onClose: () => void;
  onSubmit: (datos: DatosNuevoPrestamo) => Promise<void>;
}

export function NuevoPrestamoModal({
  productos,
  centrosOperativos,
  nombreSesion,
  onClose,
  onSubmit,
}: NuevoPrestamoModalProps) {
  const hoy = fechaHoyISO();

  const [colaborador, setColaborador] = useState('');
  const [cedula, setCedula] = useState('');
  const [cargo, setCargo] = useState('');
  const [centroOperativo, setCentroOperativo] = useState('');
  const [tipoElemento, setTipoElemento] =
    useState<TipoElementoPrestamo>('Periférico');
  const [producto, setProducto] = useState<ProductoStock | null>(null);
  const [elemento, setElemento] = useState('');
  const [serie, setSerie] = useState('');
  const [sinSerie, setSinSerie] = useState(false);
  const [cantidad, setCantidad] = useState('1');
  const [motivo, setMotivo] = useState('');
  const [fechaDevolucion, setFechaDevolucion] = useState('');
  const [seriesCombo, setSeriesCombo] = useState<SeriesCombo>({
    caja: '',
    teclado: '',
    mouse: '',
  });
  const [sinSerieCombo, setSinSerieCombo] = useState<
    Record<keyof SeriesCombo, boolean>
  >({
    caja: false,
    teclado: false,
    mouse: false,
  });
  const [guardando, setGuardando] = useState(false);
  const guardandoRef = useRef(false);
  const [error, setError] = useState<string | null>(null);

  const esPeriferico = tipoElemento === 'Periférico';
  const esCombo = esPeriferico && producto?.tipoProducto === 'Combo';
  const unidad = producto ? unidadTipoProducto(producto.tipoProducto) : 'uds.';
  const cantidadNumero = Number(cantidad);

  const crearCentroOperativo = async (texto: string) => {
    const limpio = normalizarEspacios(texto);
    const existente = centrosOperativos.find(
      (centro) => claveComparacionTexto(centro) === claveComparacionTexto(limpio)
    );
    return { marca: existente ?? limpio, yaExistia: Boolean(existente) };
  };

  const cambiarTipoElemento = (nuevo: TipoElementoPrestamo) => {
    setTipoElemento(nuevo);
    setError(null);
    setProducto(null);
    setCantidad('1');
    setSerie('');
    setSinSerie(false);
    setSeriesCombo({ caja: '', teclado: '', mouse: '' });
    setSinSerieCombo({ caja: false, teclado: false, mouse: false });
    if (nuevo === 'Periférico') {
      setElemento('');
    } else if (producto) {
      setElemento('');
    }
  };

  const seleccionarProducto = (nuevo: ProductoStock) => {
    setProducto(nuevo);
    setElemento(nuevo.nombreProducto);
    setCantidad('1');
    setSerie('');
    setSinSerie(false);
    setSeriesCombo({ caja: '', teclado: '', mouse: '' });
    setSinSerieCombo({ caja: false, teclado: false, mouse: false });
    setError(null);
  };

  const actualizarSerieCombo = (
    campo: keyof SeriesCombo,
    valor: string
  ) => {
    setSeriesCombo((prev) => ({ ...prev, [campo]: valor }));
  };

  const actualizarSinSerieCombo = (
    campo: keyof SeriesCombo,
    valor: boolean
  ) => {
    setSinSerieCombo((prev) => ({ ...prev, [campo]: valor }));
    if (valor) {
      setSeriesCombo((prev) => ({ ...prev, [campo]: '' }));
    }
  };

  const handleFormSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (guardandoRef.current) return;
    setError(null);

    const colaboradorLimpio = normalizarEspacios(colaborador);
    if (!colaboradorLimpio) {
      setError('El nombre del colaborador es obligatorio.');
      return;
    }
    if (!fechaDevolucion) {
      setError('La fecha de devolución prevista es obligatoria.');
      return;
    }
    if (fechaDevolucion < hoy) {
      setError('La fecha de devolución no puede ser anterior a hoy.');
      return;
    }

    let datos: DatosNuevoPrestamo;

    if (esPeriferico) {
      if (!producto) {
        setError('Seleccione el producto del inventario.');
        return;
      }

      const cantidadFinal = esCombo ? 1 : cantidadNumero;
      if (!Number.isInteger(cantidadFinal) || cantidadFinal <= 0) {
        setError('La cantidad prestada debe ser un número entero mayor que 0.');
        return;
      }
      if (cantidadFinal > producto.stock) {
        setError(
          `No puede prestar ${cantidadFinal} ${unidad}: solo hay ${producto.stock} ${unidad} disponibles de "${producto.nombreProducto}".`
        );
        return;
      }

      let seriesComboFinal: SeriesCombo | null = null;
      let serieFinal = '';

      if (esCombo) {
        const caja = sinSerieCombo.caja
          ? 'sin serie'
          : normalizarSerie(seriesCombo.caja);
        const teclado = sinSerieCombo.teclado
          ? 'sin serie'
          : normalizarSerie(seriesCombo.teclado);
        const mouse = sinSerieCombo.mouse
          ? 'sin serie'
          : normalizarSerie(seriesCombo.mouse);

        if (!caja || !teclado || !mouse) {
          setError(
            'Ingrese las tres series del combo o marque «Sin serie visible» en cada una.'
          );
          return;
        }
        seriesComboFinal = { caja, teclado, mouse };
      } else {
        serieFinal = sinSerie ? 'sin serie' : normalizarSerie(serie);
      }

      datos = {
        colaborador: colaboradorLimpio,
        cedula: normalizarEspacios(cedula),
        cargo: normalizarEspacios(cargo),
        centroOperativo: normalizarEspacios(centroOperativo),
        tipoElemento,
        productoId: producto.productoIdNumero || Number(producto.id),
        elemento: producto.nombreProducto,
        serie: serieFinal,
        seriesCombo: seriesComboFinal,
        cantidad: cantidadFinal,
        motivo: normalizarEspacios(motivo),
        fechaDevolucion,
      };
    } else {
      const elementoLimpio = normalizarEspacios(elemento);
      if (!elementoLimpio) {
        setError('El elemento prestado es obligatorio.');
        return;
      }

      datos = {
        colaborador: colaboradorLimpio,
        cedula: normalizarEspacios(cedula),
        cargo: normalizarEspacios(cargo),
        centroOperativo: normalizarEspacios(centroOperativo),
        tipoElemento,
        productoId: null,
        elemento: elementoLimpio,
        serie: sinSerie ? 'sin serie' : normalizarSerie(serie),
        seriesCombo: null,
        cantidad: 1,
        motivo: normalizarEspacios(motivo),
        fechaDevolucion,
      };
    }

    setGuardando(true);
    guardandoRef.current = true;
    try {
      await onSubmit(datos);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo registrar el préstamo.'
      );
    } finally {
      guardandoRef.current = false;
      setGuardando(false);
    }
  };

  return (
    <ModalShell
      titleId="nuevo-prestamo-titulo"
      icon="add_circle"
      title="Nuevo préstamo"
      subtitle="Registra un préstamo temporal de un elemento TIC"
      onClose={onClose}
      disableClose={guardando}
      onSubmit={handleFormSubmit}
      footer={
        <>
          <button
            type="button"
            disabled={guardando}
            onClick={onClose}
            className={CLASE_BOTON_SECUNDARIO}
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={guardando}
            className={CLASE_BOTON_PRIMARIO}
          >
            {guardando ? 'Guardando...' : 'Guardar préstamo'}
          </button>
        </>
      }
    >
      {error && <AlertaError mensaje={error} />}

          {/* Datos del colaborador */}
          <section className="flex flex-col gap-3">
            <h4 className="font-title-sm text-title-sm font-bold text-on-surface flex items-center gap-2">
              <span className="material-symbols-outlined text-[18px] text-primary">
                person
              </span>
              Datos del colaborador
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2 flex flex-col gap-1.5">
                <label htmlFor="prestamo-colaborador" className={CLASE_LABEL}>
                  Nombre del colaborador <span className="text-error">*</span>
                </label>
                <input
                  id="prestamo-colaborador"
                  type="text"
                  required
                  maxLength={255}
                  value={colaborador}
                  onChange={(e) => setColaborador(e.target.value)}
                  placeholder="Nombre completo de quien recibe el préstamo"
                  className={CLASE_INPUT}
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="prestamo-cedula" className={CLASE_LABEL}>
                  Cédula
                </label>
                <input
                  id="prestamo-cedula"
                  type="text"
                  maxLength={255}
                  value={cedula}
                  onChange={(e) => setCedula(e.target.value)}
                  placeholder="Documento de identidad"
                  className={CLASE_INPUT}
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="prestamo-cargo" className={CLASE_LABEL}>
                  Cargo
                </label>
                <input
                  id="prestamo-cargo"
                  type="text"
                  maxLength={255}
                  value={cargo}
                  onChange={(e) => setCargo(e.target.value)}
                  placeholder="Cargo del colaborador"
                  className={CLASE_INPUT}
                />
              </div>

              <div className="sm:col-span-2 flex flex-col gap-1.5">
                <label htmlFor="prestamo-centro" className={CLASE_LABEL}>
                  Centro operativo
                </label>
                <ComboboxCreatable
                  id="prestamo-centro"
                  value={centroOperativo}
                  onChange={setCentroOperativo}
                  options={centrosOperativos}
                  onCreateOption={crearCentroOperativo}
                  buscarExistente={() => null}
                  placeholder="Buscar o escribir el centro operativo..."
                  ariaLabel="Centro operativo del colaborador"
                  etiquetaLimpiar="Limpiar centro operativo"
                  etiquetaMostrar="Mostrar centros operativos"
                  textoVacio="No hay centros registrados. Escriba para agregar uno."
                />
              </div>
            </div>
          </section>

          {/* Elemento prestado */}
          <section className="flex flex-col gap-3 pt-4 border-t border-surface-container">
            <h4 className="font-title-sm text-title-sm font-bold text-on-surface flex items-center gap-2">
              <span className="material-symbols-outlined text-[18px] text-primary">
                inventory_2
              </span>
              Elemento prestado
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="prestamo-tipo" className={CLASE_LABEL}>
                  Tipo de elemento <span className="text-error">*</span>
                </label>
                <select
                  id="prestamo-tipo"
                  value={tipoElemento}
                  onChange={(e) =>
                    cambiarTipoElemento(
                      e.target.value as TipoElementoPrestamo
                    )
                  }
                  className={CLASE_INPUT}
                >
                  {TIPOS_ELEMENTO.map((tipo) => (
                    <option key={tipo} value={tipo}>
                      {tipo}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="prestamo-fecha" className={CLASE_LABEL}>
                  Devolución prevista <span className="text-error">*</span>
                </label>
                <input
                  id="prestamo-fecha"
                  type="date"
                  required
                  min={hoy}
                  value={fechaDevolucion}
                  onChange={(e) => setFechaDevolucion(e.target.value)}
                  className={CLASE_INPUT}
                />
              </div>
            </div>

            {esPeriferico ? (
              <>
                <div className="flex flex-col gap-1.5">
                  <span className={CLASE_LABEL}>
                    Producto del inventario <span className="text-error">*</span>
                  </span>
                  <SelectorProducto
                    productos={productos}
                    seleccionado={producto}
                    onSelect={seleccionarProducto}
                  />
                </div>

                {producto && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="prestamo-cantidad" className={CLASE_LABEL}>
                        Cantidad ({unidad}) <span className="text-error">*</span>
                      </label>
                      <input
                        id="prestamo-cantidad"
                        type="number"
                        min={1}
                        max={esCombo ? 1 : producto.stock}
                        step={1}
                        required
                        disabled={esCombo}
                        value={esCombo ? '1' : cantidad}
                        onChange={(e) => setCantidad(e.target.value)}
                        className={`${CLASE_INPUT} font-code-mono text-code-mono disabled:opacity-60`}
                      />
                      <p className="font-body-sm text-body-sm text-on-surface-variant">
                        Disponible:{' '}
                        <strong className="font-code-mono text-code-mono">
                          {producto.stock} {unidad}
                        </strong>
                        {esCombo
                          ? ' · Un combo se presta como una sola caja.'
                          : ''}
                      </p>
                    </div>

                    {!esCombo && (
                      <div className="flex flex-col gap-1.5">
                        <label
                          htmlFor="prestamo-serie"
                          className={CLASE_LABEL}
                        >
                          Serie
                        </label>
                        <input
                          id="prestamo-serie"
                          type="text"
                          maxLength={255}
                          value={sinSerie ? '' : serie}
                          disabled={sinSerie}
                          onChange={(e) => setSerie(e.target.value.toUpperCase())}
                          onBlur={() => setSerie(normalizarSerie(serie))}
                          placeholder={
                            sinSerie
                              ? 'Se guardará «sin serie»'
                              : 'Serie visible del elemento'
                          }
                          className={`${CLASE_INPUT} font-code-mono text-code-mono uppercase font-semibold disabled:opacity-60`}
                        />
                        <label className="inline-flex items-center gap-2 font-body-sm text-body-sm text-on-surface-variant cursor-pointer w-fit">
                          <input
                            type="checkbox"
                            checked={sinSerie}
                            onChange={(e) => {
                              setSinSerie(e.target.checked);
                              if (e.target.checked) setSerie('');
                            }}
                            className="h-4 w-4"
                          />
                          <span>Sin serie visible</span>
                        </label>
                      </div>
                    )}
                  </div>
                )}

                {esCombo && (
                  <div className="flex flex-col gap-3 rounded-lg bg-surface-container-low border border-surface-container p-3.5">
                    <span className={CLASE_LABEL}>
                      Series del combo (3 series distintas)
                    </span>
                    <div className="grid grid-cols-1 gap-3">
                      {(
                        [
                          {
                            campo: 'caja' as const,
                            etiqueta: 'Serie de la caja',
                            icono: 'inventory_2',
                            placeholder: 'Serie visible de la caja',
                          },
                          {
                            campo: 'teclado' as const,
                            etiqueta: 'Serie del teclado',
                            icono: 'keyboard',
                            placeholder: 'Serie visible del teclado',
                          },
                          {
                            campo: 'mouse' as const,
                            etiqueta: 'Serie del mouse',
                            icono: 'mouse',
                            placeholder: 'Serie visible del mouse',
                          },
                        ]
                      ).map((item) => (
                        <div key={item.campo} className="flex flex-col gap-1.5">
                          <label
                            htmlFor={`prestamo-combo-${item.campo}`}
                            className={CLASE_LABEL}
                          >
                            {item.etiqueta}{' '}
                            <span className="text-error">*</span>
                          </label>
                          <div className="relative">
                            <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-outline text-[18px]">
                              {item.icono}
                            </span>
                            <input
                              id={`prestamo-combo-${item.campo}`}
                              type="text"
                              maxLength={255}
                              value={
                                sinSerieCombo[item.campo]
                                  ? ''
                                  : seriesCombo[item.campo]
                              }
                              disabled={sinSerieCombo[item.campo]}
                              onChange={(e) =>
                                actualizarSerieCombo(
                                  item.campo,
                                  e.target.value.toUpperCase()
                                )
                              }
                              onBlur={() =>
                                actualizarSerieCombo(
                                  item.campo,
                                  normalizarSerie(seriesCombo[item.campo])
                                )
                              }
                              placeholder={
                                sinSerieCombo[item.campo]
                                  ? 'Se guardará «sin serie»'
                                  : item.placeholder
                              }
                              className={`${CLASE_INPUT} pl-10 font-code-mono text-code-mono uppercase font-semibold disabled:opacity-60`}
                            />
                          </div>
                          <label className="inline-flex items-center gap-2 font-body-sm text-body-sm text-on-surface-variant cursor-pointer w-fit">
                            <input
                              type="checkbox"
                              checked={sinSerieCombo[item.campo]}
                              onChange={(e) =>
                                actualizarSinSerieCombo(
                                  item.campo,
                                  e.target.checked
                                )
                              }
                              className="h-4 w-4"
                            />
                            <span>Sin serie visible</span>
                          </label>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2 flex flex-col gap-1.5">
                  <label htmlFor="prestamo-elemento" className={CLASE_LABEL}>
                    Elemento <span className="text-error">*</span>
                  </label>
                  <input
                    id="prestamo-elemento"
                    type="text"
                    required
                    maxLength={255}
                    value={elemento}
                    onChange={(e) => setElemento(e.target.value)}
                    placeholder="Ej: Portátil Dell Latitude 5420, diadema Jabra..."
                    className={CLASE_INPUT}
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label htmlFor="prestamo-serie-libre" className={CLASE_LABEL}>
                    Serie
                  </label>
                  <input
                    id="prestamo-serie-libre"
                    type="text"
                    maxLength={255}
                    value={sinSerie ? '' : serie}
                    disabled={sinSerie}
                    onChange={(e) => setSerie(e.target.value.toUpperCase())}
                    onBlur={() => setSerie(normalizarSerie(serie))}
                    placeholder={
                      sinSerie
                        ? 'Se guardará «sin serie»'
                        : 'Serie o identificación del elemento'
                    }
                    className={`${CLASE_INPUT} font-code-mono text-code-mono uppercase font-semibold disabled:opacity-60`}
                  />
                  <label className="inline-flex items-center gap-2 font-body-sm text-body-sm text-on-surface-variant cursor-pointer w-fit">
                    <input
                      type="checkbox"
                      checked={sinSerie}
                      onChange={(e) => {
                        setSinSerie(e.target.checked);
                        if (e.target.checked) setSerie('');
                      }}
                      className="h-4 w-4"
                    />
                    <span>Sin serie visible</span>
                  </label>
                </div>

                <div className="flex flex-col gap-1.5">
                  <span className={CLASE_LABEL}>Cantidad</span>
                  <div className="h-10 px-3.5 flex items-center rounded-lg bg-surface-container-low border border-surface-container text-on-surface font-code-mono text-code-mono">
                    1 unidad
                  </div>
                </div>
              </div>
            )}

            <div className="flex flex-col gap-1.5">
              <label htmlFor="prestamo-motivo" className={CLASE_LABEL}>
                Motivo / Observaciones
              </label>
              <textarea
                id="prestamo-motivo"
                rows={2}
                maxLength={255}
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
                placeholder="Motivo del préstamo o detalle adicional..."
                className="w-full p-3 bg-surface-container-lowest rounded-lg font-body-base text-body-base text-on-surface placeholder:text-outline border border-surface-container-highest focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 transition-all resize-none"
              />
            </div>
          </section>

          {/* Fechas y responsable */}
          <section className="flex flex-col gap-3 pt-4 border-t border-surface-container">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="rounded-lg bg-surface-container-low border border-surface-container p-3">
                <p className="font-label-caps text-label-caps text-outline uppercase">
                  Fecha del préstamo
                </p>
                <p className="font-title-sm text-title-sm text-on-surface font-semibold mt-0.5">
                  {formatearFechaPrestamo(hoy)} (hoy)
                </p>
              </div>
              <div className="rounded-lg bg-surface-container-low border border-surface-container p-3">
                <p className="font-label-caps text-label-caps text-outline uppercase">
                  Registrado por
                </p>
                <p className="font-title-sm text-title-sm text-on-surface font-semibold mt-0.5 truncate">
                  {nombreSesion || 'Usuario de la sesión'}
                </p>
              </div>
            </div>
            <p className="font-body-sm text-body-sm text-on-surface-variant flex items-center gap-1.5">
              <span className="material-symbols-outlined text-[16px] text-primary">
                info
              </span>
              El estado inicial será «Prestado». Si el producto tiene stock, se
              descontará automáticamente al guardar.
            </p>
          </section>
    </ModalShell>
  );
}

/* ========================================================================== */
/* Modal: Registrar devolución                                                */
/* ========================================================================== */

interface DevolucionPrestamoModalProps {
  prestamo: PrestamoTemporal;
  nombreSesion: string;
  onClose: () => void;
  onSubmit: (datos: DatosDevolucionPrestamo) => Promise<void>;
}

export function DevolucionPrestamoModal({
  prestamo,
  nombreSesion,
  onClose,
  onSubmit,
}: DevolucionPrestamoModalProps) {
  const [estado, setEstado] = useState<EstadoDevolucionPrestamo>('Devuelto');
  const [observaciones, setObservaciones] = useState('');
  const [guardando, setGuardando] = useState(false);
  const guardandoRef = useRef(false);
  const [error, setError] = useState<string | null>(null);

  const handleFormSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (guardandoRef.current) return;
    setError(null);

    if (estado === 'Devuelto con novedad' && !observaciones.trim()) {
      setError('Describa la novedad encontrada al recibir el elemento.');
      return;
    }

    setGuardando(true);
    guardandoRef.current = true;
    try {
      await onSubmit({
        estado,
        observaciones: normalizarEspacios(observaciones),
      });
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo registrar la devolución.'
      );
    } finally {
      guardandoRef.current = false;
      setGuardando(false);
    }
  };

  if (typeof document === 'undefined') return null;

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
        aria-labelledby="devolucion-prestamo-titulo"
        className="ui-modal-card max-w-lg"
      >
        <div className="px-6 py-4 bg-surface-container-low border-b border-surface-container flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center justify-center">
              <span className="material-symbols-outlined text-[20px]">
                keyboard_return
              </span>
            </div>
            <div>
              <h3
                id="devolucion-prestamo-titulo"
                className="font-headline-sm text-headline-sm text-brand-black font-bold"
              >
                Registrar devolución
              </h3>
              <p className="font-body-sm text-body-sm text-on-surface-variant">
                {prestamo.codigo} · {prestamo.colaborador}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={guardando}
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-outline hover:bg-surface-container"
            aria-label="Cerrar"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        <form onSubmit={handleFormSubmit} className="p-4 sm:p-6 flex flex-col gap-4 flex-1 overflow-y-auto min-h-0">
          {error && <AlertaError mensaje={error} />}

          <div className="rounded-lg bg-surface-container-low border border-surface-container p-3.5 flex flex-col gap-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2 py-0.5 rounded bg-surface-container font-code-mono text-code-mono font-bold text-on-surface">
                {prestamo.codigo}
              </span>
              <span className="font-title-sm text-title-sm text-on-surface font-semibold">
                {prestamo.elemento}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-secondary-container text-on-secondary-fixed font-label-caps text-label-caps font-semibold">
                {prestamo.tipoElemento}
              </span>
            </div>
            <p className="font-code-mono text-code-mono text-on-surface-variant break-words">
              {describirSeriesPrestamo(prestamo)}
            </p>
            <p className="font-body-sm text-body-sm text-on-surface-variant">
              Devolución prevista:{' '}
              <strong>
                {formatearFechaPrestamo(prestamo.fechaDevolucion)}
              </strong>
              {prestamo.cantidad > 1 ? ` · Cantidad: ${prestamo.cantidad}` : ''}
            </p>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="devolucion-estado" className={CLASE_LABEL}>
              Estado de la devolución <span className="text-error">*</span>
            </label>
            <select
              id="devolucion-estado"
              value={estado}
              onChange={(e) =>
                setEstado(e.target.value as EstadoDevolucionPrestamo)
              }
              className={CLASE_INPUT}
            >
              {ESTADOS_DEVOLUCION.map((opcion) => (
                <option key={opcion} value={opcion}>
                  {opcion}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="devolucion-observaciones" className={CLASE_LABEL}>
              Observaciones{' '}
              {estado === 'Devuelto con novedad' ? (
                <span className="text-error">*</span>
              ) : null}
            </label>
            <textarea
              id="devolucion-observaciones"
              rows={3}
              maxLength={255}
              value={observaciones}
              onChange={(e) => setObservaciones(e.target.value)}
              placeholder={
                estado === 'Devuelto con novedad'
                  ? 'Describa la novedad: rayones, pieza faltante, daño...'
                  : 'Observaciones opcionales de la recepción...'
              }
              className="w-full p-3 bg-surface-container-lowest rounded-lg font-body-base text-body-base text-on-surface placeholder:text-outline border border-surface-container-highest focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 transition-all resize-none"
            />
          </div>

          <div className="rounded-lg bg-surface-container-low border border-surface-container p-3 flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px] text-primary">
              badge
            </span>
            <p className="font-body-sm text-body-sm text-on-surface-variant">
              Recibido por:{' '}
              <strong className="text-on-surface">
                {nombreSesion || 'Usuario de la sesión'}
              </strong>
            </p>
          </div>

          <p className="font-body-sm text-body-sm text-on-surface-variant flex items-center gap-1.5">
            <span className="material-symbols-outlined text-[16px] text-primary">
              info
            </span>
            Si el préstamo tiene un producto asociado, la cantidad se devolverá
            al stock automáticamente.
          </p>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-surface-container">
            <button
              type="button"
              disabled={guardando}
              onClick={onClose}
              className={CLASE_BOTON_SECUNDARIO}
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={guardando}
              className={CLASE_BOTON_PRIMARIO}
            >
              {guardando ? 'Registrando...' : 'Registrar devolución'}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
