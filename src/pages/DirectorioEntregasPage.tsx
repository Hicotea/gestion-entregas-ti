import { useEffect, useMemo, useState } from 'react';
import { usePermisos } from '../auth/usePermisos';
import type {
  EntregaEquipo,
  EstadoEntrega,
  FichaTecnicaTarget,
  ScreenId,
} from '../data/types';
import type { ProductoStock } from '../data/stock';
import { ModalDevolucion } from '../components/ModalDevolucion';
import type { FiltroEstadoActa, RegistroActaFirmada } from '../data/actasFirmadasTypes';
import {
  descargarActaFirmada,
  obtenerMapaEstadoActas,
  suscribirCambiosActas,
} from '../services/actasFirmadasService';
import { EntregaDetailModal } from '../components/EntregaDetailModal';
import { VerDetallesError } from '../components/ErrorBoundary';
import { EstadoFirmaBadge } from '../components/EstadoFirmaBadge';
import {
  datosEntregaBloqueados,
  formatearFechaFirma,
  operacionDevolucionPermitida,
} from '../data/firma';
import { construirUrlRutaPdf } from '../data/sharepoint';
import {
  extraerDetalleErrorConector,
  type DetalleErrorConector,
} from '../services/errorConector';

type PestanaRelacionEntregas = 'entregas' | 'seguimiento-actas';
type FiltroSeguimientoActa =
  | 'todos'
  | 'borrador'
  | 'pendiente'
  | 'enviadas-mes';

function estadoEnvioNormalizado(entrega: EntregaEquipo): string {
  const raw = (entrega.estadoEnvio || entrega.estadoFirma || '').trim();
  return raw || 'Borrador';
}

function esEstadoBorrador(entrega: EntregaEquipo): boolean {
  const est = estadoEnvioNormalizado(entrega);
  return !est || est === 'Borrador';
}

function esEstadoPendienteFirma(entrega: EntregaEquipo): boolean {
  const est = estadoEnvioNormalizado(entrega);
  return est === 'Pendiente' || est === 'Enviado';
}

function timestampParaOrden(entrega: EntregaEquipo): number {
  const candidatos = [entrega.fechaEnvioFirma, entrega.fechaEntrega];
  for (const valor of candidatos) {
    const limpio = (valor ?? '').trim();
    if (!limpio) continue;
    const ms = new Date(limpio).getTime();
    if (!Number.isNaN(ms)) return ms;
  }
  return Number.MAX_SAFE_INTEGER;
}

function fueEnviadaEsteMes(entrega: EntregaEquipo, ahora: Date): boolean {
  const est = estadoEnvioNormalizado(entrega);
  const fueEnviada =
    est === 'Pendiente' ||
    est === 'Enviado' ||
    est === 'Firmado' ||
    Boolean(entrega.fechaEnvioFirma?.trim());
  if (!fueEnviada) return false;

  const fechaTexto = (
    entrega.fechaEnvioFirma?.trim() ||
    entrega.fechaEntrega?.trim() ||
    ''
  ).trim();
  if (!fechaTexto) return false;

  const fecha = new Date(fechaTexto);
  if (Number.isNaN(fecha.getTime())) return false;
  return (
    fecha.getFullYear() === ahora.getFullYear() &&
    fecha.getMonth() === ahora.getMonth()
  );
}

function formatearHoraActualizacion(fecha: Date): string {
  return fecha.toLocaleTimeString('es-CO', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

interface DirectorioEntregasPageProps {
  entregas: EntregaEquipo[];
  productos?: ProductoStock[];
  globalSearch: string;
  perifericosDisponiblesCount: number;
  advertenciaParcial?: string | null;
  onNavigate: (screen: ScreenId) => void;
  onEditEntrega: (entrega: EntregaEquipo) => void;
  onDeleteEntrega: (entrega: EntregaEquipo) => void;
  onDescargarActa: (
    entrega: EntregaEquipo,
    pestana?: 'generar' | 'firmada'
  ) => void;
  onAbrirFichaTecnica?: (target: FichaTecnicaTarget) => void;
  onRefresh: () => Promise<void> | void;
  onTriggerToast: (title: string, desc: string, icon?: string) => void;
}

export function DirectorioEntregasPage({
  entregas,
  productos = [],
  globalSearch,
  perifericosDisponiblesCount,
  advertenciaParcial,
  onNavigate,
  onEditEntrega,
  onDeleteEntrega,
  onDescargarActa,
  onAbrirFichaTecnica,
  onRefresh,
  onTriggerToast,
}: DirectorioEntregasPageProps) {
  const permisos = usePermisos();
  const [searchQuery, setSearchQuery] = useState('');
  const [centroFilter, setCentroFilter] = useState('');
  const [ubicacionFilter, setUbicacionFilter] = useState('');
  const [estadoEntregaFilter, setEstadoEntregaFilter] = useState<
    '' | EstadoEntrega
  >('');
  const [modalDevolucionState, setModalDevolucionState] = useState<{
    entrega: EntregaEquipo;
    modo: 'devolucion' | 'anulacion';
  } | null>(null);
  const [filtroActa, setFiltroActa] = useState<FiltroEstadoActa>('todas');
  const [mapaActas, setMapaActas] = useState<
    Record<string, RegistroActaFirmada>
  >(() => obtenerMapaEstadoActas(entregas));
  const [descargandoActaId, setDescargandoActaId] = useState<string | null>(
    null
  );
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [currentPage, setCurrentPage] = useState(1);
  const [denseMode, setDenseMode] = useState(false);
  const [selectedEntrega, setSelectedEntrega] = useState<EntregaEquipo | null>(
    null
  );
  const [pestanaActiva, setPestanaActiva] =
    useState<PestanaRelacionEntregas>('entregas');
  const [actualizando, setActualizando] = useState(false);
  const [ultimaActualizacion, setUltimaActualizacion] = useState<Date>(
    () => new Date()
  );
  const [errorActualizacion, setErrorActualizacion] = useState<string | null>(
    null
  );
  const [detalleErrorActualizacion, setDetalleErrorActualizacion] =
    useState<DetalleErrorConector | null>(null);
  const [busquedaSeguimiento, setBusquedaSeguimiento] = useState('');
  const [filtroSeguimiento, setFiltroSeguimiento] =
    useState<FiltroSeguimientoActa>('todos');

  const handleActualizarDatos = async () => {
    if (actualizando) return;
    setActualizando(true);
    setErrorActualizacion(null);
    setDetalleErrorActualizacion(null);
    try {
      await onRefresh();
      setUltimaActualizacion(new Date());
    } catch (error) {
      const detalle = extraerDetalleErrorConector(
        error,
        'No se pudieron actualizar los datos desde SharePoint.'
      );
      setErrorActualizacion(detalle.mensajeUsuario);
      setDetalleErrorActualizacion(detalle);
      onTriggerToast(
        'No se pudieron actualizar los datos',
        detalle.mensajeUsuario,
        'error'
      );
    } finally {
      setActualizando(false);
    }
  };

  useEffect(() => {
    const actualizar = () => {
      setMapaActas(obtenerMapaEstadoActas(entregas));
    };
    actualizar();
    const desuscribir = suscribirCambiosActas(actualizar);
    return desuscribir;
  }, [entregas]);

  const effectiveSearch = (searchQuery || globalSearch).trim().toLowerCase();

  const centrosDisponibles = useMemo(() => {
    return Array.from(
      new Set(entregas.map((e) => e.centroOperativo).filter(Boolean))
    ).sort();
  }, [entregas]);

  const ubicacionesDisponibles = useMemo(() => {
    return Array.from(
      new Set(entregas.map((e) => e.ubicacion).filter(Boolean))
    ).sort();
  }, [entregas]);

  const filteredEntregas = useMemo(() => {
    return entregas.filter((item) => {
      if (effectiveSearch) {
        const haystack = [
          item.responsable,
          item.cargo,
          item.correo,
          item.celular,
          item.equipoNombre,
          item.placaActivo,
          item.serialEquipo,
          item.marca,
          item.modelo,
          item.marcaModeloDetalle,
          item.centroOperativo,
          item.ubicacion,
          item.procesador,
          item.memoriaRam,
          item.almacenamiento,
          item.propietario,
          item.fechaEntrega,
          item.observaciones,
          // Combos y sus tres series: SerieCaja ("Serie de la caja"), SerieTeclado y SerieMouse
          item.comboEntregado,
          item.serieCaja,
          item.serieTeclado,
          item.serieMouse,
          // Series: SerieDiadema, SerieMouse y SerieTeclado (Serie del equipo = SERIAL, arriba).
          ...item.perifericos.map((p) => `${p.nombre} ${p.serial}`),
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(effectiveSearch)) {
          return false;
        }
      }
      if (centroFilter && item.centroOperativo !== centroFilter) {
        return false;
      }
      if (ubicacionFilter && item.ubicacion !== ubicacionFilter) {
        return false;
      }
      if (
        estadoEntregaFilter &&
        (item.estadoEntrega || 'Activa') !== estadoEntregaFilter
      ) {
        return false;
      }
      if (filtroActa === 'firmadas' && !mapaActas[item.id]) {
        return false;
      }
      if (filtroActa === 'pendientes' && Boolean(mapaActas[item.id])) {
        return false;
      }
      return true;
    });
  }, [
    entregas,
    effectiveSearch,
    centroFilter,
    ubicacionFilter,
    estadoEntregaFilter,
    filtroActa,
    mapaActas,
  ]);

  const pageCount = Math.max(
    1,
    Math.ceil(filteredEntregas.length / rowsPerPage)
  );
  const activePage = Math.min(currentPage, pageCount);
  const visibleEntregas = filteredEntregas.slice(
    (activePage - 1) * rowsPerPage,
    activePage * rowsPerPage
  );

  const handleResetFilters = () => {
    setSearchQuery('');
    setCentroFilter('');
    setUbicacionFilter('');
    setEstadoEntregaFilter('');
    setFiltroActa('todas');
    setCurrentPage(1);
    onTriggerToast(
      'Filtros restablecidos',
      'Mostrando todos los expedientes de entrega registrados.',
      'filter_alt_off'
    );
  };

  const totalEntregados = entregas.length;
  const entregasConCorreo = entregas.filter((item) => item.correo).length;
  const equiposConPlaca = entregas.filter((item) => item.placaActivo).length;
  const stockCount = perifericosDisponiblesCount;

  const totalActasFirmadas = useMemo(() => {
    return entregas.filter((e) => Boolean(mapaActas[e.id])).length;
  }, [entregas, mapaActas]);

  const totalActasPendientes = entregas.length - totalActasFirmadas;
  const porcentajeActasFirmadas =
    entregas.length > 0
      ? Math.round((totalActasFirmadas / entregas.length) * 100)
      : 0;

  const resumenSeguimiento = useMemo(() => {
    const ahora = new Date();
    let borrador = 0;
    let pendiente = 0;
    let enviadasMes = 0;
    for (const item of entregas) {
      if (esEstadoBorrador(item)) borrador += 1;
      if (esEstadoPendienteFirma(item)) pendiente += 1;
      if (fueEnviadaEsteMes(item, ahora)) enviadasMes += 1;
    }
    return { borrador, pendiente, enviadasMes };
  }, [entregas]);

  const busquedaSeguimientoEfectiva = (
    busquedaSeguimiento || globalSearch
  )
    .trim()
    .toLowerCase();

  const actasSeguimientoFiltradas = useMemo(() => {
    const ahora = new Date();
    const filtradas = entregas.filter((item) => {
      if (filtroSeguimiento === 'borrador' && !esEstadoBorrador(item)) {
        return false;
      }
      if (
        filtroSeguimiento === 'pendiente' &&
        !esEstadoPendienteFirma(item)
      ) {
        return false;
      }
      if (
        filtroSeguimiento === 'enviadas-mes' &&
        !fueEnviadaEsteMes(item, ahora)
      ) {
        return false;
      }
      if (busquedaSeguimientoEfectiva) {
        const texto = [
          item.responsable,
          item.correo,
          item.correoColaborador,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!texto.includes(busquedaSeguimientoEfectiva)) {
          return false;
        }
      }
      return true;
    });

    return [...filtradas].sort((a, b) => {
      const prioA = esEstadoPendienteFirma(a)
        ? 0
        : esEstadoBorrador(a)
          ? 1
          : 2;
      const prioB = esEstadoPendienteFirma(b)
        ? 0
        : esEstadoBorrador(b)
          ? 1
          : 2;
      if (prioA !== prioB) return prioA - prioB;

      const timeA = timestampParaOrden(a);
      const timeB = timestampParaOrden(b);
      if (timeA !== timeB) return timeA - timeB;

      return (Number(a.id) || 0) - (Number(b.id) || 0);
    });
  }, [entregas, filtroSeguimiento, busquedaSeguimientoEfectiva]);

  const alternarFiltroTarjeta = (nuevoFiltro: FiltroSeguimientoActa) => {
    setFiltroSeguimiento((actual) =>
      actual === nuevoFiltro ? 'todos' : nuevoFiltro
    );
  };

  const abrirPdfRuta = (rutaPdf: string) => {
    const url = construirUrlRutaPdf(rutaPdf);
    if (!url) return;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const abrirEntregaSeguimiento = (entrega: EntregaEquipo) => {
    if (permisos.generarActa) {
      onDescargarActa(entrega, 'generar');
    } else {
      setSelectedEntrega(entrega);
    }
  };

  const handleDescargarFirmadaDirecta = async (
    acta: RegistroActaFirmada,
    entrega?: EntregaEquipo
  ) => {
    try {
      setDescargandoActaId(acta.id);
      await descargarActaFirmada(acta, entrega);
      onTriggerToast(
        'Acta firmada descargada',
        `Se descargó "${acta.nombreArchivo}".`,
        'picture_as_pdf'
      );
    } catch (err) {
      onTriggerToast(
        'Error al descargar',
        err instanceof Error ? err.message : 'No se pudo descargar el acta.',
        'error'
      );
    } finally {
      setDescargandoActaId(null);
    }
  };

  const cellPadding = denseMode
    ? 'py-2.5 px-space-md'
    : 'py-space-md px-space-md';

  return (
    <div className="flex flex-col w-full max-w-full min-w-0 pb-margin-desktop">
      {/* PAGE HEADER & ACTION BAR */}
      <section className="flex flex-col gap-space-lg mb-space-xl pt-space-md">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-space-lg">
          <div className="flex flex-col min-w-0">
            <h1 className="font-display-lg text-display-lg text-brand-black font-bold tracking-tight">
              Relación de Entrega de Equipos
            </h1>
            <p className="font-body-base text-body-base text-on-surface-variant">
              Control institucional de asignaciones, hardware corporativo y
              periféricos.
            </p>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-col items-start xl:items-end gap-1 self-start xl:self-auto shrink-0">
            <div className="flex flex-wrap items-center gap-space-md">
              {/* Botón Exportar oculto sin borrar ni implementar */}
              <button
                type="button"
                className="hidden items-center gap-space-sm h-10 px-space-md rounded-lg bg-surface-container-lowest text-on-surface border border-surface-container-highest font-title-sm text-title-sm"
              >
                <span className="material-symbols-outlined text-[18px]">
                  download
                </span>
                <span>Exportar</span>
              </button>

              <button
                type="button"
                disabled={actualizando}
                onClick={() => void handleActualizarDatos()}
                className="inline-flex items-center gap-space-sm h-10 px-space-md rounded-lg bg-surface-container-lowest text-on-surface hover:bg-surface-container border border-surface-container-highest font-title-sm text-title-sm font-semibold transition-all duration-150 shadow-xs focus:outline-none focus:ring-2 focus:ring-brand-green-dark disabled:opacity-60 disabled:cursor-not-allowed"
              >
                <span
                  className={`material-symbols-outlined text-[18px] text-primary ${
                    actualizando ? 'animate-spin' : ''
                  }`}
                >
                  refresh
                </span>
                <span>Actualizar</span>
              </button>

              {permisos.crearEntrega && (
                <button
                  type="button"
                  onClick={() => onNavigate('nueva-entrega')}
                  className="inline-flex items-center gap-space-sm h-10 px-space-lg rounded-lg bg-brand-green text-brand-black hover:bg-brand-green-dark border border-brand-green-dark/30 font-bold transition-all duration-150 shadow-sm focus:outline-none focus:ring-2 focus:ring-brand-green-dark focus:ring-offset-2"
                >
                  <span className="material-symbols-outlined text-[20px]">
                    add_circle
                  </span>
                  <span className="font-title-sm text-title-sm font-bold">
                    Nueva Entrega
                  </span>
                </button>
              )}
            </div>
            <span className="text-[11px] font-body-sm text-on-surface-variant">
              Última actualización:{' '}
              {formatearHoraActualizacion(ultimaActualizacion)}
            </span>
          </div>
        </div>

        {/* Pestañas internas de Relación de Entregas */}
        <div
          role="tablist"
          aria-label="Vistas de Relación de Entregas"
          className="flex border-b border-surface-container gap-2 pt-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={pestanaActiva === 'entregas'}
            onClick={() => setPestanaActiva('entregas')}
            className={`inline-flex items-center gap-2 border-b-2 py-2.5 px-4 font-title-sm text-body-sm transition-colors ${
              pestanaActiva === 'entregas'
                ? 'border-brand-green-dark text-brand-black bg-surface-container-lowest rounded-t-lg shadow-2xs font-bold'
                : 'border-transparent text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low font-semibold'
            }`}
          >
            <span className="material-symbols-outlined text-[18px]">
              inventory_2
            </span>
            <span>Entregas</span>
            <span
              className={`px-2 py-0.5 rounded-full font-code-mono text-[11px] ${
                pestanaActiva === 'entregas'
                  ? 'bg-secondary-container text-on-secondary-fixed font-bold'
                  : 'bg-surface-container-high text-on-surface-variant'
              }`}
            >
              {entregas.length}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={pestanaActiva === 'seguimiento-actas'}
            onClick={() => setPestanaActiva('seguimiento-actas')}
            className={`inline-flex items-center gap-2 border-b-2 py-2.5 px-4 font-title-sm text-body-sm transition-colors ${
              pestanaActiva === 'seguimiento-actas'
                ? 'border-brand-green-dark text-brand-black bg-surface-container-lowest rounded-t-lg shadow-2xs font-bold'
                : 'border-transparent text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low font-semibold'
            }`}
          >
            <span className="material-symbols-outlined text-[18px]">
              pending_actions
            </span>
            <span>Seguimiento de actas</span>
            <span
              className={`px-2 py-0.5 rounded-full font-code-mono text-[11px] ${
                resumenSeguimiento.pendiente > 0
                  ? 'bg-amber-100 text-amber-800 border border-amber-200 font-bold'
                  : 'bg-surface-container-high text-on-surface-variant'
              }`}
            >
              {resumenSeguimiento.pendiente}
            </span>
          </button>
        </div>

        {errorActualizacion && (
          <div
            role="alert"
            className="flex items-start justify-between gap-2.5 px-4 py-3 rounded-xl bg-error-container/70 border border-error/30 text-on-error-container font-body-sm text-body-sm"
          >
            <div className="flex items-start gap-2.5">
              <span className="material-symbols-outlined text-[20px] text-error shrink-0 mt-0.5">
                error
              </span>
              <div>
                <span>
                  No se pudo actualizar desde SharePoint: {errorActualizacion}
                </span>
                {detalleErrorActualizacion && (
                  <div className="mt-1">
                    <VerDetallesError detalle={detalleErrorActualizacion} />
                  </div>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setErrorActualizacion(null);
                setDetalleErrorActualizacion(null);
              }}
              className="text-on-error-container hover:opacity-80 font-bold px-2"
              aria-label="Cerrar mensaje de error"
            >
              ✕
            </button>
          </div>
        )}

        {advertenciaParcial && (
          <div
            role="status"
            className="flex items-center gap-2.5 px-4 py-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 font-body-sm text-body-sm"
          >
            <span className="material-symbols-outlined text-[20px] text-amber-700 shrink-0">
              warning
            </span>
            <span>{advertenciaParcial}</span>
          </div>
        )}

        {pestanaActiva === 'entregas' && (
          /* FILTER TOOLBAR PANEL */
          <div className="bg-surface-container-lowest rounded-xl p-space-md shadow-sm flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-space-md border border-surface-container">
          {/* Search Input Container */}
          <div className="relative flex-1 min-w-[280px]">
            <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-outline text-[20px] pointer-events-none">
              search
            </span>
            <input
              id="table-search"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar por responsable, placa, serie del equipo, serie de la caja, diadema, teclado o mouse..."
              className="w-full h-10 pl-10 pr-24 bg-surface-container-low rounded-lg text-body-base text-on-surface placeholder:text-outline border border-transparent focus:border-brand-green-dark focus:bg-surface-container-lowest focus:outline-none focus:ring-2 focus:ring-brand-green/30 transition-all"
            />
            <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
              <kbd className="px-1.5 py-0.5 rounded bg-surface-container-highest text-on-surface-variant font-code-mono text-code-mono shadow-xs">
                Ctrl
              </kbd>
              <kbd className="px-1.5 py-0.5 rounded bg-surface-container-highest text-on-surface-variant font-code-mono text-code-mono shadow-xs">
                K
              </kbd>
            </div>
          </div>

          {/* Quick Filter Dropdowns */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-space-sm">
            {/* Centro Operativo */}
            <div className="relative min-w-[170px] flex-1 sm:flex-initial">
              <select
                value={centroFilter}
                onChange={(e) => setCentroFilter(e.target.value)}
                aria-label="Filtrar por Centro Operativo"
                className="w-full h-10 pl-3 pr-8 bg-surface-container-low rounded-lg text-body-sm text-on-surface font-title-sm appearance-none border border-transparent focus:border-brand-green-dark focus:outline-none focus:ring-2 focus:ring-brand-green/30 cursor-pointer"
              >
                <option value="">Centro: Todos</option>
                {centrosDisponibles.map((centro) => (
                  <option key={centro} value={centro}>
                    {centro}
                  </option>
                ))}
              </select>
              <span className="material-symbols-outlined absolute right-2.5 top-1/2 -translate-y-1/2 text-outline pointer-events-none text-[18px]">
                expand_more
              </span>
            </div>

            {/* Ubicación */}
            <div className="relative min-w-[175px] flex-1 sm:flex-initial">
              <select
                value={ubicacionFilter}
                onChange={(e) => setUbicacionFilter(e.target.value)}
                aria-label="Filtrar por Ubicación"
                className="w-full h-10 pl-3 pr-8 bg-surface-container-low rounded-lg text-body-sm text-on-surface font-title-sm appearance-none border border-transparent focus:border-brand-green-dark focus:outline-none focus:ring-2 focus:ring-brand-green/30 cursor-pointer"
              >
                <option value="">Ubicación: Todas</option>
                {ubicacionesDisponibles.map((ubicacion) => (
                  <option key={ubicacion} value={ubicacion}>
                    {ubicacion}
                  </option>
                ))}
              </select>
              <span className="material-symbols-outlined absolute right-2.5 top-1/2 -translate-y-1/2 text-outline pointer-events-none text-[18px]">
                expand_more
              </span>
            </div>

            {/* Estado de Entrega (PASO 5.8) */}
            <div className="relative min-w-[170px] flex-1 sm:flex-initial">
              <select
                value={estadoEntregaFilter}
                onChange={(e) => {
                  setEstadoEntregaFilter(
                    e.target.value as '' | EstadoEntrega
                  );
                  setCurrentPage(1);
                }}
                aria-label="Filtrar por Estado de Entrega"
                className="w-full h-10 pl-3 pr-8 bg-surface-container-low rounded-lg text-body-sm text-on-surface font-title-sm appearance-none border border-transparent focus:border-brand-green-dark focus:outline-none focus:ring-2 focus:ring-brand-green/30 cursor-pointer"
              >
                <option value="">Entrega: Todas</option>
                <option value="Activa">Entrega: Activa</option>
                <option value="Devuelta parcial">Entrega: Devuelta parcial</option>
                <option value="Devuelta">Entrega: Devuelta</option>
                <option value="Anulada">Entrega: Anulada</option>
              </select>
              <span className="material-symbols-outlined absolute right-2.5 top-1/2 -translate-y-1/2 text-outline pointer-events-none text-[18px]">
                expand_more
              </span>
            </div>

            {/* Estado de Acta Firmada */}
            <div className="relative min-w-[170px] flex-1 sm:flex-initial">
              <select
                value={filtroActa}
                onChange={(e) => {
                  setFiltroActa(e.target.value as FiltroEstadoActa);
                  setCurrentPage(1);
                }}
                aria-label="Filtrar por Estado de Acta"
                className="w-full h-10 pl-3 pr-8 bg-surface-container-low rounded-lg text-body-sm text-on-surface font-title-sm appearance-none border border-transparent focus:border-brand-green-dark focus:outline-none focus:ring-2 focus:ring-brand-green/30 cursor-pointer"
              >
                <option value="todas">Actas: Todas ({entregas.length})</option>
                <option value="firmadas">
                  Actas: Firmadas ({totalActasFirmadas})
                </option>
                <option value="pendientes">
                  Actas: Pendientes ({totalActasPendientes})
                </option>
              </select>
              <span className="material-symbols-outlined absolute right-2.5 top-1/2 -translate-y-1/2 text-outline pointer-events-none text-[18px]">
                expand_more
              </span>
            </div>

            {/* Reset Button */}
            <button
              type="button"
              onClick={handleResetFilters}
              className="h-10 w-10 flex items-center justify-center rounded-lg bg-surface-container-low hover:bg-surface-container text-on-surface-variant transition-colors shrink-0"
              title="Restablecer filtros"
            >
              <span className="material-symbols-outlined text-[20px]">
                filter_alt_off
              </span>
            </button>
          </div>
        </div>
        )}
      </section>

      {pestanaActiva === 'entregas' ? (
        <>
          {/* METRIC CARDS ROW (KPIS) */}
          <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-gutter-desktop mb-space-xl">
        {/* Card 1 */}
        <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm flex flex-col justify-between hover:shadow-md transition-shadow border border-surface-container">
          <div className="flex items-start justify-between">
            <div className="flex flex-col">
              <span className="font-label-caps text-label-caps uppercase text-outline tracking-wider">
                Total Equipos Entregados
              </span>
              <span className="font-stat-lg text-stat-lg text-on-surface tracking-tight mt-1 tabular-nums">
                {totalEntregados.toLocaleString('es-CO')}
              </span>
            </div>
            <div className="w-10 h-10 rounded-lg bg-primary-fixed flex items-center justify-center text-primary shrink-0">
              <span className="material-symbols-outlined text-[22px]">
                laptop_chromebook
              </span>
            </div>
          </div>
          <div className="flex items-center justify-between gap-1.5 mt-4 pt-3 bg-surface-container-low/50 -mx-5 -mb-5 px-5 py-2.5 rounded-b-xl text-[12px]">
            <div className="flex items-center gap-1.5">
              <span className="material-symbols-outlined text-primary text-[16px]">
                check_circle
              </span>
              <span className="font-body-sm text-body-sm text-primary font-semibold">
                {totalEntregados} registros
              </span>
            </div>
            <div className="flex items-center gap-1 font-semibold text-on-surface-variant font-code-mono">
              <span className="text-emerald-700">
                {totalActasFirmadas} firmadas ({porcentajeActasFirmadas}%)
              </span>
            </div>
          </div>
        </div>

        {/* Card 2 */}
        <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm flex flex-col justify-between hover:shadow-md transition-shadow border border-surface-container">
          <div className="flex items-start justify-between">
            <div className="flex flex-col">
              <span className="font-label-caps text-label-caps uppercase text-outline tracking-wider">
                Entregas con correo
              </span>
              <span className="font-stat-lg text-stat-lg text-on-surface tracking-tight mt-1 tabular-nums">
                {entregasConCorreo.toLocaleString('es-CO')}
              </span>
            </div>
            <div className="w-10 h-10 rounded-lg bg-emerald-100 flex items-center justify-center text-emerald-800 shrink-0">
              <span className="material-symbols-outlined text-[22px]">
                mail
              </span>
            </div>
          </div>
          <div className="flex items-center gap-1.5 mt-4 pt-3 bg-surface-container-low/50 -mx-5 -mb-5 px-5 py-2.5 rounded-b-xl">
            <span className="material-symbols-outlined text-emerald-700 text-[16px]">
              mail
            </span>
            <span className="font-body-sm text-body-sm text-emerald-800 font-semibold">
              {entregasConCorreo} con correo registrado
            </span>
          </div>
        </div>

        {/* Card 3 */}
        <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm flex flex-col justify-between hover:shadow-md transition-shadow border border-surface-container">
          <div className="flex items-start justify-between">
            <div className="flex flex-col">
              <span className="font-label-caps text-label-caps uppercase text-outline tracking-wider">
                Equipos con placa
              </span>
              <span className="font-stat-lg text-stat-lg text-on-surface tracking-tight mt-1 tabular-nums">
                {equiposConPlaca.toLocaleString('es-CO')}
              </span>
            </div>
            <div className="w-10 h-10 rounded-lg bg-amber-100 flex items-center justify-center text-amber-800 shrink-0">
              <span className="material-symbols-outlined text-[22px]">
                devices
              </span>
            </div>
          </div>
          <div className="flex items-center gap-1.5 mt-4 pt-3 bg-surface-container-low/50 -mx-5 -mb-5 px-5 py-2.5 rounded-b-xl">
            <span className="material-symbols-outlined text-amber-700 text-[16px]">
              inventory_2
            </span>
            <span className="font-body-sm text-body-sm text-amber-800 font-semibold">
              {equiposConPlaca} con placa de activo
            </span>
          </div>
        </div>

        {/* Card 4 */}
        <div
          onClick={() => onNavigate('inventario-de-perifericos')}
          className="bg-surface-container-lowest rounded-xl p-5 shadow-sm flex flex-col justify-between hover:shadow-md transition-shadow border border-surface-container cursor-pointer"
        >
          <div className="flex items-start justify-between">
            <div className="flex flex-col">
              <span className="font-label-caps text-label-caps uppercase text-outline tracking-wider">
                Unidades en Stock
              </span>
              <span className="font-stat-lg text-stat-lg text-on-surface tracking-tight mt-1 tabular-nums">
                {stockCount}
              </span>
            </div>
            <div className="w-10 h-10 rounded-lg bg-secondary-container flex items-center justify-center text-on-secondary-fixed shrink-0">
              <span className="material-symbols-outlined text-[22px]">
                inventory_2
              </span>
            </div>
          </div>
          <div className="flex items-center justify-between mt-4 pt-3 bg-surface-container-low/50 -mx-5 -mb-5 px-5 py-2.5 rounded-b-xl">
            <span className="font-body-sm text-body-sm text-on-surface-variant truncate">
              {stockCount} unidades disponibles en Inventario_Stock
            </span>
          </div>
        </div>
      </section>

      {/* MAIN RECORDS PRESENTATION (ENTERPRISE MASTER TABLE) */}
      <section className="bg-surface-container-lowest rounded-xl shadow-sm flex flex-col overflow-hidden border border-surface-container w-full max-w-full min-w-0">
        {/* Table Header Utility Bar */}
        <div className="p-space-md bg-surface-container-lowest flex items-center justify-between">
          <div className="flex items-center gap-space-md flex-wrap">
            <span className="font-title-md text-title-md text-on-surface tracking-tight">
              Expedientes de Asignación y Entrega
            </span>
            <span className="px-2.5 py-0.5 rounded-full bg-surface-container-high font-label-caps text-label-caps text-on-surface-variant font-semibold">
              Mostrando {filteredEntregas.length} de{' '}
              {totalEntregados.toLocaleString('es-CO')} registros
            </span>
          </div>
          <div className="flex items-center gap-space-sm text-outline font-body-sm">
            <button
              type="button"
              disabled={actualizando}
              onClick={() => void handleActualizarDatos()}
              className="p-1.5 rounded hover:bg-surface-container text-on-surface-variant transition-colors disabled:opacity-40"
              title="Actualizar datos"
            >
              <span
                className={`material-symbols-outlined text-[18px] ${
                  actualizando ? 'animate-spin' : ''
                }`}
              >
                sync
              </span>
            </button>
            <button
              type="button"
              onClick={() => setDenseMode((d) => !d)}
              className={`p-1.5 rounded hover:bg-surface-container transition-colors ${
                denseMode
                  ? 'bg-secondary-container text-primary'
                  : 'text-on-surface-variant'
              }`}
              title="Alternar densidad compacta"
            >
              <span className="material-symbols-outlined text-[18px]">
                density_medium
              </span>
            </button>
          </div>
        </div>

        {/* Responsive Scrollable Data Grid */}
        <div className="overflow-x-auto w-full max-w-full min-w-0">
          <table className="w-full text-left border-collapse min-w-[840px] lg:min-w-[960px]">
            <thead>
              <tr className="bg-surface-container-low text-brand-black font-bold font-label-caps text-label-caps uppercase tracking-wider border-b border-outline-variant/30">
                <th className="py-3.5 px-space-md w-[28%] min-w-[200px]">
                  Empleado &amp; Responsable
                </th>
                <th className="py-3.5 px-space-md w-[30%] min-w-[220px]">
                  Equipo Principal &amp; Especificaciones
                </th>
                <th className="py-3.5 px-space-md w-[24%] min-w-[190px]">
                  Periféricos Asignados
                </th>
                <th className="py-3.5 px-space-md w-[18%] min-w-[160px] text-right">
                  Entrega &amp; Acciones
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-container">
              {filteredEntregas.length === 0 ? (
                <tr>
                  <td
                    colSpan={4}
                    className="py-12 px-space-md text-center text-on-surface-variant"
                  >
                    <div className="flex flex-col items-center gap-2">
                      <span className="material-symbols-outlined text-[34px] text-outline">
                        search_off
                      </span>
                      <span className="font-title-sm text-title-sm text-brand-black font-semibold">
                        No se encontraron entregas con los filtros seleccionados
                      </span>
                      <button
                        type="button"
                        onClick={handleResetFilters}
                        className="mt-1 px-3.5 py-1.5 rounded-lg bg-surface-container text-brand-black hover:bg-brand-green-50 hover:text-brand-green-dark border border-outline-variant/30 hover:border-brand-green-dark/40 font-title-sm text-body-sm font-semibold transition-all focus:outline-none focus:ring-2 focus:ring-brand-green-dark"
                      >
                        Restablecer filtros
                      </button>
                    </div>
                  </td>
                </tr>
              ) : (
                visibleEntregas.map((row) => (
                  <tr
                    key={row.id}
                    className="transition-colors group hover:bg-surface-container-low/60"
                  >
                    {/* Col 1: Empleado & Responsable */}
                    <td className={`${cellPadding} align-top`}>
                      <div className="flex items-start gap-space-md">
                        <div
                          className={`w-10 h-10 rounded-full ${row.avatarBgClass} ${row.avatarTextClass} font-headline-sm text-headline-sm flex items-center justify-center shrink-0 shadow-xs`}
                        >
                          {row.iniciales}
                        </div>
                        <div className="flex flex-col min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <button
                              type="button"
                              onClick={() => setSelectedEntrega(row)}
                              className="font-title-sm text-title-sm text-on-surface font-semibold truncate hover:text-primary transition-colors text-left"
                              title={row.responsable}
                            >
                              {row.responsable}
                            </button>
                            {row.cedula && (
                              <span className="px-1.5 py-0.5 rounded bg-surface-container-highest text-on-surface-variant font-code-mono text-code-mono">
                                CC {row.cedula}
                              </span>
                            )}
                          </div>
                          <span
                            className="font-body-sm text-body-sm text-primary font-medium mt-0.5 truncate"
                            title={row.cargo}
                          >
                            {row.cargo}
                          </span>
                          {row.correo && (
                            <div className="flex items-center gap-2 text-on-surface-variant font-body-sm text-body-sm mt-1">
                              <span className="material-symbols-outlined text-[14px] text-outline">
                                mail
                              </span>
                              <a
                                className="hover:text-primary transition-colors truncate"
                                href={`mailto:${row.correo}`}
                                title={row.correo}
                              >
                                {row.correo}
                              </a>
                            </div>
                          )}
                          {row.celular && (
                            <div className="flex items-center gap-2 text-outline font-body-sm text-body-sm mt-0.5">
                              <span className="material-symbols-outlined text-[14px]">
                                call
                              </span>
                              <span>{row.celular}</span>
                            </div>
                          )}
                          {(row.centroOperativo || row.ubicacion) && (
                            <div className="flex flex-wrap items-center gap-1.5 mt-2">
                              {row.centroOperativo && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-secondary-container text-on-secondary-fixed font-label-caps text-label-caps">
                                  <span className="material-symbols-outlined text-[12px]">
                                    {row.centroIcono}
                                  </span>
                                  {row.centroOperativo}
                                </span>
                              )}
                              {row.ubicacion && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-surface-container-high text-on-surface-variant font-label-caps text-label-caps">
                                  <span className="material-symbols-outlined text-[12px]">
                                    {row.ubicacionIcono}
                                  </span>
                                  {row.ubicacion}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>

                    {/* Col 2: Equipo Principal & Specs */}
                    <td className={`${cellPadding} align-top`}>
                      <div className="flex flex-col">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <span className="material-symbols-outlined text-primary text-[18px]">
                              {row.equipoIcono}
                            </span>
                            <span className="font-title-sm text-title-sm text-on-surface font-bold">
                              {row.equipoNombre}
                            </span>
                          </div>
                          {row.placaActivo && (
                            <span className="px-2 py-0.5 rounded bg-surface-container-low text-primary font-code-mono text-code-mono font-semibold">
                              {row.placaActivo}
                            </span>
                          )}
                        </div>
                        {(row.serialEquipo || row.marcaModeloDetalle) && (
                          <div className="flex flex-wrap items-center gap-2 text-body-sm text-on-surface-variant mt-0.5 font-code-mono">
                            {row.serialEquipo && (
                              <span>Serie del equipo: {row.serialEquipo}</span>
                            )}
                            {row.serialEquipo && row.marcaModeloDetalle && (
                              <span className="text-outline-variant">·</span>
                            )}
                            {row.marcaModeloDetalle && (
                              <span className="text-outline">
                                {row.marcaModeloDetalle}
                              </span>
                            )}
                          </div>
                        )}
                        {row.propietario && (
                          <div className="flex items-center gap-1 text-label-caps text-label-caps text-secondary font-medium mt-1">
                            <span className="material-symbols-outlined text-[14px]">
                              {row.adquisicionIcono}
                            </span>
                            <span>{row.propietario}</span>
                          </div>
                        )}
                        {(row.procesador ||
                          row.memoriaRam ||
                          row.almacenamiento) && (
                          <div className="flex flex-wrap gap-1.5 mt-2.5">
                            {row.procesador && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-surface-container-low text-on-surface-variant font-code-mono text-code-mono">
                                <span className="material-symbols-outlined text-[13px] text-outline">
                                  memory
                                </span>
                                {row.procesador}
                              </span>
                            )}
                            {row.memoriaRam && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-surface-container-low text-on-surface-variant font-code-mono text-code-mono">
                                <span className="material-symbols-outlined text-[13px] text-outline">
                                  storage
                                </span>
                                {row.memoriaRam}
                              </span>
                            )}
                            {row.almacenamiento && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-surface-container-low text-on-surface-variant font-code-mono text-code-mono">
                                <span className="material-symbols-outlined text-[13px] text-outline">
                                  hard_drive
                                </span>
                                {row.almacenamiento}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </td>

                    {/* Col 3: Periféricos Asignados */}
                    <td className={`${cellPadding} align-top`}>
                      <div className="flex flex-col gap-1.5">
                        {row.comboEntregado && (
                          <div className="flex flex-col gap-1 px-2.5 py-1.5 rounded-lg bg-surface-container-low text-on-surface text-body-sm border border-surface-container">
                            <div className="flex items-center gap-1.5">
                              <span className="material-symbols-outlined text-[16px] text-primary">
                                inventory_2
                              </span>
                              <span className="font-semibold text-primary truncate">
                                Combo: {row.comboEntregado}
                              </span>
                            </div>
                            <div className="flex flex-col gap-0.5 text-[11px] font-code-mono text-on-surface-variant">
                              {row.serieCaja && (
                                <div className="flex items-center justify-between gap-1">
                                  <span className="text-outline">Serie de la caja:</span>
                                  <span className="rounded bg-secondary-container/70 px-1 py-0.2 text-on-secondary-fixed font-semibold">
                                    {row.serieCaja}
                                  </span>
                                </div>
                              )}
                              {row.serieTeclado && (
                                <div className="flex items-center justify-between gap-1">
                                  <span className="text-outline">Teclado:</span>
                                  <span className="rounded bg-surface-container-highest px-1 py-0.2 text-on-surface font-semibold">
                                    {row.serieTeclado}
                                  </span>
                                </div>
                              )}
                              {row.serieMouse && (
                                <div className="flex items-center justify-between gap-1">
                                  <span className="text-outline">Mouse:</span>
                                  <span className="rounded bg-surface-container-highest px-1 py-0.2 text-on-surface font-semibold">
                                    {row.serieMouse}
                                  </span>
                                </div>
                              )}
                            </div>
                          </div>
                        )}
                        {(() => {
                          const perifsAMostrar = row.comboEntregado
                            ? row.perifericos.filter(
                                (p) =>
                                  p.categoria !== 'teclado' &&
                                  p.categoria !== 'mouse'
                              )
                            : row.perifericos;

                          if (perifsAMostrar.length === 0 && !row.comboEntregado) {
                            return (
                              <span className="font-body-sm text-outline italic">
                                Sin periféricos
                              </span>
                            );
                          }

                          return perifsAMostrar.map((per, idx) => (
                            <div
                              key={`${row.id}-${per.categoria}-${idx}`}
                              className="inline-flex items-center gap-1.5 px-2 py-1 rounded bg-surface-container-low text-on-surface text-body-sm"
                            >
                              <span
                                className={`material-symbols-outlined text-[16px] ${
                                  idx === 0 && !row.comboEntregado
                                    ? 'text-primary'
                                    : 'text-secondary'
                                }`}
                              >
                                {per.icono}
                              </span>
                              <span className="font-medium truncate">
                                {per.nombre}
                              </span>
                              {per.serial && (
                                <span className="px-1.5 py-0.5 rounded bg-secondary-container/70 text-on-secondary-fixed font-code-mono text-code-mono ml-auto shrink-0">
                                  {per.serial}
                                </span>
                              )}
                            </div>
                          ));
                        })()}
                      </div>
                    </td>

                    {/* Col 4: Fecha y acciones */}
                    <td className={`${cellPadding} align-top text-right`}>
                      <div className="flex flex-col items-end gap-1.5">
                        <div className="flex items-center gap-1 font-title-sm text-title-sm text-on-surface-variant">
                          <span className="material-symbols-outlined text-[16px] text-outline">
                            event
                          </span>
                          <span>{row.fechaEntrega || '—'}</span>
                        </div>

                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                              (row.estadoEntrega || 'Activa') === 'Activa'
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : row.estadoEntrega === 'Devuelta parcial'
                                  ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                  : row.estadoEntrega === 'Devuelta'
                                    ? 'bg-sky-50 text-sky-700 border border-sky-200'
                                    : 'bg-rose-50 text-rose-700 border border-rose-200'
                            }`}
                          >
                            {row.estadoEntrega || 'Activa'}
                          </span>
                          <EstadoFirmaBadge estado={row.estadoFirma} />
                        </div>

                        {row.estadoFirma === 'Firmado' && (
                          <span
                            className="max-w-[230px] text-right text-[11px] leading-tight text-emerald-800"
                            title={`Firmado por ${row.firmadoPor || '—'}${
                              row.fechaFirma
                                ? ` el ${formatearFechaFirma(row.fechaFirma)}`
                                : ''
                            }`}
                          >
                            Firmado por {row.firmadoPor || '—'}
                            {row.fechaFirma
                              ? ` · ${formatearFechaFirma(row.fechaFirma)}`
                              : ''}
                          </span>
                        )}

                        {/* Indicador de estado del acta firmada */}
                        {mapaActas[row.id] ? (
                          <button
                            type="button"
                            onClick={() => onDescargarActa(row, 'firmada')}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-semibold hover:bg-emerald-100 transition-colors"
                            title={`Acta firmada V${mapaActas[row.id].version} cargada el ${new Date(mapaActas[row.id].fechaSubida).toLocaleDateString('es-CO')}. Clic para ver expediente.`}
                          >
                            <span className="material-symbols-outlined text-[13px] text-emerald-600">
                              verified
                            </span>
                            <span>Firmada (V{mapaActas[row.id].version})</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onDescargarActa(row, 'firmada')}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-semibold hover:bg-amber-100 transition-colors"
                            title="Acta pendiente de firma. Clic para cargar documento firmado."
                          >
                            <span className="material-symbols-outlined text-[13px] text-amber-600">
                              schedule
                            </span>
                            <span>Pendiente firma</span>
                          </button>
                        )}

                        <div className="flex flex-wrap items-center justify-end gap-1.5 mt-1">
                          {onAbrirFichaTecnica &&
                            (row.placaActivo || row.serialEquipo) && (
                              <button
                                type="button"
                                onClick={() =>
                                  onAbrirFichaTecnica({
                                    modo: 'equipo',
                                    consulta:
                                      row.placaActivo || row.serialEquipo,
                                  })
                                }
                                className="inline-flex h-7 items-center gap-1 rounded px-2 bg-brand-green-50 hover:bg-brand-green/20 text-brand-green-action font-body-sm text-[12px] font-semibold border border-brand-green-dark/25 transition-colors cursor-pointer"
                                title="Ver ficha técnica completa del equipo"
                                aria-label={`Ver ficha técnica de ${row.placaActivo || row.serialEquipo}`}
                              >
                                <span className="material-symbols-outlined text-[15px]">
                                  description
                                </span>
                                <span>Ficha</span>
                              </button>
                            )}
                          {permisos.generarActa && (
                            <>
                              <button
                                type="button"
                                onClick={() => onDescargarActa(row, 'generar')}
                                className="inline-flex h-7 items-center gap-1 rounded px-2 bg-surface-container-low hover:bg-secondary-container text-primary font-body-sm text-[12px] font-semibold border border-surface-container-highest transition-colors"
                                title="Generar y descargar acta borrador en PDF"
                                aria-label={`Generar acta borrador de ${row.responsable}`}
                              >
                                <span className="material-symbols-outlined text-[15px]">
                                  picture_as_pdf
                                </span>
                                <span>Acta</span>
                              </button>

                              {mapaActas[row.id] ? (
                                <button
                                  type="button"
                                  disabled={
                                    descargandoActaId === mapaActas[row.id].id
                                  }
                                  onClick={() =>
                                    void handleDescargarFirmadaDirecta(
                                      mapaActas[row.id],
                                      row
                                    )
                                  }
                                  className="inline-flex h-7 items-center gap-1 rounded px-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-body-sm text-[12px] font-semibold border border-emerald-200 transition-colors disabled:opacity-50"
                                  title="Descargar acta firmada directamente"
                                  aria-label={`Descargar acta firmada de ${row.responsable}`}
                                >
                                  <span
                                    className={`material-symbols-outlined text-[15px] text-emerald-700 ${
                                      descargandoActaId === mapaActas[row.id].id
                                        ? 'animate-spin'
                                        : ''
                                    }`}
                                  >
                                    {descargandoActaId === mapaActas[row.id].id
                                      ? 'sync'
                                      : 'download'}
                                  </span>
                                  <span>Firmada</span>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onDescargarActa(row, 'firmada')
                                  }
                                  className="inline-flex h-7 items-center gap-1 rounded px-2 bg-amber-50 hover:bg-amber-100 text-amber-800 font-body-sm text-[12px] font-semibold border border-amber-200 transition-colors"
                                  title="Subir acta firmada para este expediente"
                                  aria-label={`Subir acta firmada de ${row.responsable}`}
                                >
                                  <span className="material-symbols-outlined text-[15px] text-amber-700">
                                    upload_file
                                  </span>
                                  <span>Subir</span>
                                </button>
                              )}
                            </>
                          )}
                          {permisos.editarEntrega && (
                            <button
                              type="button"
                              disabled={
                                !operacionDevolucionPermitida(row) ||
                                Boolean(modalDevolucionState)
                              }
                              onClick={() => {
                                if (
                                  !operacionDevolucionPermitida(row) ||
                                  modalDevolucionState
                                ) {
                                  return;
                                }
                                setModalDevolucionState({
                                  entrega: row,
                                  modo: 'devolucion',
                                });
                              }}
                              className="inline-flex h-7 items-center gap-1 rounded px-2 bg-brand-green/90 hover:bg-brand-green-dark text-brand-black font-title-sm text-[11px] font-bold border border-brand-green-dark/30 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                              title={
                                !operacionDevolucionPermitida(row)
                                  ? `La entrega ya se encuentra en estado "${row.estadoEntrega}".`
                                  : 'Registrar devolución'
                              }
                              aria-label={`Registrar devolución de ${row.responsable}`}
                            >
                              <span className="material-symbols-outlined text-[15px]">
                                assignment_return
                              </span>
                              <span>Registrar devolución</span>
                            </button>
                          )}
                          {permisos.editarEntrega &&
                            !datosEntregaBloqueados(row) &&
                            !mapaActas[row.id] && (
                            <button
                              type="button"
                              onClick={() => onEditEntrega(row)}
                              className="w-7 h-7 flex items-center justify-center rounded hover:bg-surface-container text-on-surface-variant transition-colors"
                              title="Editar entrega"
                              aria-label={`Editar entrega de ${row.responsable}`}
                            >
                              <span className="material-symbols-outlined text-[17px]">
                                edit
                              </span>
                            </button>
                          )}
                          {permisos.eliminarEntrega && (
                            <button
                              type="button"
                              onClick={() => onDeleteEntrega(row)}
                              className="w-7 h-7 flex items-center justify-center rounded hover:bg-error/10 text-error transition-colors"
                              title="Eliminar entrega"
                              aria-label={`Eliminar entrega de ${row.responsable}`}
                            >
                              <span className="material-symbols-outlined text-[17px]">
                                delete
                              </span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setSelectedEntrega(row)}
                            className="w-7 h-7 flex items-center justify-center rounded hover:bg-surface-container text-on-surface-variant transition-colors"
                            title="Ver detalle de la entrega"
                          >
                            <span className="material-symbols-outlined text-[18px]">
                              more_vert
                            </span>
                          </button>
                        </div>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* PAGINATION & SUMMARY FOOTER */}
        <div className="p-space-md bg-surface-container-low flex flex-col sm:flex-row items-center justify-between gap-space-md">
          <div className="flex items-center gap-space-md">
            <span className="font-body-sm text-body-sm text-on-surface-variant">
              Mostrando{' '}
              <strong className="font-semibold text-on-surface">
                {filteredEntregas.length === 0
                  ? 0
                  : (activePage - 1) * rowsPerPage + 1}{' '}
                -{' '}
                {Math.min(activePage * rowsPerPage, filteredEntregas.length)}
              </strong>{' '}
              de{' '}
              <strong className="font-semibold text-on-surface">
                {filteredEntregas.length.toLocaleString('es-CO')}
              </strong>{' '}
              entregas registradas
            </span>
            <div className="flex items-center gap-2">
              <label
                className="font-label-caps text-label-caps text-outline uppercase"
                htmlFor="rows-per-page"
              >
                Filas:
              </label>
              <select
                id="rows-per-page"
                value={rowsPerPage}
                onChange={(e) => setRowsPerPage(Number(e.target.value))}
                className="h-8 pl-2 pr-6 bg-surface-container-lowest rounded text-body-sm text-on-surface font-code-mono border-0 focus:outline-none cursor-pointer"
              >
                <option value={10}>10</option>
                <option value={25}>25</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
              </select>
            </div>
          </div>

          <nav
            aria-label="Paginación de resultados"
            className="inline-flex items-center gap-1"
          >
            <button
              type="button"
              disabled={activePage === 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              className="h-8 w-8 flex items-center justify-center rounded bg-surface-container-lowest text-outline hover:text-on-surface hover:bg-surface-container transition-colors disabled:opacity-40"
            >
              <span className="material-symbols-outlined text-[18px]">
                chevron_left
              </span>
            </button>
            {Array.from({ length: Math.min(3, pageCount) }, (_, index) => {
              const page = index + 1;
              return (
                <button
                  key={page}
                  type="button"
                  onClick={() => setCurrentPage(page)}
                  className={`h-8 w-8 flex items-center justify-center rounded font-title-sm text-title-sm transition-all focus:outline-none focus:ring-2 focus:ring-brand-green-dark ${
                    activePage === page
                      ? 'bg-brand-green text-brand-black font-bold border border-brand-green-dark/30 shadow-xs'
                      : 'bg-surface-container-lowest text-on-surface-variant hover:bg-surface-container'
                  }`}
                >
                  {page}
                </button>
              );
            })}
            {pageCount > 3 && (
              <span className="px-1 text-outline font-code-mono text-body-sm">
                ...
              </span>
            )}
            {pageCount > 3 && (
              <button
                type="button"
                onClick={() => setCurrentPage(pageCount)}
                className={`h-8 px-2 flex items-center justify-center rounded font-title-sm text-title-sm transition-all focus:outline-none focus:ring-2 focus:ring-brand-green-dark ${
                  activePage === pageCount
                    ? 'bg-brand-green text-brand-black font-bold border border-brand-green-dark/30 shadow-xs'
                    : 'bg-surface-container-lowest text-on-surface-variant hover:bg-surface-container'
                }`}
              >
                {pageCount}
              </button>
            )}
            <button
              type="button"
              disabled={activePage === pageCount}
              onClick={() => setCurrentPage((p) => Math.min(pageCount, p + 1))}
              className="h-8 w-8 flex items-center justify-center rounded bg-surface-container-lowest text-on-surface-variant hover:bg-surface-container transition-colors disabled:opacity-40"
            >
              <span className="material-symbols-outlined text-[18px]">
                chevron_right
              </span>
            </button>
          </nav>
        </div>
      </section>
        </>
      ) : (
        /* PESTAÑA: SEGUIMIENTO DE ACTAS */
        <div className="flex flex-col gap-space-lg">
          {/* a. Tarjetas de resumen arriba (compactas, una fila) */}
          <section
            aria-label="Resumen de seguimiento de actas"
            className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-desktop"
          >
            {/* Tarjeta 1: Borrador (gris) */}
            <button
              type="button"
              onClick={() => alternarFiltroTarjeta('borrador')}
              className={`text-left rounded-xl p-4 shadow-sm flex items-center justify-between gap-3 transition-all border cursor-pointer ${
                filtroSeguimiento === 'borrador'
                  ? 'bg-surface-container border-outline ring-2 ring-outline/30'
                  : 'bg-surface-container-lowest border-surface-container hover:bg-surface-container-low/70'
              }`}
            >
              <div className="flex flex-col min-w-0">
                <span className="font-label-caps text-label-caps uppercase text-on-surface-variant tracking-wider">
                  Borrador
                </span>
                <span className="font-stat-lg text-headline-md text-on-surface font-bold mt-0.5 tabular-nums">
                  {resumenSeguimiento.borrador.toLocaleString('es-CO')}
                </span>
                <span className="text-[11px] font-body-sm text-on-surface-variant mt-0.5">
                  Sin enviar o en edición
                </span>
              </div>
              <div className="w-10 h-10 rounded-lg bg-surface-container-high text-on-surface-variant flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[22px]">
                  edit_note
                </span>
              </div>
            </button>

            {/* Tarjeta 2: Pendiente de firma (amarillo) */}
            <button
              type="button"
              onClick={() => alternarFiltroTarjeta('pendiente')}
              className={`text-left rounded-xl p-4 shadow-sm flex items-center justify-between gap-3 transition-all border cursor-pointer ${
                filtroSeguimiento === 'pendiente'
                  ? 'bg-amber-50 border-amber-400 ring-2 ring-amber-300/60'
                  : 'bg-surface-container-lowest border-surface-container hover:bg-amber-50/40'
              }`}
            >
              <div className="flex flex-col min-w-0">
                <span className="font-label-caps text-label-caps uppercase text-amber-800 tracking-wider">
                  Pendiente de firma
                </span>
                <span className="font-stat-lg text-headline-md text-amber-900 font-bold mt-0.5 tabular-nums">
                  {resumenSeguimiento.pendiente.toLocaleString('es-CO')}
                </span>
                <span className="text-[11px] font-body-sm text-amber-800/80 mt-0.5">
                  Estado Pendiente o Enviado
                </span>
              </div>
              <div className="w-10 h-10 rounded-lg bg-amber-100 text-amber-800 border border-amber-200 flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[22px]">
                  pending_actions
                </span>
              </div>
            </button>

            {/* Tarjeta 3: Total de actas enviadas este mes */}
            <button
              type="button"
              onClick={() => alternarFiltroTarjeta('enviadas-mes')}
              className={`text-left rounded-xl p-4 shadow-sm flex items-center justify-between gap-3 transition-all border cursor-pointer ${
                filtroSeguimiento === 'enviadas-mes'
                  ? 'bg-brand-green-50 border-brand-green-dark ring-2 ring-brand-green/40'
                  : 'bg-surface-container-lowest border-surface-container hover:bg-surface-container-low/70'
              }`}
            >
              <div className="flex flex-col min-w-0">
                <span className="font-label-caps text-label-caps uppercase text-outline tracking-wider">
                  Total de actas enviadas este mes
                </span>
                <span className="font-stat-lg text-headline-md text-on-surface font-bold mt-0.5 tabular-nums">
                  {resumenSeguimiento.enviadasMes.toLocaleString('es-CO')}
                </span>
                <span className="text-[11px] font-body-sm text-on-surface-variant mt-0.5">
                  Enviadas en el mes en curso
                </span>
              </div>
              <div className="w-10 h-10 rounded-lg bg-primary-fixed text-primary flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[22px]">
                  send
                </span>
              </div>
            </button>
          </section>

          {/* d. Búsqueda por nombre o correo y filtro por estado */}
          <div className="bg-surface-container-lowest rounded-xl p-space-md shadow-sm flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-space-md border border-surface-container">
            <div className="relative flex-1">
              <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-outline text-[20px] pointer-events-none">
                search
              </span>
              <input
                type="text"
                value={busquedaSeguimiento}
                onChange={(e) => setBusquedaSeguimiento(e.target.value)}
                placeholder="Buscar colaborador por nombre o correo..."
                aria-label="Buscar en seguimiento de actas por nombre o correo"
                className="w-full h-10 pl-10 pr-4 bg-surface-container-low rounded-lg text-body-base text-on-surface placeholder:text-outline border border-transparent focus:border-brand-green-dark focus:bg-surface-container-lowest focus:outline-none focus:ring-2 focus:ring-brand-green/30 transition-all"
              />
            </div>

            <div className="flex items-center gap-space-sm">
              <div className="relative min-w-[210px] flex-1 sm:flex-initial">
                <select
                  value={filtroSeguimiento}
                  onChange={(e) =>
                    setFiltroSeguimiento(
                      e.target.value as FiltroSeguimientoActa
                    )
                  }
                  aria-label="Filtrar seguimiento por estado"
                  className="w-full h-10 pl-3 pr-8 bg-surface-container-low rounded-lg text-body-sm text-on-surface font-title-sm appearance-none border border-transparent focus:border-brand-green-dark focus:outline-none focus:ring-2 focus:ring-brand-green/30 cursor-pointer"
                >
                  <option value="todos">
                    Estado: Todos ({entregas.length})
                  </option>
                  <option value="borrador">
                    Borrador ({resumenSeguimiento.borrador})
                  </option>
                  <option value="pendiente">
                    Pendiente de firma ({resumenSeguimiento.pendiente})
                  </option>
                  <option value="enviadas-mes">
                    Enviadas este mes ({resumenSeguimiento.enviadasMes})
                  </option>
                </select>
                <span className="material-symbols-outlined absolute right-2.5 top-1/2 -translate-y-1/2 text-outline pointer-events-none text-[18px]">
                  expand_more
                </span>
              </div>

              {(busquedaSeguimiento || filtroSeguimiento !== 'todos') && (
                <button
                  type="button"
                  onClick={() => {
                    setBusquedaSeguimiento('');
                    setFiltroSeguimiento('todos');
                  }}
                  className="h-10 w-10 flex items-center justify-center rounded-lg bg-surface-container-low hover:bg-surface-container text-on-surface-variant transition-colors shrink-0"
                  title="Limpiar filtros de seguimiento"
                >
                  <span className="material-symbols-outlined text-[20px]">
                    filter_alt_off
                  </span>
                </button>
              )}
            </div>
          </div>

          {/* b, c, e, f, g. Tabla de seguimiento (escritorio) y tarjetas (móvil) */}
          <section className="bg-surface-container-lowest rounded-xl shadow-sm flex flex-col overflow-hidden border border-surface-container">
            <div className="p-space-md bg-surface-container-lowest flex items-center justify-between border-b border-surface-container">
              <div className="flex items-center gap-space-md flex-wrap">
                <span className="font-title-md text-title-md text-on-surface tracking-tight">
                  Seguimiento de envío de actas
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-surface-container-high font-label-caps text-label-caps text-on-surface-variant font-semibold">
                  {actasSeguimientoFiltradas.length}{' '}
                  {actasSeguimientoFiltradas.length === 1
                    ? 'registro'
                    : 'registros'}
                </span>
              </div>
              <span className="text-[12px] font-body-sm text-on-surface-variant hidden sm:inline">
                Ordenado por pendientes más antiguos primero
              </span>
            </div>

            {actasSeguimientoFiltradas.length === 0 ? (
              <div className="py-12 px-space-md text-center text-on-surface-variant">
                <div className="flex flex-col items-center gap-2">
                  <span className="material-symbols-outlined text-[34px] text-outline">
                    inbox
                  </span>
                  <span className="font-title-sm text-title-sm text-brand-black font-semibold">
                    No hay actas en este estado
                  </span>
                </div>
              </div>
            ) : (
              <>
                {/* Vista escritorio: Tabla */}
                <div className="hidden md:block overflow-x-auto w-full max-w-full min-w-0">
                  <table className="w-full text-left border-collapse min-w-[780px]">
                    <thead>
                      <tr className="bg-surface-container-low text-brand-black font-bold font-label-caps text-label-caps uppercase tracking-wider border-b border-outline-variant/30">
                        <th className="py-3 px-space-md">Colaborador</th>
                        <th className="py-3 px-space-md">Correo</th>
                        <th className="py-3 px-space-md">Equipo / Activo</th>
                        <th className="py-3 px-space-md">Fecha de envío</th>
                        <th className="py-3 px-space-md">Estado</th>
                        <th className="py-3 px-space-md text-right">
                          Acciones
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-surface-container">
                      {actasSeguimientoFiltradas.map((row) => {
                        const estadoMostrar = estadoEnvioNormalizado(row);
                        const tieneRutaPdf = Boolean(row.rutaPdf?.trim());
                        const fechaEnvioTexto = row.fechaEnvioFirma
                          ? formatearFechaFirma(row.fechaEnvioFirma)
                          : '—';

                        return (
                          <tr
                            key={row.id}
                            className="hover:bg-surface-container-low/60 transition-colors"
                          >
                            <td className="py-3 px-space-md align-middle">
                              <div className="flex items-center gap-2.5">
                                <div
                                  className={`w-8 h-8 rounded-full ${row.avatarBgClass} ${row.avatarTextClass} font-title-sm text-[12px] flex items-center justify-center shrink-0`}
                                >
                                  {row.iniciales}
                                </div>
                                <div className="flex flex-col min-w-0">
                                  <span className="font-title-sm text-body-sm font-semibold text-on-surface truncate">
                                    {row.responsable}
                                  </span>
                                  {row.cargo && (
                                    <span className="text-[12px] text-on-surface-variant truncate">
                                      {row.cargo}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </td>

                            <td className="py-3 px-space-md align-middle font-body-sm text-body-sm text-on-surface-variant">
                              {row.correo ? (
                                <a
                                  href={`mailto:${row.correo}`}
                                  className="hover:text-primary transition-colors"
                                >
                                  {row.correo}
                                </a>
                              ) : (
                                '—'
                              )}
                            </td>

                            <td className="py-3 px-space-md align-middle">
                              <div className="flex flex-col">
                                <div className="flex items-center gap-1.5">
                                  <span className="font-title-sm text-body-sm font-semibold text-on-surface">
                                    {row.equipoNombre}
                                  </span>
                                  {row.placaActivo && (
                                    <span className="px-1.5 py-0.5 rounded bg-surface-container-low text-primary font-code-mono text-[11px] font-semibold">
                                      {row.placaActivo}
                                    </span>
                                  )}
                                </div>
                                {(row.marcaModeloDetalle ||
                                  row.serialEquipo) && (
                                  <span className="text-[11px] font-code-mono text-on-surface-variant">
                                    {[row.marcaModeloDetalle, row.serialEquipo]
                                      .filter(Boolean)
                                      .join(' · ')}
                                  </span>
                                )}
                              </div>
                            </td>

                            <td className="py-3 px-space-md align-middle font-body-sm text-body-sm text-on-surface-variant whitespace-nowrap">
                              {fechaEnvioTexto}
                            </td>

                            <td className="py-3 px-space-md align-middle">
                              <EstadoFirmaBadge estado={estadoMostrar} />
                            </td>

                            <td className="py-3 px-space-md align-middle text-right whitespace-nowrap">
                              <div className="inline-flex items-center justify-end gap-2">
                                {tieneRutaPdf && (
                                  <button
                                    type="button"
                                    onClick={() => abrirPdfRuta(row.rutaPdf)}
                                    className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 bg-surface-container-low hover:bg-secondary-container text-primary font-body-sm text-[12px] font-semibold border border-surface-container-highest transition-colors"
                                    title={`Abrir PDF (${row.rutaPdf})`}
                                  >
                                    <span className="material-symbols-outlined text-[15px]">
                                      picture_as_pdf
                                    </span>
                                    <span>Ver acta</span>
                                  </button>
                                )}

                                <button
                                  type="button"
                                  onClick={() => abrirEntregaSeguimiento(row)}
                                  className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 bg-brand-green hover:bg-brand-green-dark text-brand-black font-title-sm text-[12px] font-bold border border-brand-green-dark/30 transition-colors shadow-2xs"
                                >
                                  <span className="material-symbols-outlined text-[15px]">
                                    open_in_new
                                  </span>
                                  <span>Abrir entrega</span>
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* g. Vista móvil: Tarjetas */}
                <div className="flex flex-col gap-3 p-space-md md:hidden">
                  {actasSeguimientoFiltradas.map((row) => {
                    const estadoMostrar = estadoEnvioNormalizado(row);
                    const tieneRutaPdf = Boolean(row.rutaPdf?.trim());
                    const fechaEnvioTexto = row.fechaEnvioFirma
                      ? formatearFechaFirma(row.fechaEnvioFirma)
                      : '—';

                    return (
                      <div
                        key={row.id}
                        className="rounded-xl border border-surface-container bg-surface-container-low/40 p-3.5 flex flex-col gap-2.5 shadow-2xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div
                              className={`w-8 h-8 rounded-full ${row.avatarBgClass} ${row.avatarTextClass} font-title-sm text-[12px] flex items-center justify-center shrink-0`}
                            >
                              {row.iniciales}
                            </div>
                            <div className="min-w-0">
                              <span className="block font-title-sm text-body-sm font-bold text-on-surface truncate">
                                {row.responsable}
                              </span>
                              <span className="block text-[12px] text-on-surface-variant truncate">
                                {row.correo || 'Sin correo'}
                              </span>
                            </div>
                          </div>
                          <EstadoFirmaBadge estado={estadoMostrar} />
                        </div>

                        <div className="grid grid-cols-2 gap-2 text-[12px] bg-surface-container-lowest p-2.5 rounded-lg border border-surface-container">
                          <div>
                            <span className="block font-label-caps text-[10px] uppercase text-outline">
                              Equipo / Activo
                            </span>
                            <span className="font-semibold text-on-surface">
                              {row.equipoNombre}
                            </span>
                            {row.placaActivo && (
                              <span className="ml-1 font-code-mono text-primary font-bold">
                                ({row.placaActivo})
                              </span>
                            )}
                          </div>
                          <div>
                            <span className="block font-label-caps text-[10px] uppercase text-outline">
                              Fecha de envío
                            </span>
                            <span className="text-on-surface-variant">
                              {fechaEnvioTexto}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center justify-end gap-2 pt-1">
                          {tieneRutaPdf && (
                            <button
                              type="button"
                              onClick={() => abrirPdfRuta(row.rutaPdf)}
                              className="inline-flex h-8 items-center gap-1 rounded-lg px-3 bg-surface-container-lowest hover:bg-secondary-container text-primary font-body-sm text-[12px] font-semibold border border-surface-container-highest transition-colors"
                            >
                              <span className="material-symbols-outlined text-[15px]">
                                picture_as_pdf
                              </span>
                              <span>Ver acta</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => abrirEntregaSeguimiento(row)}
                            className="inline-flex h-8 items-center gap-1 rounded-lg px-3 bg-brand-green hover:bg-brand-green-dark text-brand-black font-title-sm text-[12px] font-bold border border-brand-green-dark/30 transition-colors"
                          >
                            <span className="material-symbols-outlined text-[15px]">
                              open_in_new
                            </span>
                            <span>Abrir entrega</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </section>
        </div>
      )}

      <EntregaDetailModal
        entrega={selectedEntrega}
        onClose={() => setSelectedEntrega(null)}
        onDescargarActa={(entrega, pestana) => {
          setSelectedEntrega(null);
          onDescargarActa(entrega, pestana);
        }}
        onAbrirFichaTecnica={
          onAbrirFichaTecnica
            ? (target) => {
                setSelectedEntrega(null);
                onAbrirFichaTecnica(target);
              }
            : undefined
        }
        onRegistrarDevolucion={
          permisos.editarEntrega
            ? (entrega) => {
                setSelectedEntrega(null);
                setModalDevolucionState({ entrega, modo: 'devolucion' });
              }
            : undefined
        }
        onAnularEntrega={
          permisos.editarEntrega || permisos.eliminarEntrega
            ? (entrega) => {
                setSelectedEntrega(null);
                setModalDevolucionState({ entrega, modo: 'anulacion' });
              }
            : undefined
        }
      />

      <ModalDevolucion
        open={Boolean(modalDevolucionState)}
        modo={modalDevolucionState?.modo ?? 'devolucion'}
        entrega={modalDevolucionState?.entrega ?? null}
        productos={productos}
        onClose={() => setModalDevolucionState(null)}
        onSuccess={async (_entregaActualizada, mensajeResumen, huboFallos) => {
          await onRefresh();
          onTriggerToast(
            huboFallos
              ? 'Operación completada con avisos'
              : modalDevolucionState?.modo === 'anulacion'
                ? 'Entrega anulada'
                : 'Devolución registrada',
            mensajeResumen || 'El inventario y la entrega se actualizaron.',
            huboFallos ? 'warning' : 'check_circle'
          );
        }}
      />
    </div>
  );
}
