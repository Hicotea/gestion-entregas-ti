import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { usePermisos } from '../auth/usePermisos';
import { ImportarEquipos } from '../components/ImportarEquipos';
import {
  AjustarStockModal,
  ArticuloInventarioModal,
  DetalleEquipoSerializadoModal,
  EntradaStockModal,
} from '../components/PeripheralModal';
import {
  Ajustar,
  cambiarEstadoActivoProducto,
  Entrada,
  esSinSerie,
  formatearFechaMovimiento,
  listarMovimientosPorSerie,
  normalizarSerie,
  sonCategoriasIguales,
  sonEstadosIguales,
  unidadTipoProducto,
  type MovimientoStock,
  type ProductoStock,
  type TipoProducto,
} from '../data/stock';
import type {
  CategoriaInventario,
  EntregaEquipo,
  FichaTecnicaTarget,
  ScreenId,
} from '../data/types';
import {
  exportarInventario,
  generarPlantilla,
} from '../services/inventarioExcelService';
import {
  guardarArticuloInventario,
  migrarRegistrosVacios,
  type DatosGuardarInventario,
} from '../services/inventarioService';

interface InventarioPerifericosPageProps {
  productos: ProductoStock[];
  entregas?: EntregaEquipo[];
  globalSearch: string;
  advertenciaParcial?: string | null;
  onNavigate: (screen: ScreenId) => void;
  onAbrirFichaTecnica?: (target: FichaTecnicaTarget) => void;
  onRefresh: () => Promise<void>;
  onTriggerToast: (title: string, desc: string, icon?: string) => void;
}

type FiltroCategoria = 'Todos' | CategoriaInventario;
type FiltroEstadoStock = '' | 'disponible' | 'bajo' | 'agotado';
type FiltroActivo = 'activos' | 'inactivos' | 'todos';

const ICONO_POR_TIPO: Record<TipoProducto, string> = {
  Diadema: 'headphones',
  Mouse: 'mouse',
  Teclado: 'keyboard',
  Base: 'dock',
  Combo: 'widgets',
};

const ICONO_POR_CATEGORIA: Record<string, string> = {
  'Equipo de Cómputo': 'laptop_windows',
  'Equipo de cómputo': 'laptop_windows',
  Periférico: 'mouse',
  Red: 'router',
  Otro: 'devices_other',
};

function iconoItemInventario(item: ProductoStock): string {
  if (sonCategoriasIguales(item.categoria, 'Periférico')) {
    return ICONO_POR_TIPO[item.tipoProducto] || 'devices_other';
  }
  if (sonCategoriasIguales(item.categoria, 'Equipo de Cómputo')) {
    return 'laptop_windows';
  }
  return ICONO_POR_CATEGORIA[item.categoria] || 'devices_other';
}

export function InventarioPerifericosPage({
  productos,
  entregas = [],
  globalSearch,
  advertenciaParcial,
  onNavigate,
  onAbrirFichaTecnica,
  onRefresh,
  onTriggerToast,
}: InventarioPerifericosPageProps) {
  const permisos = usePermisos();

  const [categoriaFiltro, setCategoriaFiltro] =
    useState<FiltroCategoria>('Todos');
  const [estadoFiltro, setEstadoFiltro] = useState<FiltroEstadoStock>('');
  const [activoFiltro, setActivoFiltro] = useState<FiltroActivo>('activos');
  const [searchQuery, setSearchQuery] = useState('');
  const [migrando, setMigrando] = useState(false);

  // Búsqueda por serie (consulta en Relacion_Entregas solo esa serie)
  const [serieQuery, setSerieQuery] = useState('');
  const [serieBuscada, setSerieBuscada] = useState('');
  const [serieMovimientos, setSerieMovimientos] = useState<MovimientoStock[]>([]);
  const [buscandoSerie, setBuscandoSerie] = useState(false);
  const [errorSerie, setErrorSerie] = useState<string | null>(null);

  // Modales de operaciones
  const [modalArticuloAbierto, setModalArticuloAbierto] = useState(false);
  const [modalImportarAbierto, setModalImportarAbierto] = useState(false);
  const [productoEditar, setProductoEditar] = useState<ProductoStock | null>(
    null
  );
  const [productoDetalleSerial, setProductoDetalleSerial] =
    useState<ProductoStock | null>(null);
  const [productoEntrada, setProductoEntrada] = useState<ProductoStock | null>(
    null
  );
  const [productoAjuste, setProductoAjuste] = useState<ProductoStock | null>(
    null
  );

  // Estado de exportación Excel (PASO 1 y PASO 7)
  const [menuExportarAbierto, setMenuExportarAbierto] = useState(false);
  const [exportando, setExportando] = useState(false);
  const [errorExportacion, setErrorExportacion] = useState<string | null>(null);
  const menuExportarRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuExportarAbierto) return;
    const handleClickOutside = (ev: MouseEvent) => {
      if (
        menuExportarRef.current &&
        !menuExportarRef.current.contains(ev.target as Node)
      ) {
        setMenuExportarAbierto(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [menuExportarAbierto]);

  const effectiveSearch = (searchQuery || globalSearch).trim().toLowerCase();

  const registrosSinMigrar = useMemo(
    () => productos.filter((p) => p.sinMigrar),
    [productos]
  );

  const productosMapa = useMemo(() => {
    const mapa = new Map<number, ProductoStock>();
    for (const p of productos) {
      if (p.productoIdNumero) {
        mapa.set(p.productoIdNumero, p);
      }
      const numId = Number(p.id);
      if (Number.isFinite(numId)) {
        mapa.set(numId, p);
      }
    }
    return mapa;
  }, [productos]);

  const productosSegunActivo = useMemo(() => {
    if (activoFiltro === 'activos') {
      return productos.filter((p) => p.activo);
    }
    if (activoFiltro === 'inactivos') {
      return productos.filter((p) => !p.activo);
    }
    return productos;
  }, [productos, activoFiltro]);

  const productosFiltrados = useMemo(() => {
    return productosSegunActivo.filter((item) => {
      if (
        categoriaFiltro !== 'Todos' &&
        !sonCategoriasIguales(item.categoria, categoriaFiltro)
      ) {
        return false;
      }
      if (estadoFiltro && item.estadoStock !== estadoFiltro) {
        return false;
      }
      if (effectiveSearch) {
        const haystack = [
          item.nombreProducto,
          item.titulo,
          item.marca,
          item.modelo,
          item.serial,
          item.placa,
          item.tipoProductoTexto,
          item.categoria,
          item.procesador,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(effectiveSearch)) {
          return false;
        }
      }
      return true;
    });
  }, [productosSegunActivo, categoriaFiltro, estadoFiltro, effectiveSearch]);

  const gruposVisuales = useMemo(() => {
    const mapa = new Map<
      string,
      {
        clave: string;
        titulo: string;
        icono: string;
        unidad: string;
        items: ProductoStock[];
      }
    >();

    for (const item of productosFiltrados) {
      const clave = `${item.categoria}__${item.tipoProductoTexto}`;
      const existente = mapa.get(clave);
      if (existente) {
        existente.items.push(item);
      } else {
        mapa.set(clave, {
          clave,
          titulo: `${item.categoria} · ${item.tipoProductoTexto}`,
          icono: iconoItemInventario(item),
          unidad:
            item.categoria === 'Periférico' && item.tipoProducto === 'Combo'
              ? 'cajas'
              : 'uds.',
          items: [item],
        });
      }
    }

    return Array.from(mapa.values());
  }, [productosFiltrados]);

  // Métricas reales desde Inventario_Stock (sobre productos activos)
  const productosActivos = useMemo(
    () => productos.filter((p) => p.activo),
    [productos]
  );
  const totalProductosActivos = productosActivos.length;
  const totalExistencias = productosActivos.reduce(
    (acc, item) => acc + item.stock,
    0
  );
  // PASO 2.5: Alertas de stock mínimo solo para los artículos por cantidad
  const totalStockBajo = productosActivos.filter(
    (item) => !item.controlPorSerial && item.estadoStock === 'bajo'
  ).length;
  const totalAgotados = productosActivos.filter(
    (item) => item.estadoStock === 'agotado'
  ).length;

  const tabs: {
    id: FiltroCategoria;
    label: string;
    icon: string;
    count: number;
  }[] = [
    {
      id: 'Todos',
      label: 'Todos',
      icon: 'select_all',
      count: productosSegunActivo.length,
    },
    {
      id: 'Equipo de Cómputo',
      label: 'Equipos de cómputo',
      icon: 'laptop_windows',
      count: productosSegunActivo.filter((p) =>
        sonCategoriasIguales(p.categoria, 'Equipo de Cómputo')
      ).length,
    },
    {
      id: 'Periférico',
      label: 'Periféricos',
      icon: 'mouse',
      count: productosSegunActivo.filter((p) =>
        sonCategoriasIguales(p.categoria, 'Periférico')
      ).length,
    },
    {
      id: 'Red',
      label: 'Red',
      icon: 'router',
      count: productosSegunActivo.filter((p) =>
        sonCategoriasIguales(p.categoria, 'Red')
      ).length,
    },
    {
      id: 'Otro',
      label: 'Otro',
      icon: 'devices_other',
      count: productosSegunActivo.filter((p) =>
        sonCategoriasIguales(p.categoria, 'Otro')
      ).length,
    },
  ];

  const handleGuardarArticulo = async (
    datos: DatosGuardarInventario,
    editarId?: string
  ) => {
    const producto = await guardarArticuloInventario(datos, editarId);
    await onRefresh();
    onTriggerToast(
      editarId ? 'Artículo actualizado' : 'Artículo creado',
      `"${producto.nombreProducto}" (${producto.categoria}${
        producto.controlPorSerial ? ` · S/N: ${producto.serial}` : ''
      }) guardado correctamente.`,
      'check_circle'
    );
  };

  const handleEjecutarMigracion = async () => {
    if (migrando || registrosSinMigrar.length === 0) return;
    const confirmar = window.confirm(
      `Se actualizarán de forma segura ${registrosSinMigrar.length} registro(s) que tienen Categoría o Estado vacíos en Inventario_Stock con:\n\n• Categoría = "Periférico"\n• ControlPorSerial = No\n• Estado = "Disponible"\n\n¿Desea ejecutar esta migración ahora?`
    );
    if (!confirmar) return;

    setMigrando(true);
    try {
      const res = await migrarRegistrosVacios();
      await onRefresh();
      onTriggerToast(
        'Migración completada',
        `Se actualizaron ${res.migrados} registro(s) como Periférico / Disponible.${
          res.errores.length > 0
            ? ` No se pudieron migrar: ${res.errores.join(', ')}.`
            : ''
        }`,
        'check_circle'
      );
    } catch (err) {
      onTriggerToast(
        'Error en la migración',
        err instanceof Error
          ? err.message
          : 'No se pudo completar la migración de registros vacíos.',
        'error'
      );
    } finally {
      setMigrando(false);
    }
  };

  const handleEntradaStock = async (
    productoId: string,
    cantidad: number,
    nota: string
  ) => {
    const { producto } = await Entrada(productoId, cantidad, nota);
    await onRefresh();
    const unidad = unidadTipoProducto(producto.tipoProducto);
    onTriggerToast(
      'Entrada de stock registrada',
      `Se sumaron +${cantidad} ${unidad} a "${producto.nombreProducto}". Stock actual: ${producto.stock} ${unidad}.`,
      'add_box'
    );
  };

  const handleAjustarStock = async (
    productoId: string,
    nuevoStock: number,
    nota: string
  ) => {
    const { producto } = await Ajustar(productoId, nuevoStock, nota);
    await onRefresh();
    const unidad = unidadTipoProducto(producto.tipoProducto);
    onTriggerToast(
      'Stock ajustado',
      `El stock de "${producto.nombreProducto}" quedó en ${producto.stock} ${unidad}.`,
      'tune'
    );
  };

  const handleCambiarActivo = async (prod: ProductoStock) => {
    const nuevoEstado = !prod.activo;
    const confirmar = window.confirm(
      nuevoEstado
        ? `¿Desea reactivar el artículo "${prod.nombreProducto}" (Activo = Sí)?`
        : `¿Desea desactivar el artículo "${prod.nombreProducto}" (Activo = No)? No se borrará su historial.`
    );
    if (!confirmar) return;

    try {
      await cambiarEstadoActivoProducto(prod.id, nuevoEstado);
      await onRefresh();
      onTriggerToast(
        nuevoEstado ? 'Artículo reactivado' : 'Artículo desactivado',
        `"${prod.nombreProducto}" ahora tiene Activo = ${nuevoEstado ? 'Sí' : 'No'}.`,
        nuevoEstado ? 'check_circle' : 'block'
      );
    } catch (err) {
      onTriggerToast(
        'No se pudo cambiar el estado',
        err instanceof Error
          ? err.message
          : 'Error al actualizar el artículo en Inventario_Stock.',
        'error'
      );
    }
  };

  const nombreProductoPorId = (productoId: number): string => {
    const prod = productosMapa.get(productoId);
    return prod ? prod.nombreProducto : `Artículo #${productoId}`;
  };

  const identificarRolSerie = (
    mov: MovimientoStock,
    serie: string
  ): string | null => {
    const sNorm = normalizarSerie(serie);
    const esCombo =
      productosMapa.get(mov.productoId)?.tipoProducto === 'Combo' ||
      Boolean(mov.serieTeclado || mov.serieMouse);
    if (!esCombo) return null;
    if (sNorm && normalizarSerie(mov.serie) === sNorm) return 'Serie de la caja';
    if (sNorm && normalizarSerie(mov.serieTeclado ?? '') === sNorm)
      return 'Serie del teclado';
    if (sNorm && normalizarSerie(mov.serieMouse ?? '') === sNorm)
      return 'Serie del mouse';
    return 'Serie de combo';
  };

  const buscarPorSerie = async () => {
    const serie = normalizarSerie(serieQuery);
    setErrorSerie(null);
    if (!serie) {
      setErrorSerie('Escriba la serie que desea buscar.');
      return;
    }
    if (esSinSerie(serie)) {
      setErrorSerie('«sin serie» no identifica un equipo; escriba una serie real.');
      return;
    }
    setBuscandoSerie(true);
    try {
      const movimientos = await listarMovimientosPorSerie(serie);
      setSerieBuscada(serie);
      setSerieMovimientos(movimientos);
    } catch (err) {
      setSerieBuscada('');
      setSerieMovimientos([]);
      setErrorSerie(
        err instanceof Error ? err.message : 'No se pudo consultar la serie.'
      );
    } finally {
      setBuscandoSerie(false);
    }
  };

  const ultimoMovimientoSerie = serieMovimientos[0];

  const handleExportar = async (modo: 'vista_actual' | 'todo') => {
    if (exportando) return;
    setMenuExportarAbierto(false);
    setErrorExportacion(null);

    if (modo === 'vista_actual' && productosFiltrados.length === 0) {
      setErrorExportacion('No hay artículos para exportar');
      onTriggerToast(
        'Sin artículos',
        'No hay artículos para exportar',
        'warning'
      );
      return;
    }

    setExportando(true);
    try {
      await exportarInventario({
        modo,
        productosVistaActual: productosFiltrados,
        entregasCargadas: entregas,
        categoriaFiltro,
        busquedaTexto: searchQuery || globalSearch,
        estadoStockFiltro: estadoFiltro,
        activoFiltro,
      });
      onTriggerToast(
        'Inventario exportado',
        modo === 'todo'
          ? 'Se descargó el archivo Excel con todo el inventario.'
          : 'Se descargó el archivo Excel con la vista actual.',
        'download_done'
      );
    } catch (err) {
      const msg =
        err instanceof Error && err.message.trim()
          ? err.message.trim()
          : 'No se pudo exportar el inventario en Excel.';
      setErrorExportacion(msg);
      onTriggerToast('Error al exportar', msg, 'error');
    } finally {
      setExportando(false);
    }
  };

  return (
    <div className="flex flex-col w-full pb-margin-desktop">
      {/* Breadcrumbs */}
      <div className="pt-space-lg pb-space-md">
        <div className="flex flex-wrap items-center justify-between gap-space-md">
          <div className="flex items-center gap-space-xs font-body-sm text-body-sm text-outline">
            <button
              type="button"
              onClick={() => onNavigate('relacion-de-entregas')}
              className="hover:text-on-surface transition-colors cursor-pointer"
            >
              Relación de Entregas
            </button>
            <span className="text-outline-variant font-code-mono">/</span>
            <span className="text-on-surface font-title-sm text-title-sm">
              Inventario
            </span>
          </div>
        </div>
      </div>

      {/* Header & Primary CTAs */}
      <div className="pb-space-xl">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-space-lg">
          <div className="max-w-3xl">
            <h1 className="font-display-lg text-display-lg text-brand-black tracking-tight font-bold">
              Inventario
            </h1>
            <p className="font-body-base text-body-base text-on-surface-variant mt-1">
              Gestión de equipos de cómputo, periféricos, red y otros artículos con control por serial o cantidad.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-space-sm shrink-0">
            {/* "Descargar plantilla" e "Importar Excel": visibles SIEMPRE para administradores TIC */}
            {permisos.gestionarProductos && (
              <>
                <button
                  type="button"
                  onClick={() => generarPlantilla()}
                  className="inline-flex items-center gap-2 px-space-md py-2 h-10 rounded-lg border border-surface-container-highest bg-surface-container-lowest text-on-surface hover:bg-surface-container font-title-sm text-title-sm font-semibold shadow-sm transition-all"
                >
                  <span className="material-symbols-outlined text-[19px] text-primary">
                    download
                  </span>
                  <span>Descargar plantilla</span>
                </button>

                <button
                  type="button"
                  onClick={() => setModalImportarAbierto(true)}
                  className="inline-flex items-center gap-2 px-space-md py-2 h-10 rounded-lg border border-surface-container-highest bg-surface-container-lowest text-on-surface hover:bg-surface-container font-title-sm text-title-sm font-semibold shadow-sm transition-all"
                >
                  <span className="material-symbols-outlined text-[19px] text-primary">
                    upload_file
                  </span>
                  <span>Importar Excel</span>
                </button>
              </>
            )}

            {/* PASO 1: "Exportar": visible para todos los usuarios con acceso al módulo, con menú */}
            <div ref={menuExportarRef} className="relative">
              <button
                type="button"
                disabled={exportando}
                onClick={() => setMenuExportarAbierto((prev) => !prev)}
                aria-expanded={menuExportarAbierto}
                aria-haspopup="menu"
                className="inline-flex items-center gap-2 px-space-md py-2 h-10 rounded-lg border border-surface-container-highest bg-surface-container-lowest text-on-surface hover:bg-surface-container font-title-sm text-title-sm font-semibold shadow-sm transition-all disabled:opacity-60"
              >
                <span
                  className={`material-symbols-outlined text-[19px] text-primary ${
                    exportando ? 'animate-spin' : ''
                  }`}
                >
                  {exportando ? 'sync' : 'ios_share'}
                </span>
                <span>{exportando ? 'Exportando…' : 'Exportar'}</span>
                <span className="material-symbols-outlined text-[18px] text-outline">
                  expand_more
                </span>
              </button>

              {menuExportarAbierto && !exportando && (
                <div
                  role="menu"
                  className="absolute right-0 mt-1.5 w-64 rounded-xl bg-surface-container-lowest border border-surface-container shadow-lg py-1.5 z-30"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => void handleExportar('vista_actual')}
                    className="w-full px-3.5 py-2.5 text-left hover:bg-surface-container-low flex items-start gap-2.5 transition-colors"
                  >
                    <span className="material-symbols-outlined text-[18px] text-primary mt-0.5">
                      filter_alt
                    </span>
                    <div>
                      <div className="font-title-sm text-xs font-bold text-on-surface">
                        Exportar vista actual
                      </div>
                      <div className="font-body-sm text-[11px] text-on-surface-variant">
                        Respeta categoría, buscador y filtros en pantalla (
                        {productosFiltrados.length} reg.)
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => void handleExportar('todo')}
                    className="w-full px-3.5 py-2.5 text-left hover:bg-surface-container-low flex items-start gap-2.5 transition-colors"
                  >
                    <span className="material-symbols-outlined text-[18px] text-primary mt-0.5">
                      table_view
                    </span>
                    <div>
                      <div className="font-title-sm text-xs font-bold text-on-surface">
                        Exportar todo el inventario
                      </div>
                      <div className="font-body-sm text-[11px] text-on-surface-variant">
                        Todos los registros, una hoja por categoría + Resumen
                      </div>
                    </div>
                  </button>
                </div>
              )}
            </div>

            {permisos.gestionarProductos && (
              <button
                type="button"
                onClick={() => {
                  setProductoEditar(null);
                  setModalArticuloAbierto(true);
                }}
                className="inline-flex items-center gap-2 px-space-lg py-2 h-10 rounded-lg bg-brand-green text-brand-black hover:bg-brand-green-dark border border-brand-green-dark/30 font-title-sm text-title-sm font-bold shadow-sm transition-all focus:outline-none focus:ring-2 focus:ring-brand-green-dark focus:ring-offset-2"
              >
                <span className="material-symbols-outlined text-[20px]">
                  add_circle
                </span>
                <span>Nuevo artículo</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {errorExportacion && (
        <div
          role="alert"
          className="mb-space-lg flex items-center justify-between gap-2.5 px-4 py-3 rounded-xl bg-error-container/70 border border-error/20 text-on-error-container font-body-sm text-body-sm"
        >
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[20px] text-error shrink-0">
              error
            </span>
            <span>{errorExportacion}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorExportacion(null)}
            className="text-xs font-semibold underline"
          >
            Cerrar
          </button>
        </div>
      )}

      {/* Banner de migración segura para registros antiguos con campos nuevos vacíos */}
      {permisos.gestionarProductos && registrosSinMigrar.length > 0 && (
        <div
          role="status"
          className="mb-space-lg flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-sky-50 border border-sky-200 text-sky-950 font-body-sm text-body-sm"
        >
          <div className="flex items-center gap-2.5">
            <span className="material-symbols-outlined text-[20px] text-sky-700 shrink-0">
              sync_saved_locally
            </span>
            <span>
              Se detectaron <strong>{registrosSinMigrar.length}</strong> registro(s) existentes sin valores iniciales en las columnas nuevas (se muestran como <em>Periférico / ControlPorSerial = No / Disponible</em>).
            </span>
          </div>
          <button
            type="button"
            disabled={migrando}
            onClick={() => void handleEjecutarMigracion()}
            className="px-3.5 py-1.5 rounded-lg bg-sky-700 text-white hover:bg-sky-800 font-title-sm text-xs font-bold transition-colors disabled:opacity-60"
          >
            {migrando ? 'Migrando...' : 'Migrar registros vacíos'}
          </button>
        </div>
      )}

      {/* Advertencia de resultados parciales si aplica */}
      {advertenciaParcial && (
        <div
          role="status"
          className="mb-space-lg flex items-center gap-2.5 px-4 py-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 font-body-sm text-body-sm"
        >
          <span className="material-symbols-outlined text-[20px] text-amber-700 shrink-0">
            warning
          </span>
          <span>{advertenciaParcial}</span>
        </div>
      )}

      {/* Buscar por serie */}
      <div className="mb-space-xl rounded-xl border border-surface-container bg-surface-container-lowest p-space-lg shadow-sm">
        <div className="flex flex-col gap-space-md">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[20px] text-primary">
              barcode
            </span>
            <h2 className="font-title-sm text-title-sm font-bold text-on-surface">
              Buscar entregas por serie
            </h2>
          </div>
          <form
            className="flex flex-col gap-2 sm:flex-row"
            onSubmit={(e) => {
              e.preventDefault();
              void buscarPorSerie();
            }}
          >
            <input
              type="text"
              value={serieQuery}
              onChange={(e) => setSerieQuery(e.target.value.toUpperCase())}
              placeholder="Serie de equipo, caja, teclado, mouse o periférico"
              aria-label="Buscar por serie"
              className="h-10 flex-1 rounded-lg border border-surface-container-highest bg-surface-container-lowest px-3.5 font-code-mono text-code-mono uppercase text-on-surface placeholder:text-outline focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
            />
            <button
              type="submit"
              disabled={buscandoSerie}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-brand-green px-space-lg font-title-sm text-title-sm font-bold text-brand-black hover:bg-brand-green-dark disabled:opacity-60"
            >
              <span
                className={`material-symbols-outlined text-[18px] ${
                  buscandoSerie ? 'animate-spin' : ''
                }`}
              >
                {buscandoSerie ? 'sync' : 'search'}
              </span>
              <span>{buscandoSerie ? 'Buscando...' : 'Buscar'}</span>
            </button>
          </form>

          {errorSerie && (
            <div
              role="alert"
              className="flex items-center gap-1.5 rounded-lg bg-error-container/60 px-2.5 py-1.5 font-body-sm text-body-sm text-on-error-container"
            >
              <span className="material-symbols-outlined text-[16px] text-error">
                error
              </span>
              <span>{errorSerie}</span>
            </div>
          )}

          {serieBuscada && !errorSerie && serieMovimientos.length === 0 && (
            <p className="font-body-sm text-body-sm text-on-surface-variant">
              No se encontró la serie{' '}
              <span className="font-code-mono text-code-mono">{serieBuscada}</span>.
            </p>
          )}

          {serieBuscada && !errorSerie && ultimoMovimientoSerie && (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-surface-container-low p-3.5 border border-surface-container">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded bg-secondary-container px-2.5 py-1 font-code-mono text-code-mono font-bold text-on-secondary-fixed">
                    {serieBuscada}
                  </span>
                  {(() => {
                    const rol = identificarRolSerie(
                      ultimoMovimientoSerie,
                      serieBuscada
                    );
                    return rol ? (
                      <span className="rounded bg-surface-container-highest px-2 py-0.5 font-label-caps text-label-caps font-semibold text-on-surface-variant">
                        {rol}
                      </span>
                    ) : null;
                  })()}
                  <span className="font-title-sm text-title-sm text-on-surface font-semibold">
                    {nombreProductoPorId(ultimoMovimientoSerie.productoId)}
                  </span>
                </div>

                {ultimoMovimientoSerie.movimiento === 'Salida' ? (
                  <div className="inline-flex items-center gap-2 rounded-full bg-amber-50 border border-amber-200 px-3 py-1 font-label-caps text-label-caps font-semibold text-amber-900">
                    <span className="material-symbols-outlined text-[16px] text-amber-700">
                      outbox
                    </span>
                    <span>
                      Sigue entregada a{' '}
                      <strong>
                        {ultimoMovimientoSerie.responsable ||
                          'persona no registrada'}
                      </strong>
                      {' · '}
                      {formatearFechaMovimiento(
                        ultimoMovimientoSerie.fechaMovimiento
                      )}
                    </span>
                  </div>
                ) : (
                  <div className="inline-flex items-center gap-2 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 font-label-caps text-label-caps font-semibold text-emerald-800">
                    <span className="material-symbols-outlined text-[16px] text-emerald-700">
                      keyboard_return
                    </span>
                    <span>
                      Fue devuelta por{' '}
                      <strong>
                        {ultimoMovimientoSerie.responsable ||
                          'persona no registrada'}
                      </strong>
                      {' · '}
                      {formatearFechaMovimiento(
                        ultimoMovimientoSerie.fechaMovimiento
                      )}
                    </span>
                  </div>
                )}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left font-body-sm text-body-sm">
                  <thead>
                    <tr className="border-b border-surface-container text-outline">
                      <th className="px-2 py-1.5 font-label-caps text-label-caps uppercase">
                        Fecha
                      </th>
                      <th className="px-2 py-1.5 font-label-caps text-label-caps uppercase">
                        Artículo
                      </th>
                      <th className="px-2 py-1.5 font-label-caps text-label-caps uppercase">
                        Persona
                      </th>
                      <th className="px-2 py-1.5 font-label-caps text-label-caps uppercase">
                        Estado
                      </th>
                      <th className="px-2 py-1.5 font-label-caps text-label-caps uppercase">
                        Series asociadas
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {serieMovimientos.map((mov, idx) => {
                      const esCombo =
                        productosMapa.get(mov.productoId)?.tipoProducto ===
                          'Combo' ||
                        Boolean(mov.serieTeclado || mov.serieMouse);
                      const estadoTexto =
                        mov.movimiento === 'Salida'
                          ? idx === 0
                            ? 'Sigue entregada'
                            : 'Entregada'
                          : mov.movimiento === 'Devolucion'
                            ? idx === 0
                              ? 'Fue devuelta'
                              : 'Devuelta'
                            : mov.movimiento;
                      return (
                        <tr
                          key={mov.id}
                          className="border-b border-surface-container/60"
                        >
                          <td className="px-2 py-1.5 whitespace-nowrap font-code-mono text-code-mono">
                            {formatearFechaMovimiento(mov.fechaMovimiento)}
                          </td>
                          <td className="px-2 py-1.5 font-medium">
                            {nombreProductoPorId(mov.productoId)}
                          </td>
                          <td className="px-2 py-1.5">
                            {mov.responsable || '—'}
                          </td>
                          <td className="px-2 py-1.5">
                            <span
                              className={`inline-flex px-2 py-0.5 rounded-full font-label-caps text-label-caps font-semibold ${
                                estadoTexto === 'Sigue entregada'
                                  ? 'bg-amber-100 text-amber-900'
                                  : estadoTexto === 'Fue devuelta'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-surface-container text-on-surface'
                              }`}
                            >
                              {estadoTexto}
                            </span>
                          </td>
                          <td className="px-2 py-1.5 font-code-mono text-code-mono">
                            {esCombo ? (
                              <span className="text-on-surface-variant">
                                Caja: {mov.serie || '—'} · Teclado:{' '}
                                {mov.serieTeclado || '—'} · Mouse:{' '}
                                {mov.serieMouse || '—'}
                              </span>
                            ) : (
                              <span>{mov.serie || '—'}</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Metric Quick Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-desktop mb-space-xl">
        <div className="bg-surface-container-lowest rounded-xl p-space-lg shadow-sm flex flex-col justify-between border border-surface-container">
          <div className="flex items-center justify-between">
            <span className="font-label-caps text-label-caps text-outline uppercase">
              Artículos Activos
            </span>
            <div className="w-8 h-8 rounded-lg bg-surface-container flex items-center justify-center text-primary">
              <span className="material-symbols-outlined text-[20px]">
                devices_other
              </span>
            </div>
          </div>
          <div className="mt-space-md">
            <span className="font-stat-lg text-stat-lg text-on-surface tabular-nums">
              {totalProductosActivos}
            </span>
          </div>
          <div className="mt-space-sm pt-space-xs text-on-surface-variant font-body-sm text-body-sm">
            Registros activos en el inventario
          </div>
        </div>

        <div className="bg-surface-container-lowest rounded-xl p-space-lg shadow-sm flex flex-col justify-between border border-surface-container">
          <div className="flex items-center justify-between">
            <span className="font-label-caps text-label-caps text-outline uppercase">
              Unidades Disponibles
            </span>
            <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
              <span className="material-symbols-outlined text-[20px]">
                inventory_2
              </span>
            </div>
          </div>
          <div className="mt-space-md">
            <span className="font-stat-lg text-stat-lg text-emerald-800 tabular-nums">
              {totalExistencias}
            </span>
          </div>
          <div className="mt-space-sm pt-space-xs text-on-surface-variant font-body-sm text-body-sm">
            Suma de existencias disponibles
          </div>
        </div>

        <div className="bg-surface-container-lowest rounded-xl p-space-lg shadow-sm flex flex-col justify-between border border-surface-container">
          <div className="flex items-center justify-between">
            <span className="font-label-caps text-label-caps text-outline uppercase">
              Stock bajo (Por cantidad)
            </span>
            <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center">
              <span className="material-symbols-outlined text-[20px]">
                warning
              </span>
            </div>
          </div>
          <div className="mt-space-md">
            <span className="font-stat-lg text-stat-lg text-amber-900 tabular-nums">
              {totalStockBajo}
            </span>
          </div>
          <div className="mt-space-sm pt-space-xs text-on-surface-variant font-body-sm text-body-sm">
            Artículos por cantidad con Stock &le; Mínimo
          </div>
        </div>

        <div className="bg-surface-container-lowest rounded-xl p-space-lg shadow-sm flex flex-col justify-between border border-surface-container">
          <div className="flex items-center justify-between">
            <span className="font-label-caps text-label-caps text-outline uppercase">
              Sin Stock / Entregados
            </span>
            <div className="w-8 h-8 rounded-lg bg-error-container text-on-error-container flex items-center justify-center">
              <span className="material-symbols-outlined text-[20px]">
                production_quantity_limits
              </span>
            </div>
          </div>
          <div className="mt-space-md">
            <span className="font-stat-lg text-stat-lg text-error tabular-nums">
              {totalAgotados}
            </span>
          </div>
          <div className="mt-space-sm pt-space-xs text-on-surface-variant font-body-sm text-body-sm">
            Artículos agotados o equipos entregados
          </div>
        </div>
      </div>

      {/* Main Container: Filters & Grouped Table */}
      <div className="bg-surface-container-lowest rounded-xl shadow-sm overflow-hidden border border-surface-container">
        {/* Category Tabs Bar (PASO 2.2) */}
        <div className="px-space-lg pt-space-md pb-space-sm bg-surface-container-low flex flex-wrap items-center justify-between gap-space-md">
          <div className="inline-flex p-1 rounded-lg bg-surface-container gap-1 overflow-x-auto max-w-full">
            {tabs.map((tab) => {
              const isSelected =
                categoriaFiltro === tab.id ||
                (categoriaFiltro !== 'Todos' &&
                  tab.id !== 'Todos' &&
                  sonCategoriasIguales(categoriaFiltro, tab.id));
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCategoriaFiltro(tab.id)}
                  className={`inline-flex items-center gap-2 px-space-md py-1.5 rounded-md transition-all whitespace-nowrap ${
                    isSelected
                      ? 'bg-surface-container-lowest text-primary shadow-sm font-title-sm text-title-sm'
                      : 'font-body-bold text-body-sm text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  <span className="material-symbols-outlined text-[18px]">
                    {tab.icon}
                  </span>
                  <span>{tab.label}</span>
                  <span
                    className={`ml-1 px-1.5 py-0.5 rounded-full font-code-mono text-[11px] ${
                      isSelected
                        ? 'bg-secondary-container text-on-secondary-fixed'
                        : 'bg-surface-container-high text-on-surface-variant'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-space-sm shrink-0">
            <button
              type="button"
              onClick={() => void onRefresh()}
              className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-colors"
              title="Actualizar inventario"
              aria-label="Actualizar inventario"
            >
              <span className="material-symbols-outlined text-[18px]">
                refresh
              </span>
            </button>
          </div>
        </div>

        {/* Filters & Search Toolbar */}
        <div className="p-space-lg bg-surface-container-lowest flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-space-md border-b border-surface-container">
          <div className="relative flex-1 min-w-[240px]">
            <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-outline text-[20px]">
              search
            </span>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar por nombre, marca, modelo, serial o placa..."
              aria-label="Buscar por nombre, marca, modelo, serial o placa"
              className="w-full h-10 pl-10 pr-4 bg-surface-container-low rounded-lg text-body-base text-on-surface placeholder:text-outline focus:outline-none focus:bg-surface-container-lowest focus:ring-2 focus:ring-primary/20 transition-all"
            />
          </div>

          <div className="flex flex-wrap items-center gap-space-sm">
            {/* Filtro por Categoría */}
            <div className="relative min-w-[185px] flex-1 sm:flex-initial">
              <select
                value={categoriaFiltro}
                onChange={(e) =>
                  setCategoriaFiltro(e.target.value as FiltroCategoria)
                }
                aria-label="Filtrar por categoría"
                className="w-full h-10 pl-3 pr-8 bg-surface-container-low rounded-lg text-body-sm text-on-surface appearance-none focus:outline-none cursor-pointer"
              >
                <option value="Todos">Categoría: Todas</option>
                <option value="Equipo de Cómputo">Equipos de cómputo</option>
                <option value="Periférico">Periféricos</option>
                <option value="Red">Red</option>
                <option value="Otro">Otro</option>
              </select>
              <span className="material-symbols-outlined absolute right-2.5 top-1/2 -translate-y-1/2 text-outline text-[18px] pointer-events-none">
                expand_more
              </span>
            </div>

            {/* Filtro por estado de stock */}
            <div className="relative min-w-[195px] flex-1 sm:flex-initial">
              <select
                value={estadoFiltro}
                onChange={(e) =>
                  setEstadoFiltro(e.target.value as FiltroEstadoStock)
                }
                aria-label="Filtrar por estado de stock"
                className="w-full h-10 pl-3 pr-8 bg-surface-container-low rounded-lg text-body-sm text-on-surface appearance-none focus:outline-none cursor-pointer"
              >
                <option value="">Disponibilidad: Todos</option>
                <option value="disponible">Disponible / En stock</option>
                <option value="bajo">Stock bajo (Stock &le; Mínimo)</option>
                <option value="agotado">Agotado / Entregado</option>
              </select>
              <span className="material-symbols-outlined absolute right-2.5 top-1/2 -translate-y-1/2 text-outline text-[18px] pointer-events-none">
                expand_more
              </span>
            </div>

            {/* Filtro por Activo */}
            <div className="relative min-w-[175px] flex-1 sm:flex-initial">
              <select
                value={activoFiltro}
                onChange={(e) =>
                  setActivoFiltro(e.target.value as FiltroActivo)
                }
                aria-label="Filtrar por estado Activo"
                className="w-full h-10 pl-3 pr-8 bg-surface-container-low rounded-lg text-body-sm text-on-surface appearance-none focus:outline-none cursor-pointer"
              >
                <option value="activos">Activo: Sí (Activos)</option>
                <option value="inactivos">Activo: No (Desactivados)</option>
                <option value="todos">Activo: Todos</option>
              </select>
              <span className="material-symbols-outlined absolute right-2.5 top-1/2 -translate-y-1/2 text-outline text-[18px] pointer-events-none">
                expand_more
              </span>
            </div>
          </div>
        </div>

        {/* Grouped Data Table */}
        <div className="overflow-x-auto w-full">
          <table className="w-full text-left border-collapse min-w-[880px]">
            <thead>
              <tr className="bg-surface-container-low text-brand-black font-bold font-label-caps text-label-caps uppercase tracking-wider h-10 border-b border-outline-variant/30">
                <th className="px-space-lg py-2.5 w-[34%]">
                  Artículo (Marca Modelo / Serial)
                </th>
                <th className="px-space-md py-2.5 w-[12%] text-right">Stock</th>
                <th className="px-space-md py-2.5 w-[12%] text-right">
                  Mínimo
                </th>
                <th className="px-space-md py-2.5 w-[16%]">Estado</th>
                <th className="px-space-lg py-2.5 w-[26%] text-right">
                  Acciones
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-container text-body-base">
              {gruposVisuales.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="py-12 px-space-lg text-center text-on-surface-variant"
                  >
                    <div className="flex flex-col items-center gap-2">
                      <span className="material-symbols-outlined text-[34px] text-outline">
                        inventory_2
                      </span>
                      <span className="font-title-sm text-title-sm text-brand-black font-semibold">
                        No se encontraron artículos con los filtros seleccionados.
                      </span>
                    </div>
                  </td>
                </tr>
              ) : (
                gruposVisuales.map((grupo) => {
                  const sumaGrupo = grupo.items.reduce(
                    (acc, p) => acc + p.stock,
                    0
                  );
                  return (
                    <Fragment key={grupo.clave}>
                      <tr className="bg-surface-container/70">
                        <td
                          colSpan={5}
                          className="px-space-lg py-2.5 font-title-sm text-title-sm text-on-surface"
                        >
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <span className="material-symbols-outlined text-[19px] text-primary">
                                {grupo.icono}
                              </span>
                              <span className="font-bold">{grupo.titulo}</span>
                              <span className="px-2 py-0.5 rounded-full bg-surface-container-lowest font-code-mono text-code-mono text-on-surface-variant">
                                {grupo.items.length} registro(s)
                              </span>
                            </div>
                            <span className="font-code-mono text-code-mono text-on-surface-variant">
                              Disponibles: <strong>{sumaGrupo}</strong>{' '}
                              {grupo.unidad}
                            </span>
                          </div>
                        </td>
                      </tr>

                      {grupo.items.map((item) => {
                        const esCombo =
                          item.categoria === 'Periférico' &&
                          item.tipoProducto === 'Combo';
                        return (
                          <tr
                            key={item.id}
                            className={`hover:bg-surface-container-low/60 transition-colors ${
                              !item.activo ? 'opacity-60' : ''
                            }`}
                          >
                            {/* Artículo */}
                            <td className="px-space-lg py-3.5">
                              <div className="flex items-center gap-3">
                                <div className="w-9 h-9 rounded-lg bg-surface-container text-primary flex items-center justify-center shrink-0">
                                  <span className="material-symbols-outlined text-[20px]">
                                    {iconoItemInventario(item)}
                                  </span>
                                </div>
                                <div className="flex flex-col min-w-0 gap-0.5">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-title-sm text-title-sm text-on-surface font-semibold truncate">
                                      {item.nombreProducto}
                                    </span>
                                    {item.controlPorSerial && item.serial && (
                                      <span className="px-2 py-0.5 rounded bg-secondary-container text-on-secondary-fixed font-code-mono text-xs font-bold">
                                        S/N: {item.serial}
                                      </span>
                                    )}
                                    {item.controlPorSerial && item.placa && (
                                      <span className="px-2 py-0.5 rounded bg-surface-container-high text-on-surface-variant font-code-mono text-xs">
                                        Placa: {item.placa}
                                      </span>
                                    )}
                                    {!item.activo && (
                                      <span className="px-2 py-0.5 rounded-full bg-surface-container-high text-on-surface-variant font-label-caps text-label-caps">
                                        Inactivo
                                      </span>
                                    )}
                                  </div>
                                  <span className="font-body-sm text-body-sm text-outline truncate">
                                    Marca: {item.marca || '—'} · Modelo:{' '}
                                    {item.modelo || '—'}
                                    {item.controlPorSerial &&
                                      (item.procesador ||
                                        item.ram ||
                                        item.almacenamiento) &&
                                      ` · ${[
                                        item.procesador,
                                        item.ram,
                                        item.almacenamiento,
                                      ]
                                        .filter(Boolean)
                                        .join(' / ')}`}
                                  </span>
                                </div>
                              </div>
                            </td>

                            {/* Stock */}
                            <td className="px-space-md py-3.5 text-right font-code-mono text-title-md font-bold tabular-nums text-on-surface whitespace-nowrap">
                              {item.stock}
                              {esCombo && (
                                <span className="ml-1 font-body-sm text-body-sm font-normal text-on-surface-variant">
                                  cajas
                                </span>
                              )}
                            </td>

                            {/* Mínimo */}
                            <td className="px-space-md py-3.5 text-right font-code-mono text-body-base tabular-nums text-outline whitespace-nowrap">
                              {item.controlPorSerial ? (
                                '—'
                              ) : (
                                <>
                                  {item.stockMinimo}
                                  {esCombo && (
                                    <span className="ml-1 font-body-sm text-body-sm font-normal">
                                      cajas
                                    </span>
                                  )}
                                </>
                              )}
                            </td>

                            {/* Estado */}
                            <td className="px-space-md py-3.5">
                              {item.controlPorSerial ? (
                                sonEstadosIguales(item.estado, 'Disponible') ? (
                                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-brand-green-50 text-brand-green-dark border border-brand-green-dark/30 font-label-caps text-label-caps font-semibold">
                                    <span className="w-1.5 h-1.5 rounded-full bg-brand-green-dark" />
                                    <span>Disponible</span>
                                  </span>
                                ) : sonEstadosIguales(item.estado, 'Entregado') ? (
                                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-sky-50 text-sky-800 border border-sky-200 font-label-caps text-label-caps font-semibold">
                                    <span className="material-symbols-outlined text-[14px]">
                                      assignment_ind
                                    </span>
                                    <span>
                                      Entregado
                                      {item.entregaAsignada
                                        ? ` (#${item.entregaAsignada})`
                                        : ''}
                                    </span>
                                  </span>
                                ) : sonEstadosIguales(item.estado, 'En Reparación') ? (
                                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 border border-amber-300 font-label-caps text-label-caps font-semibold">
                                    <span className="material-symbols-outlined text-[14px]">
                                      build
                                    </span>
                                    <span>En Reparación</span>
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-error-container text-on-error-container border border-error/30 font-label-caps text-label-caps font-semibold">
                                    <span className="material-symbols-outlined text-[14px]">
                                      block
                                    </span>
                                    <span>Baja</span>
                                  </span>
                                )
                              ) : item.stock === 0 ? (
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-error-container text-on-error-container border border-error/30 font-label-caps text-label-caps font-semibold">
                                  <span className="material-symbols-outlined text-[14px]">
                                    error
                                  </span>
                                  <span>Agotado</span>
                                </span>
                              ) : item.stock <= item.stockMinimo ? (
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 border border-amber-300 font-label-caps text-label-caps font-semibold">
                                  <span className="material-symbols-outlined text-[14px]">
                                    warning
                                  </span>
                                  <span>Stock bajo</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-brand-green-50 text-brand-green-dark border border-brand-green-dark/30 font-label-caps text-label-caps font-semibold">
                                  <span className="w-1.5 h-1.5 rounded-full bg-brand-green-dark" />
                                  <span>En stock</span>
                                </span>
                              )}
                            </td>

                            {/* Acciones */}
                            <td className="px-space-lg py-3.5 text-right">
                              <div className="flex items-center justify-end gap-1.5 flex-wrap">
                                {item.controlPorSerial &&
                                  onAbrirFichaTecnica &&
                                  (item.placa || item.serial) && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onAbrirFichaTecnica({
                                          modo: 'equipo',
                                          consulta: item.placa || item.serial,
                                          equipoId: item.id,
                                        })
                                      }
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-brand-green-50 text-brand-green-action border border-brand-green-dark/25 hover:bg-brand-green/20 transition-colors font-title-sm text-[12px] font-semibold cursor-pointer"
                                      title="Abrir ficha técnica completa del equipo"
                                    >
                                      <span className="material-symbols-outlined text-[15px]">
                                        description
                                      </span>
                                      <span>Ficha</span>
                                    </button>
                                  )}

                                {item.controlPorSerial && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setProductoDetalleSerial(item)
                                    }
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-surface-container text-on-surface hover:bg-surface-container-high transition-colors font-title-sm text-[12px]"
                                    title="Ver detalle e historial de entregas"
                                  >
                                    <span className="material-symbols-outlined text-[15px]">
                                      history
                                    </span>
                                    <span>Historial</span>
                                  </button>
                                )}

                                {!item.controlPorSerial &&
                                  item.activo &&
                                  permisos.entradaStock && (
                                    <button
                                      type="button"
                                      onClick={() => setProductoEntrada(item)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-primary-container text-on-primary hover:opacity-90 transition-opacity font-title-sm text-[12px]"
                                      title="Registrar entrada de stock (+N)"
                                    >
                                      <span className="material-symbols-outlined text-[15px]">
                                        add
                                      </span>
                                      <span>Entrada</span>
                                    </button>
                                  )}

                                {!item.controlPorSerial &&
                                  item.activo &&
                                  permisos.ajustarStock && (
                                    <button
                                      type="button"
                                      onClick={() => setProductoAjuste(item)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-surface-container text-on-surface hover:bg-surface-container-high transition-colors font-title-sm text-[12px]"
                                      title="Ajustar stock con nota obligatoria"
                                    >
                                      <span className="material-symbols-outlined text-[15px]">
                                        tune
                                      </span>
                                      <span>Ajustar</span>
                                    </button>
                                  )}

                                {permisos.gestionarProductos && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setProductoEditar(item);
                                      setModalArticuloAbierto(true);
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-surface-container text-on-surface hover:bg-surface-container-high transition-colors font-title-sm text-[12px]"
                                    title="Editar artículo"
                                  >
                                    <span className="material-symbols-outlined text-[15px]">
                                      edit
                                    </span>
                                    <span>Editar</span>
                                  </button>
                                )}

                                {permisos.gestionarProductos && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleCambiarActivo(item)
                                    }
                                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md transition-colors font-title-sm text-[12px] ${
                                      item.activo
                                        ? 'bg-error-container/60 text-on-error-container hover:bg-error-container'
                                        : 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                                    }`}
                                    title={
                                      item.activo
                                        ? 'Desactivar artículo (Activo = No)'
                                        : 'Reactivar artículo (Activo = Sí)'
                                    }
                                  >
                                    <span className="material-symbols-outlined text-[15px]">
                                      {item.activo ? 'block' : 'check_circle'}
                                    </span>
                                    <span>
                                      {item.activo ? 'Desactivar' : 'Reactivar'}
                                    </span>
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modales */}
      <ArticuloInventarioModal
        open={modalArticuloAbierto}
        productoEditar={productoEditar}
        onClose={() => {
          setModalArticuloAbierto(false);
          setProductoEditar(null);
        }}
        onSubmit={handleGuardarArticulo}
      />

      <DetalleEquipoSerializadoModal
        producto={productoDetalleSerial}
        entregas={entregas}
        onClose={() => setProductoDetalleSerial(null)}
        onAbrirFichaTecnica={
          onAbrirFichaTecnica
            ? (prod) => {
                setProductoDetalleSerial(null);
                onAbrirFichaTecnica({
                  modo: 'equipo',
                  consulta: prod.placa || prod.serial,
                  equipoId: prod.id,
                });
              }
            : undefined
        }
        onEdit={
          permisos.gestionarProductos
            ? (prod) => {
                setProductoEditar(prod);
                setModalArticuloAbierto(true);
              }
            : undefined
        }
      />

      <EntradaStockModal
        producto={productoEntrada}
        onClose={() => setProductoEntrada(null)}
        onSubmit={handleEntradaStock}
      />

      <AjustarStockModal
        key={productoAjuste?.id ?? 'ajuste-closed'}
        producto={productoAjuste}
        onClose={() => setProductoAjuste(null)}
        onSubmit={handleAjustarStock}
      />

      <ImportarEquipos
        open={modalImportarAbierto}
        productosActuales={productos}
        entregasActuales={entregas}
        onClose={() => setModalImportarAbierto(false)}
        onImportSuccess={onRefresh}
        onTriggerToast={onTriggerToast}
      />
    </div>
  );
}
