import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../auth/useAuth';
import { usePermisos } from '../auth/usePermisos';
import {
  DevolucionPrestamoModal,
  NuevoPrestamoModal,
} from '../components/PrestamosModals';
import { CENTROS_OPERATIVOS } from '../data/formOptions';
import { claveComparacionTexto } from '../data/marcas';
import {
  crear,
  esEstadoDevuelto,
  estaVencido,
  fechaHoyISO,
  formatearFechaPrestamo,
  listar,
  normalizarFechaISO,
  registrarDevolucion,
  type DatosDevolucionPrestamo,
  type DatosNuevoPrestamo,
  type PrestamoTemporal,
  type TipoElementoPrestamo,
} from '../data/prestamos';
import type { ProductoStock } from '../data/stock';
import type { ScreenId } from '../data/types';

interface PrestamosPageProps {
  productos: ProductoStock[];
  globalSearch: string;
  onNavigate: (screen: ScreenId) => void;
  onRefreshStock: () => Promise<void>;
  onTriggerToast: (title: string, desc: string, icon?: string) => void;
}

type FiltroPrestamo = 'Todos' | 'Activos' | 'Vencidos' | 'Devueltos';

const ICONO_POR_TIPO: Record<TipoElementoPrestamo, string> = {
  Periférico: 'devices_other',
  Portátil: 'laptop',
  Diadema: 'headphones',
  Otro: 'category',
};

const CLASE_TIPO: Record<TipoElementoPrestamo, string> = {
  Periférico: 'bg-surface-container text-on-surface-variant',
  Portátil: 'bg-secondary-container text-on-secondary-fixed',
  Diadema: 'bg-brand-green-50 text-brand-green-dark',
  Otro: 'bg-surface-container-high text-on-surface-variant',
};

function TipoElementoBadge({ tipo }: { tipo: TipoElementoPrestamo }) {
  return (
    <span
      className={`inline-flex w-fit px-2 py-0.5 rounded-full font-label-caps text-label-caps font-semibold ${CLASE_TIPO[tipo]}`}
    >
      {tipo}
    </span>
  );
}

function EstadoPrestamoBadge({
  prestamo,
  hoy,
}: {
  prestamo: PrestamoTemporal;
  hoy: string;
}) {
  const titulo = prestamo.observacionesDevolucion || undefined;

  if (estaVencido(prestamo, hoy)) {
    return (
      <span
        title={titulo}
        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full whitespace-nowrap bg-error-container text-on-error-container border border-error/30 font-label-caps text-label-caps font-semibold"
      >
        <span className="material-symbols-outlined text-[14px]">error</span>
        <span>Vencido</span>
      </span>
    );
  }

  if (prestamo.estado === 'Prestado') {
    return (
      <span
        title={titulo}
        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full whitespace-nowrap bg-brand-green-50 text-brand-green-dark border border-brand-green-dark/30 font-label-caps text-label-caps font-semibold"
      >
        <span className="w-1.5 h-1.5 rounded-full bg-brand-green-dark" />
        <span>Prestado</span>
      </span>
    );
  }

  if (prestamo.estado === 'Devuelto') {
    return (
      <span
        title={titulo}
        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full whitespace-nowrap bg-emerald-100 text-emerald-800 font-label-caps text-label-caps font-semibold"
      >
        <span className="material-symbols-outlined text-[14px]">task_alt</span>
        <span>Devuelto</span>
      </span>
    );
  }

  if (prestamo.estado === 'Devuelto con novedad') {
    return (
      <span
        title={titulo}
        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full whitespace-nowrap bg-amber-100 text-amber-900 border border-amber-300 font-label-caps text-label-caps font-semibold"
      >
        <span className="material-symbols-outlined text-[14px]">report</span>
        <span>Devuelto con novedad</span>
      </span>
    );
  }

  return (
    <span
      title={titulo}
      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full whitespace-nowrap bg-surface-container-high text-on-surface-variant font-label-caps text-label-caps font-semibold"
    >
      <span className="material-symbols-outlined text-[14px]">search_off</span>
      <span>Perdido</span>
    </span>
  );
}

interface KpiCardProps {
  label: string;
  value: number;
  icon: string;
  iconClass: string;
  valueClass: string;
  description: string;
  className?: string;
}

function KpiCard({
  label,
  value,
  icon,
  iconClass,
  valueClass,
  description,
  className = '',
}: KpiCardProps) {
  return (
    <div
      className={`bg-surface-container-lowest rounded-xl p-5 shadow-sm flex flex-col justify-between hover:shadow-md transition-shadow border border-surface-container ${className}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col min-w-0">
          <span className="font-label-caps text-label-caps uppercase text-outline tracking-wider">
            {label}
          </span>
          <span
            className={`font-stat-lg text-stat-lg tracking-tight mt-1 tabular-nums ${valueClass}`}
          >
            {value.toLocaleString('es-CO')}
          </span>
        </div>
        <div
          className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${iconClass}`}
        >
          <span className="material-symbols-outlined text-[22px]">{icon}</span>
        </div>
      </div>
      <div className="mt-4 pt-3 border-t border-surface-container text-on-surface-variant font-body-sm text-body-sm">
        {description}
      </div>
    </div>
  );
}

export function PrestamosPage({
  productos,
  globalSearch,
  onNavigate,
  onRefreshStock,
  onTriggerToast,
}: PrestamosPageProps) {
  const { sesion } = useAuth();
  const permisos = usePermisos();
  const nombreSesion = sesion?.nombre?.trim() || sesion?.usuario || '';

  const [prestamos, setPrestamos] = useState<PrestamoTemporal[]>([]);
  const [cargando, setCargando] = useState(true);
  const [advertencia, setAdvertencia] = useState<string | null>(null);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [avisoOperacion, setAvisoOperacion] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<FiltroPrestamo>('Todos');
  const [searchQuery, setSearchQuery] = useState('');
  const [modalNuevoAbierto, setModalNuevoAbierto] = useState(false);
  const [prestamoDevolucion, setPrestamoDevolucion] =
    useState<PrestamoTemporal | null>(null);

  const hoy = fechaHoyISO();
  const mesActual = hoy.slice(0, 7);

  const recargarPrestamos = async () => {
    setCargando(true);
    setErrorCarga(null);
    try {
      const resultado = await listar();
      setPrestamos(resultado.items);
      setAdvertencia(resultado.advertencia ?? null);
    } catch (error) {
      setErrorCarga(
        error instanceof Error
          ? error.message
          : 'No se pudieron cargar los préstamos temporales.'
      );
    } finally {
      setCargando(false);
    }
  };

  useEffect(() => {
    let activo = true;
    listar()
      .then((resultado) => {
        if (!activo) return;
        setPrestamos(resultado.items);
        setAdvertencia(resultado.advertencia ?? null);
        setErrorCarga(null);
      })
      .catch((error: unknown) => {
        if (!activo) return;
        setErrorCarga(
          error instanceof Error
            ? error.message
            : 'No se pudieron cargar los préstamos temporales.'
        );
      })
      .finally(() => {
        if (activo) setCargando(false);
      });
    return () => {
      activo = false;
    };
  }, []);

  const totalActivos = prestamos.filter(
    (prestamo) => prestamo.estado === 'Prestado'
  ).length;
  const totalVencidos = prestamos.filter((prestamo) =>
    estaVencido(prestamo, hoy)
  ).length;
  const totalDevueltos = prestamos.filter((prestamo) =>
    esEstadoDevuelto(prestamo.estado)
  ).length;
  const totalDevueltosMes = prestamos.filter((prestamo) => {
    if (!esEstadoDevuelto(prestamo.estado)) return false;
    const fecha = normalizarFechaISO(
      prestamo.fechaModificacion || prestamo.fechaDevolucion
    );
    return fecha.slice(0, 7) === mesActual;
  }).length;

  const centrosOperativos = useMemo(() => {
    const mapa = new Map<string, string>();
    const candidatos = [
      ...CENTROS_OPERATIVOS.map((centro) => centro.label),
      ...prestamos.map((prestamo) => prestamo.centroOperativo),
    ];
    for (const candidato of candidatos) {
      const limpio = candidato.trim();
      if (!limpio) continue;
      const clave = claveComparacionTexto(limpio);
      if (!mapa.has(clave)) mapa.set(clave, limpio);
    }
    return [...mapa.values()].sort((a, b) =>
      a.localeCompare(b, 'es', { sensitivity: 'base' })
    );
  }, [prestamos]);

  const claveBusqueda = claveComparacionTexto(
    (searchQuery || globalSearch).trim()
  );

  const prestamosFiltrados = useMemo(() => {
    return prestamos.filter((prestamo) => {
      if (filtro === 'Activos' && prestamo.estado !== 'Prestado') return false;
      if (filtro === 'Vencidos' && !estaVencido(prestamo, hoy)) return false;
      if (filtro === 'Devueltos' && !esEstadoDevuelto(prestamo.estado)) {
        return false;
      }
      if (claveBusqueda) {
        const texto = [
          prestamo.codigo,
          prestamo.colaborador,
          prestamo.cedula,
          prestamo.elemento,
          prestamo.serie,
          prestamo.seriesCombo?.caja,
          prestamo.seriesCombo?.teclado,
          prestamo.seriesCombo?.mouse,
          prestamo.tipoElemento,
        ]
          .map((valor) => valor ?? '')
          .join(' ');
        if (!claveComparacionTexto(texto).includes(claveBusqueda)) {
          return false;
        }
      }
      return true;
    });
  }, [prestamos, filtro, claveBusqueda, hoy]);

  const tabs: {
    id: FiltroPrestamo;
    label: string;
    icon: string;
    count: number;
  }[] = [
    {
      id: 'Todos',
      label: 'Todos',
      icon: 'select_all',
      count: prestamos.length,
    },
    {
      id: 'Activos',
      label: 'Activos',
      icon: 'schedule',
      count: totalActivos,
    },
    {
      id: 'Vencidos',
      label: 'Vencidos',
      icon: 'warning',
      count: totalVencidos,
    },
    {
      id: 'Devueltos',
      label: 'Devueltos',
      icon: 'task_alt',
      count: totalDevueltos,
    },
  ];

  const refrescarInventario = async (): Promise<string | null> => {
    try {
      await onRefreshStock();
      return null;
    } catch (error) {
      return error instanceof Error
        ? error.message
        : 'No se pudo actualizar la vista de inventario.';
    }
  };

  const handleCrearPrestamo = async (datos: DatosNuevoPrestamo) => {
    const resultado = await crear(datos);
    setAvisoOperacion(resultado.advertenciaStock ?? null);
    await recargarPrestamos();
    const errorInventario = await refrescarInventario();

    if (resultado.advertenciaStock) {
      onTriggerToast(
        'Préstamo guardado con advertencia',
        resultado.advertenciaStock,
        'warning'
      );
      return;
    }

    if (errorInventario) {
      onTriggerToast(
        'Préstamo registrado',
        `Se registró ${resultado.prestamo.codigo}. No se actualizó la vista de inventario: ${errorInventario}`,
        'warning'
      );
      return;
    }

    onTriggerToast(
      'Préstamo registrado',
      `Se registró ${resultado.prestamo.codigo} para ${resultado.prestamo.colaborador}.`,
      'check_circle'
    );
  };

  const handleRegistrarDevolucion = async (
    datos: DatosDevolucionPrestamo
  ) => {
    if (!prestamoDevolucion) {
      throw new Error('No se seleccionó el préstamo a devolver.');
    }

    const resultado = await registrarDevolucion(
      prestamoDevolucion.id,
      datos
    );
    setAvisoOperacion(resultado.advertenciaStock ?? null);
    await recargarPrestamos();
    const errorInventario = await refrescarInventario();

    if (resultado.advertenciaStock) {
      onTriggerToast(
        'Devolución guardada con advertencia',
        resultado.advertenciaStock,
        'warning'
      );
      return;
    }

    if (errorInventario) {
      onTriggerToast(
        'Devolución registrada',
        `Se registró la devolución de ${resultado.prestamo.codigo}. No se actualizó la vista de inventario: ${errorInventario}`,
        'warning'
      );
      return;
    }

    onTriggerToast(
      'Devolución registrada',
      `Se registró la devolución de ${resultado.prestamo.codigo} (${datos.estado}).`,
      'keyboard_return'
    );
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
              Préstamos
            </span>
          </div>
        </div>
      </div>

      {/* Header & Primary CTA */}
      <div className="pb-space-xl">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-space-lg">
          <div className="max-w-3xl">
            <h1 className="font-display-lg text-display-lg text-brand-black tracking-tight font-bold">
              Préstamos Temporales
            </h1>
            <p className="font-body-base text-body-base text-on-surface-variant mt-1">
              Control de préstamos de periféricos y equipos TIC
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-space-md shrink-0">
            {permisos.crearEntrega && (
              <button
                type="button"
                onClick={() => setModalNuevoAbierto(true)}
                className="inline-flex items-center gap-2 px-space-lg py-2 h-10 rounded-lg bg-brand-green text-brand-black hover:bg-brand-green-dark border border-brand-green-dark/30 font-title-sm text-title-sm font-bold shadow-sm transition-all focus:outline-none focus:ring-2 focus:ring-brand-green-dark focus:ring-offset-2"
              >
                <span className="material-symbols-outlined text-[20px]">
                  add_circle
                </span>
                <span>Nuevo préstamo</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Advertencia de carga parcial */}
      {advertencia && (
        <div
          role="status"
          className="mb-space-lg flex items-center gap-2.5 px-4 py-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 font-body-sm text-body-sm"
        >
          <span className="material-symbols-outlined text-[20px] text-amber-700 shrink-0">
            warning
          </span>
          <span>{advertencia}</span>
        </div>
      )}

      {/* Aviso persistente de stock */}
      {avisoOperacion && (
        <div
          role="status"
          className="mb-space-lg flex items-center gap-2.5 px-4 py-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 font-body-sm text-body-sm"
        >
          <span className="material-symbols-outlined text-[20px] text-amber-700 shrink-0">
            warning
          </span>
          <span className="flex-1">{avisoOperacion}</span>
          <button
            type="button"
            onClick={() => setAvisoOperacion(null)}
            className="w-7 h-7 rounded-md flex items-center justify-center text-amber-800 hover:bg-amber-100 transition-colors shrink-0"
            aria-label="Cerrar aviso de inventario"
          >
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>
      )}

      {/* Error de carga */}
      {errorCarga && (
        <div
          role="alert"
          className="mb-space-lg flex items-center gap-2.5 px-4 py-3 rounded-xl bg-error-container/70 border border-error/30 text-on-error-container font-body-sm text-body-sm"
        >
          <span className="material-symbols-outlined text-[20px] text-error shrink-0">
            error
          </span>
          <span className="flex-1">{errorCarga}</span>
          <button
            type="button"
            onClick={() => void recargarPrestamos()}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-surface-container-lowest text-on-surface hover:bg-surface-container transition-colors font-title-sm text-[12px] shrink-0"
          >
            <span className="material-symbols-outlined text-[16px]">
              refresh
            </span>
            <span>Reintentar</span>
          </button>
        </div>
      )}

      {cargando && prestamos.length === 0 ? (
        <div className="bg-surface-container-lowest rounded-xl p-space-lg shadow-sm border border-surface-container flex items-center justify-center gap-3 py-12">
          <span className="material-symbols-outlined text-[28px] text-primary animate-spin">
            progress_activity
          </span>
          <span className="font-title-sm text-title-sm text-on-surface-variant">
            Cargando préstamos...
          </span>
        </div>
      ) : prestamos.length === 0 && errorCarga ? null : (
        <>
          {/* Indicadores */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-gutter-desktop mb-space-xl">
            <KpiCard
              label="Activos"
              value={totalActivos}
              icon="schedule"
              iconClass="bg-surface-container text-primary"
              valueClass="text-on-surface"
              description="Préstamos pendientes de devolución"
            />
            <KpiCard
              label="Vencidos"
              value={totalVencidos}
              icon="warning"
              iconClass="bg-error-container text-on-error-container"
              valueClass="text-error"
              description="Con fecha de devolución superada"
            />
            <KpiCard
              label="Devueltos este mes"
              value={totalDevueltosMes}
              icon="task_alt"
              iconClass="bg-emerald-50 text-emerald-700"
              valueClass="text-emerald-800"
              description="Devoluciones registradas en el mes actual"
              className="sm:col-span-2"
            />
          </div>

          {/* Contenedor principal */}
          <div className="bg-surface-container-lowest rounded-xl shadow-sm overflow-hidden border border-surface-container">
            {/* Tabs de estado */}
            <div className="px-space-lg pt-space-md pb-space-sm bg-surface-container-low flex flex-wrap items-center justify-between gap-space-md">
              <div className="inline-flex p-1 rounded-lg bg-surface-container gap-1 overflow-x-auto max-w-full">
                {tabs.map((tab) => {
                  const isSelected = filtro === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setFiltro(tab.id)}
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
                  onClick={() => void recargarPrestamos()}
                  className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-colors"
                  title="Actualizar préstamos"
                  aria-label="Actualizar préstamos"
                >
                  <span
                    className={`material-symbols-outlined text-[18px] ${
                      cargando ? 'animate-spin' : ''
                    }`}
                  >
                    {cargando ? 'sync' : 'refresh'}
                  </span>
                </button>
              </div>
            </div>

            {/* Buscador */}
            <div className="p-space-lg bg-surface-container-lowest flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-space-md border-b border-surface-container">
              <div className="relative flex-1">
                <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-outline text-[20px]">
                  search
                </span>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar por colaborador, cédula, elemento o serie..."
                  aria-label="Buscar préstamos"
                  className="w-full h-10 pl-10 pr-4 bg-surface-container-low rounded-lg text-body-base text-on-surface placeholder:text-outline focus:outline-none focus:bg-surface-container-lowest focus:ring-2 focus:ring-primary/20 transition-all"
                />
              </div>
            </div>

            {/* Tabla */}
            <div className="overflow-x-auto w-full">
              <table className="w-full text-left border-collapse min-w-[820px]">
                <thead>
                  <tr className="bg-surface-container-low text-brand-black font-bold font-label-caps text-label-caps uppercase tracking-wider h-10 border-b border-outline-variant/30">
                    <th className="px-space-lg py-2.5">Código</th>
                    <th className="px-space-md py-2.5">Colaborador</th>
                    <th className="px-space-md py-2.5">Elemento</th>
                    <th className="px-space-md py-2.5">Serie</th>
                    <th className="px-space-md py-2.5">Fecha préstamo</th>
                    <th className="px-space-md py-2.5">Devolución prevista</th>
                    <th className="px-space-md py-2.5">Estado</th>
                    <th className="px-space-lg py-2.5 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-container text-body-base">
                  {prestamosFiltrados.length === 0 ? (
                    <tr>
                      <td
                        colSpan={8}
                        className="py-12 px-space-lg text-center text-on-surface-variant"
                      >
                        <div className="flex flex-col items-center gap-2">
                          <span className="material-symbols-outlined text-[34px] text-outline">
                            assignment_return
                          </span>
                          <span className="font-title-sm text-title-sm text-brand-black font-semibold">
                            {prestamos.length === 0
                              ? 'Aún no hay préstamos registrados.'
                              : 'No se encontraron préstamos con los filtros seleccionados.'}
                          </span>
                          {prestamos.length === 0 &&
                            permisos.crearEntrega && (
                              <button
                                type="button"
                                onClick={() => setModalNuevoAbierto(true)}
                                className="mt-2 inline-flex items-center gap-2 px-space-md py-2 h-10 rounded-lg bg-brand-green text-brand-black hover:bg-brand-green-dark border border-brand-green-dark/30 font-title-sm text-title-sm font-bold shadow-sm transition-all"
                              >
                                <span className="material-symbols-outlined text-[18px]">
                                  add_circle
                                </span>
                                <span>Nuevo préstamo</span>
                              </button>
                            )}
                        </div>
                      </td>
                    </tr>
                  ) : (
                    prestamosFiltrados.map((prestamo) => {
                      const vencido = estaVencido(prestamo, hoy);
                      return (
                        <tr
                          key={prestamo.id}
                          className="hover:bg-surface-container-low/60 transition-colors"
                        >
                          {/* Código */}
                          <td className="px-space-lg py-3.5 whitespace-nowrap">
                            <span className="inline-flex px-2 py-0.5 rounded bg-surface-container font-code-mono text-code-mono font-bold text-on-surface">
                              {prestamo.codigo}
                            </span>
                          </td>

                          {/* Colaborador */}
                          <td className="px-space-md py-3.5">
                            <div className="flex flex-col min-w-0">
                              <span className="font-title-sm text-title-sm text-on-surface font-semibold truncate">
                                {prestamo.colaborador || '—'}
                              </span>
                              {prestamo.cedula && (
                                <span className="font-body-sm text-body-sm text-outline">
                                  CC {prestamo.cedula}
                                </span>
                              )}
                              {prestamo.centroOperativo && (
                                <span className="font-body-sm text-body-sm text-outline truncate max-w-[200px]">
                                  {prestamo.centroOperativo}
                                </span>
                              )}
                            </div>
                          </td>

                          {/* Elemento */}
                          <td className="px-space-md py-3.5">
                            <div className="flex items-center gap-2.5">
                              <div className="w-8 h-8 rounded-lg bg-surface-container text-primary flex items-center justify-center shrink-0">
                                <span className="material-symbols-outlined text-[18px]">
                                  {ICONO_POR_TIPO[prestamo.tipoElemento]}
                                </span>
                              </div>
                              <div className="flex flex-col gap-1 min-w-0">
                                <span className="font-title-sm text-title-sm text-on-surface font-semibold truncate max-w-[200px]">
                                  {prestamo.elemento || '—'}
                                </span>
                                <TipoElementoBadge
                                  tipo={prestamo.tipoElemento}
                                />
                              </div>
                            </div>
                          </td>

                          {/* Serie */}
                          <td className="px-space-md py-3.5">
                            {prestamo.seriesCombo ? (
                              <div className="flex flex-col gap-0.5 font-code-mono text-code-mono text-on-surface-variant">
                                <span>
                                  Caja:{' '}
                                  <strong className="text-on-surface">
                                    {prestamo.seriesCombo.caja || '—'}
                                  </strong>
                                </span>
                                <span>
                                  Teclado:{' '}
                                  <strong className="text-on-surface">
                                    {prestamo.seriesCombo.teclado || '—'}
                                  </strong>
                                </span>
                                <span>
                                  Mouse:{' '}
                                  <strong className="text-on-surface">
                                    {prestamo.seriesCombo.mouse || '—'}
                                  </strong>
                                </span>
                              </div>
                            ) : (
                              <span className="font-code-mono text-code-mono text-on-surface-variant break-words">
                                {prestamo.serie || '—'}
                              </span>
                            )}
                          </td>

                          {/* Fecha préstamo */}
                          <td className="px-space-md py-3.5 whitespace-nowrap font-code-mono text-code-mono text-on-surface-variant">
                            {formatearFechaPrestamo(prestamo.fechaPrestamo)}
                          </td>

                          {/* Devolución prevista */}
                          <td
                            className={`px-space-md py-3.5 whitespace-nowrap font-code-mono text-code-mono ${
                              vencido
                                ? 'text-error font-semibold'
                                : 'text-on-surface-variant'
                            }`}
                          >
                            {formatearFechaPrestamo(prestamo.fechaDevolucion)}
                          </td>

                          {/* Estado */}
                          <td className="px-space-md py-3.5">
                            <EstadoPrestamoBadge
                              prestamo={prestamo}
                              hoy={hoy}
                            />
                          </td>

                          {/* Acciones */}
                          <td className="px-space-lg py-3.5 text-right">
                            {prestamo.estado === 'Prestado' &&
                            permisos.editarEntrega ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setPrestamoDevolucion(prestamo)
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-primary-container text-on-primary hover:opacity-90 transition-opacity font-title-sm text-[12px] whitespace-nowrap"
                                title="Registrar la devolución del préstamo"
                              >
                                <span className="material-symbols-outlined text-[15px]">
                                  keyboard_return
                                </span>
                                <span>Registrar devolución</span>
                              </button>
                            ) : (
                              <span className="font-body-sm text-body-sm text-outline">
                                —
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Pie de tabla */}
            <div className="px-space-lg py-3 border-t border-surface-container flex flex-wrap items-center justify-between gap-2 font-body-sm text-body-sm text-on-surface-variant">
              <span>
                Mostrando <strong>{prestamosFiltrados.length}</strong> de{' '}
                <strong>{prestamos.length}</strong> préstamos
              </span>
              {totalVencidos > 0 && (
                <span className="inline-flex items-center gap-1 text-error font-semibold">
                  <span className="material-symbols-outlined text-[16px]">
                    warning
                  </span>
                  {totalVencidos} vencido(s)
                </span>
              )}
            </div>
          </div>
        </>
      )}

      {/* Modales */}
      {modalNuevoAbierto && (
        <NuevoPrestamoModal
          productos={productos}
          centrosOperativos={centrosOperativos}
          nombreSesion={nombreSesion}
          onClose={() => setModalNuevoAbierto(false)}
          onSubmit={handleCrearPrestamo}
        />
      )}

      {prestamoDevolucion && (
        <DevolucionPrestamoModal
          key={prestamoDevolucion.id}
          prestamo={prestamoDevolucion}
          nombreSesion={nombreSesion}
          onClose={() => setPrestamoDevolucion(null)}
          onSubmit={handleRegistrarDevolucion}
        />
      )}
    </div>
  );
}
