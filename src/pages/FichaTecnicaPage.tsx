import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  Cpu,
  Download,
  FileCheck2,
  FileText,
  HardDrive,
  History,
  Info,
  Laptop,
  Loader2,
  Mail,
  MapPin,
  Search,
  ShieldAlert,
  ShieldCheck,
  User,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../auth/useAuth';
import { usePermisos } from '../auth/usePermisos';
import { VerDetallesError } from '../components/ErrorBoundary';
import { EstadoFirmaBadge } from '../components/EstadoFirmaBadge';
import { formatearFechaColombia } from '../data/actaDevolucionPdf';
import {
  exportarFichaEquipoPdf,
  exportarFichaPersonaPdf,
} from '../data/fichaTecnicaPdf';
import { claveComparacionTexto } from '../data/marcas';
import type { ProductoStock } from '../data/stock';
import type {
  EntregaEquipo,
  FichaTecnicaTarget,
  ScreenId,
} from '../data/types';
import {
  descargarActaDevolucion,
  descargarActaDevolucionFirmada,
} from '../services/actaDevolucionService';
import {
  extraerDetalleErrorConector,
  type DetalleErrorConector,
} from '../services/errorConector';
import {
  construirFichaEquipo,
  construirFichaPersona,
  listarEquiposParaBusqueda,
  listarPersonasParaBusqueda,
  type EventoHistorialEquipo,
} from '../services/fichaTecnicaService';
import {
  etiquetaCumplimientoIntune,
  intuneService as intuneServicePorDefecto,
  MENSAJE_INTUNE_NO_CONFIGURADO,
  type IntuneService,
  type ResultadoBusquedaIntune,
} from '../services/intuneService';

interface FichaTecnicaPageProps {
  productos: ProductoStock[];
  entregas: EntregaEquipo[];
  globalSearch: string;
  targetInicial?: FichaTecnicaTarget | null;
  onNavigate: (screen: ScreenId) => void;
  onAbrirActaEntrega: (
    entrega: EntregaEquipo,
    pestana?: 'generar' | 'firmada'
  ) => void;
  onTriggerToast: (title: string, desc: string, icon?: string) => void;
  intuneServicio?: IntuneService;
}

type ModoFicha = 'equipo' | 'persona';

export function FichaTecnicaPage({
  productos,
  entregas,
  globalSearch,
  targetInicial,
  onNavigate,
  onAbrirActaEntrega,
  onTriggerToast,
  intuneServicio = intuneServicePorDefecto,
}: FichaTecnicaPageProps) {
  const { sesion } = useAuth();
  const permisos = usePermisos();

  const [modo, setModo] = useState<ModoFicha>(
    targetInicial?.modo ?? 'equipo'
  );
  const [consultaInput, setConsultaInput] = useState<string>(
    targetInicial?.consulta ?? ''
  );
  const [consultaActiva, setConsultaActiva] = useState<string>(
    targetInicial?.consulta ?? ''
  );
  const [equipoIdActivo, setEquipoIdActivo] = useState<string | undefined>(
    targetInicial?.equipoId
  );
  const [sugerenciasAbiertas, setSugerenciasAbiertas] = useState(false);

  const [intunePorSerial, setIntunePorSerial] = useState<{
    serial: string;
    resultado: ResultadoBusquedaIntune;
  } | null>(null);
  const [exportandoPdf, setExportandoPdf] = useState(false);
  const [descargandoDevolucionId, setDescargandoDevolucionId] = useState<
    string | null
  >(null);
  const [errorAccion, setErrorAccion] = useState<DetalleErrorConector | null>(
    null
  );

  const opcionesEquipo = useMemo(
    () => listarEquiposParaBusqueda(productos, entregas),
    [productos, entregas]
  );

  const opcionesPersona = useMemo(
    () => listarPersonasParaBusqueda(entregas),
    [entregas]
  );

  const textoFiltro = (consultaInput || globalSearch).trim();

  const sugerenciasEquipo = useMemo(() => {
    if (!textoFiltro) return opcionesEquipo.slice(0, 8);
    const q = claveComparacionTexto(textoFiltro);
    return opcionesEquipo
      .filter((op) => {
        const hay = claveComparacionTexto(
          `${op.placa} ${op.serial} ${op.marca} ${op.modelo} ${op.nombreEquipo}`
        );
        return hay.includes(q);
      })
      .slice(0, 10);
  }, [opcionesEquipo, textoFiltro]);

  const sugerenciasPersona = useMemo(() => {
    if (!textoFiltro) return opcionesPersona.slice(0, 8);
    const q = claveComparacionTexto(textoFiltro);
    return opcionesPersona
      .filter((op) => {
        const hay = claveComparacionTexto(
          `${op.nombre} ${op.correo} ${op.cargo} ${op.departamento}`
        );
        return hay.includes(q);
      })
      .slice(0, 10);
  }, [opcionesPersona, textoFiltro]);

  // Ficha base (sin depender aún de respuesta asíncrona de Intune)
  const fichaEquipoBase = useMemo(() => {
    if (modo !== 'equipo' || (!consultaActiva.trim() && !equipoIdActivo)) {
      return null;
    }
    return construirFichaEquipo({
      consulta: consultaActiva,
      equipoId: equipoIdActivo,
      productos,
      entregas,
    });
  }, [modo, consultaActiva, equipoIdActivo, productos, entregas]);

  const serialParaIntune =
    fichaEquipoBase?.equipo.serial ||
    (modo === 'equipo' ? consultaActiva.trim() : '');

  // Consulta de solo lectura a Intune (solo cuando el servicio está en estado activo)
  useEffect(() => {
    if (
      modo !== 'equipo' ||
      !serialParaIntune ||
      intuneServicio.estado !== 'activo'
    ) {
      return;
    }

    let activo = true;
    void intuneServicio
      .buscarDispositivoPorSerial(serialParaIntune)
      .then((res) => {
        if (activo) {
          setIntunePorSerial({ serial: serialParaIntune, resultado: res });
        }
      })
      .catch((err: unknown) => {
        if (!activo) return;
        const det = extraerDetalleErrorConector(
          err,
          'No fue posible consultar el estado del equipo en Microsoft Intune.',
          'Microsoft Intune'
        );
        setIntunePorSerial({
          serial: serialParaIntune,
          resultado: {
            estado: 'error',
            dispositivo: null,
            mensaje: det.mensajeUsuario,
            errorDetalle: det,
          },
        });
      });

    return () => {
      activo = false;
    };
  }, [modo, serialParaIntune, intuneServicio]);

  const consultandoIntune =
    modo === 'equipo' &&
    Boolean(serialParaIntune) &&
    intuneServicio.estado === 'activo' &&
    intunePorSerial?.serial !== serialParaIntune;

  const resultadoIntune: ResultadoBusquedaIntune = useMemo(() => {
    if (
      modo === 'equipo' &&
      serialParaIntune &&
      intunePorSerial?.serial === serialParaIntune
    ) {
      return intunePorSerial.resultado;
    }
    return {
      estado: intuneServicio.estado,
      dispositivo: null,
      mensaje:
        intuneServicio.estado === 'no_configurado'
          ? MENSAJE_INTUNE_NO_CONFIGURADO
          : undefined,
    };
  }, [modo, serialParaIntune, intunePorSerial, intuneServicio.estado]);

  const fichaEquipo = useMemo(() => {
    if (modo !== 'equipo' || (!consultaActiva.trim() && !equipoIdActivo)) {
      return null;
    }
    return construirFichaEquipo({
      consulta: consultaActiva,
      equipoId: equipoIdActivo,
      productos,
      entregas,
      resultadoIntune,
    });
  }, [
    modo,
    consultaActiva,
    equipoIdActivo,
    productos,
    entregas,
    resultadoIntune,
  ]);

  const fichaPersona = useMemo(() => {
    if (modo !== 'persona' || !consultaActiva.trim()) {
      return null;
    }
    return construirFichaPersona({
      consulta: consultaActiva,
      entregas,
      productos,
    });
  }, [modo, consultaActiva, entregas, productos]);

  const ejecutarBusqueda = (valor: string, equipoId?: string) => {
    const limpio = valor.trim();
    setConsultaInput(limpio);
    setConsultaActiva(limpio);
    setEquipoIdActivo(equipoId);
    setSugerenciasAbiertas(false);
    setErrorAccion(null);
  };

  const abrirEquipoDesdePersona = (
    placaOSerial: string,
    equipoId?: string
  ) => {
    setModo('equipo');
    setConsultaInput(placaOSerial);
    setConsultaActiva(placaOSerial);
    setEquipoIdActivo(equipoId);
    setSugerenciasAbiertas(false);
    setErrorAccion(null);
  };

  const abrirPersonaDesdeEquipo = (correoONombre: string) => {
    setModo('persona');
    setConsultaInput(correoONombre);
    setConsultaActiva(correoONombre);
    setEquipoIdActivo(undefined);
    setSugerenciasAbiertas(false);
    setErrorAccion(null);
  };

  const handleExportarPdf = async () => {
    if (exportandoPdf) return;
    setErrorAccion(null);
    setExportandoPdf(true);
    try {
      const generadoPor = sesion?.nombre || sesion?.usuario || 'Contoso TIC';
      if (modo === 'equipo' && fichaEquipo) {
        const nombreArchivo = await exportarFichaEquipoPdf(
          fichaEquipo,
          generadoPor
        );
        onTriggerToast(
          'Ficha exportada a PDF',
          `Se descargó "${nombreArchivo}".`,
          'picture_as_pdf'
        );
      } else if (modo === 'persona' && fichaPersona) {
        const nombreArchivo = await exportarFichaPersonaPdf(
          fichaPersona,
          generadoPor
        );
        onTriggerToast(
          'Ficha de colaborador exportada',
          `Se descargó "${nombreArchivo}".`,
          'picture_as_pdf'
        );
      }
    } catch (err) {
      const detalle = extraerDetalleErrorConector(
        err,
        'No fue posible generar el PDF de la ficha técnica.',
        'Generador PDF'
      );
      setErrorAccion(detalle);
      onTriggerToast(
        'No se pudo exportar la ficha',
        detalle.mensajeUsuario,
        'error'
      );
    } finally {
      setExportandoPdf(false);
    }
  };

  const handleAbrirActaDevolucion = async (ev: EventoHistorialEquipo) => {
    if (!ev.actaDevolucion || descargandoDevolucionId) return;
    setErrorAccion(null);
    setDescargandoDevolucionId(ev.id);
    try {
      const { actaDevolucion } = ev;
      if (actaDevolucion.estado === 'Firmada' && actaDevolucion.url) {
        await descargarActaDevolucionFirmada(
          actaDevolucion.entrega,
          actaDevolucion.numeroActa
        );
        onTriggerToast(
          'Acta de devolución descargada',
          `Se descargó el acta firmada ${actaDevolucion.numeroActa}.`,
          'picture_as_pdf'
        );
      } else {
        const res = await descargarActaDevolucion(actaDevolucion.entrega, {
          numeroDevolucion: actaDevolucion.numeroDevolucion,
        });
        onTriggerToast(
          'Acta de devolución descargada',
          `Se generó y descargó "${res.nombreArchivo}".`,
          'picture_as_pdf'
        );
      }
    } catch (err) {
      const detalle = extraerDetalleErrorConector(
        err,
        'No fue posible descargar el acta de devolución.',
        'SharePoint'
      );
      setErrorAccion(detalle);
      onTriggerToast(
        'No se pudo abrir el acta de devolución',
        detalle.mensajeUsuario,
        'error'
      );
    } finally {
      setDescargandoDevolucionId(null);
    }
  };

  const puedeExportar =
    (modo === 'equipo' && Boolean(fichaEquipo)) ||
    (modo === 'persona' && Boolean(fichaPersona));

  return (
    <div className="flex flex-col w-full gap-space-lg pb-12">
      {/* Cabecera de página */}
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4 py-4 border-b border-surface-container-high/60">
        <div className="flex flex-col gap-1">
          <nav
            aria-label="Migas de pan"
            className="flex items-center gap-2 text-outline font-label-caps text-label-caps uppercase tracking-wider font-semibold"
          >
            <button
              type="button"
              onClick={() => onNavigate('relacion-de-entregas')}
              className="hover:text-primary transition-colors cursor-pointer"
            >
              Relación de Entregas
            </button>
            <span className="text-outline-variant">/</span>
            <span className="text-primary font-bold">Ficha técnica</span>
          </nav>
          <h1 className="font-display-lg text-display-lg text-on-surface tracking-tight font-bold">
            Ficha Técnica y Trazabilidad
          </h1>
          <p className="font-body-base text-body-base text-on-surface-variant max-w-3xl">
            Consulta la hoja de vida completa de un equipo por placa o serial, o
            los equipos asignados y el historial de un colaborador.
          </p>
        </div>

        <div className="flex items-center gap-2.5 self-start md:self-auto shrink-0">
          <button
            type="button"
            disabled={!puedeExportar || exportandoPdf}
            onClick={() => void handleExportarPdf()}
            className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-brand-green text-brand-black hover:bg-brand-green-dark border border-brand-green-dark/30 font-title-sm text-title-sm font-bold shadow-xs transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
          >
            {exportandoPdf ? (
              <Loader2 size={16} className="animate-spin" />
            ) : (
              <Download size={16} />
            )}
            <span>{exportandoPdf ? 'Exportando…' : 'Exportar ficha'}</span>
          </button>
        </div>
      </header>

      {/* Panel de modo + buscador */}
      <section className="bg-surface-container-lowest rounded-xl p-5 shadow-xs border border-surface-container flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Tipo de ficha"
            className="inline-flex p-1 rounded-lg bg-surface-container gap-1 self-start"
          >
            <button
              type="button"
              role="tab"
              aria-selected={modo === 'equipo'}
              onClick={() => {
                setModo('equipo');
                setConsultaInput('');
                setConsultaActiva('');
                setEquipoIdActivo(undefined);
                setErrorAccion(null);
              }}
              className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-md text-body-sm font-semibold transition-all cursor-pointer ${
                modo === 'equipo'
                  ? 'bg-surface-container-lowest text-primary shadow-xs'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <Laptop size={15} />
              <span>Por equipo (Placa / Serial)</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={modo === 'persona'}
              onClick={() => {
                setModo('persona');
                setConsultaInput('');
                setConsultaActiva('');
                setEquipoIdActivo(undefined);
                setErrorAccion(null);
              }}
              className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-md text-body-sm font-semibold transition-all cursor-pointer ${
                modo === 'persona'
                  ? 'bg-surface-container-lowest text-primary shadow-xs'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <User size={15} />
              <span>Por persona (Nombre / Correo)</span>
            </button>
          </div>

          <span className="text-[12px] text-on-surface-variant">
            {modo === 'equipo'
              ? `${opcionesEquipo.length} equipo(s) indexados`
              : `${opcionesPersona.length} colaborador(es) con historial`}
          </span>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            ejecutarBusqueda(consultaInput);
          }}
          className="relative flex flex-col sm:flex-row gap-2.5"
        >
          <div className="relative flex-1">
            <Search
              size={16}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-outline pointer-events-none"
            />
            <input
              type="text"
              value={consultaInput}
              onFocus={() => setSugerenciasAbiertas(true)}
              onChange={(e) => {
                setConsultaInput(e.target.value);
                setSugerenciasAbiertas(true);
              }}
              placeholder={
                modo === 'equipo'
                  ? 'Ingresa placa (ej. AF00123) o serial del equipo...'
                  : 'Busca colaborador por nombre o correo corporativo...'
              }
              aria-label={
                modo === 'equipo'
                  ? 'Buscar equipo por placa o serial'
                  : 'Buscar colaborador por nombre o correo'
              }
              className="w-full h-10 pl-9 pr-9 bg-surface-container-low rounded-lg font-body-base text-body-base text-on-surface placeholder:text-outline border border-surface-container-highest focus:bg-surface-container-lowest focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none transition-all"
            />
            {consultaInput && (
              <button
                type="button"
                onClick={() => {
                  setConsultaInput('');
                  setConsultaActiva('');
                  setEquipoIdActivo(undefined);
                  setSugerenciasAbiertas(false);
                }}
                aria-label="Limpiar búsqueda"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded flex items-center justify-center text-outline hover:text-on-surface hover:bg-surface-container"
              >
                <X size={14} />
              </button>
            )}

            {/* Sugerencias rápidas */}
            {sugerenciasAbiertas && (
              <div className="absolute left-0 right-0 top-[calc(100%+4px)] z-30 max-h-72 overflow-y-auto rounded-xl border border-outline-variant bg-surface-container-lowest shadow-lg divide-y divide-surface-container">
                {modo === 'equipo' ? (
                  sugerenciasEquipo.length === 0 ? (
                    <div className="px-4 py-3 text-body-sm text-on-surface-variant">
                      No hay equipos coincidentes para «{textoFiltro}».
                    </div>
                  ) : (
                    sugerenciasEquipo.map((op) => (
                      <button
                        key={op.clave}
                        type="button"
                        onClick={() =>
                          ejecutarBusqueda(op.placa || op.serial, op.equipoId)
                        }
                        className="w-full text-left px-3.5 py-2.5 hover:bg-surface-container-low flex items-center justify-between gap-3 transition-colors cursor-pointer"
                      >
                        <div className="flex flex-col min-w-0">
                          <span className="font-title-sm text-body-sm font-semibold text-on-surface truncate">
                            {op.nombreEquipo}
                          </span>
                          <span className="font-code-mono text-[11px] text-on-surface-variant">
                            Placa: {op.placa || '—'} · S/N: {op.serial || '—'}
                          </span>
                        </div>
                        <span className="px-2 py-0.5 rounded-full bg-surface-container text-[11px] font-semibold text-on-surface-variant shrink-0">
                          {op.estado}
                        </span>
                      </button>
                    ))
                  )
                ) : sugerenciasPersona.length === 0 ? (
                  <div className="px-4 py-3 text-body-sm text-on-surface-variant">
                    No hay colaboradores coincidentes para «{textoFiltro}».
                  </div>
                ) : (
                  sugerenciasPersona.map((op) => (
                    <button
                      key={op.clave}
                      type="button"
                      onClick={() => ejecutarBusqueda(op.correo || op.nombre)}
                      className="w-full text-left px-3.5 py-2.5 hover:bg-surface-container-low flex items-center justify-between gap-3 transition-colors cursor-pointer"
                    >
                      <div className="flex flex-col min-w-0">
                        <span className="font-title-sm text-body-sm font-semibold text-on-surface truncate">
                          {op.nombre}
                        </span>
                        <span className="font-code-mono text-[11px] text-on-surface-variant truncate">
                          {op.correo || op.cargo || 'Sin correo'}
                        </span>
                      </div>
                      <span className="px-2 py-0.5 rounded-full bg-brand-green-50 text-brand-green-action border border-brand-green-dark/20 text-[11px] font-semibold shrink-0">
                        {op.equiposActivosCount} activo(s)
                      </span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 h-10 px-5 rounded-lg bg-primary text-on-primary hover:opacity-90 font-title-sm text-title-sm font-semibold transition-all cursor-pointer shrink-0"
          >
            <Search size={15} />
            <span>Consultar</span>
          </button>
        </form>
      </section>

      {/* Error de acción con "Ver detalles" */}
      {errorAccion && (
        <div
          role="alert"
          className="rounded-xl border border-error/30 bg-error-container/60 p-4 flex flex-col gap-1.5 text-on-error-container"
        >
          <p className="font-title-sm text-body-sm font-bold text-on-surface">
            No pudimos completar la acción
          </p>
          <p className="font-body-sm text-body-sm">
            {errorAccion.mensajeUsuario}
          </p>
          <VerDetallesError detalle={errorAccion} />
        </div>
      )}

      {/* ================================================================= */}
      {/* MODO 1: FICHA TÉCNICA POR EQUIPO                                  */}
      {/* ================================================================= */}
      {modo === 'equipo' && (
        <>
          {!consultaActiva && !equipoIdActivo ? (
            <div className="bg-surface-container-lowest rounded-xl border border-surface-container p-10 text-center flex flex-col items-center gap-2.5">
              <div className="w-12 h-12 rounded-full bg-surface-container-low text-primary flex items-center justify-center">
                <Cpu size={24} />
              </div>
              <h2 className="font-headline-sm text-headline-sm text-on-surface font-bold">
                Busca un equipo por placa o serial
              </h2>
              <p className="font-body-sm text-body-sm text-on-surface-variant max-w-md">
                Selecciona un equipo de la lista o escribe su placa/serial para
                ver sus especificaciones, responsable actual, historial de
                entregas y devoluciones, y estado en Intune.
              </p>
            </div>
          ) : !fichaEquipo ? (
            <div className="bg-surface-container-lowest rounded-xl border border-surface-container p-10 text-center flex flex-col items-center gap-2">
              <div className="w-12 h-12 rounded-full bg-surface-container-low text-outline flex items-center justify-center">
                <Search size={22} />
              </div>
              <h2 className="font-headline-sm text-headline-sm text-on-surface font-bold">
                No se encontró ningún equipo con «{consultaActiva}»
              </h2>
              <p className="font-body-sm text-body-sm text-on-surface-variant max-w-md">
                Verifica que la placa o el serial coincidan con un registro en
                Inventario_Stock o en RelacionEntregas.
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-space-lg">
              {/* Alertas de Intune (visibles cuando Intune esté activo) */}
              {fichaEquipo.intune.alertas.length > 0 && (
                <section
                  aria-label="Alertas de Intune"
                  className="flex flex-col gap-2"
                >
                  {fichaEquipo.intune.alertas.map((alerta) => (
                    <div
                      key={alerta.tipo}
                      role="alert"
                      className={`rounded-xl border p-4 flex items-start gap-3 ${
                        alerta.severidad === 'alta'
                          ? 'border-error/35 bg-error-container/60 text-on-error-container'
                          : 'border-amber-300 bg-amber-50 text-amber-950'
                      }`}
                    >
                      {alerta.severidad === 'alta' ? (
                        <ShieldAlert
                          size={18}
                          className="text-error shrink-0 mt-0.5"
                        />
                      ) : (
                        <AlertTriangle
                          size={18}
                          className="text-amber-700 shrink-0 mt-0.5"
                        />
                      )}
                      <div className="flex flex-col gap-0.5">
                        <span className="font-title-sm text-body-sm font-bold text-on-surface">
                          {alerta.titulo}
                        </span>
                        <span className="font-body-sm text-[12px]">
                          {alerta.descripcion}
                        </span>
                      </div>
                    </div>
                  ))}
                </section>
              )}

              {/* Grid superior: Datos del equipo + Responsable actual */}
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-space-lg">
                {/* SECCIÓN 1: DATOS DEL EQUIPO */}
                <section className="bg-surface-container-lowest rounded-xl p-6 shadow-xs border border-surface-container flex flex-col gap-4">
                  <div className="flex items-center justify-between gap-3 pb-3 border-b border-surface-container">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-lg bg-brand-green-50 text-brand-green-action border border-brand-green-dark/20 flex items-center justify-center shrink-0">
                        <Laptop size={20} />
                      </div>
                      <div className="min-w-0">
                        <h2 className="font-headline-sm text-headline-sm text-on-surface font-bold truncate">
                          1. Datos del equipo
                        </h2>
                        <span className="font-body-sm text-[12px] text-on-surface-variant">
                          {fichaEquipo.equipo.enInventario
                            ? 'Información desde Inventario_Stock'
                            : 'Información reconstruida desde RelacionEntregas'}
                        </span>
                      </div>
                    </div>
                    <span className="px-2.5 py-1 rounded-full bg-brand-green-50 text-brand-green-action border border-brand-green-dark/25 font-label-caps text-[11px] font-bold shrink-0">
                      {fichaEquipo.equipo.estado}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    <CampoFicha label="Marca" valor={fichaEquipo.equipo.marca} />
                    <CampoFicha
                      label="Modelo"
                      valor={fichaEquipo.equipo.modelo}
                    />
                    <CampoFicha
                      label="Serial"
                      valor={fichaEquipo.equipo.serial}
                      mono
                    />
                    <CampoFicha
                      label="Placa"
                      valor={fichaEquipo.equipo.placa}
                      mono
                    />
                    <CampoFicha
                      label="Procesador"
                      valor={fichaEquipo.equipo.procesador}
                    />
                    <CampoFicha
                      label="RAM"
                      valor={fichaEquipo.equipo.ram}
                      mono
                    />
                    <CampoFicha
                      label="Almacenamiento"
                      valor={fichaEquipo.equipo.almacenamiento}
                      mono
                    />
                    <CampoFicha
                      label="Estado"
                      valor={fichaEquipo.equipo.estado}
                    />
                    <CampoFicha
                      label="Propietario"
                      valor={fichaEquipo.equipo.propietario}
                    />
                    <CampoFicha
                      label="Condición"
                      valor={fichaEquipo.equipo.condicion}
                    />
                    <CampoFicha
                      label="Nombre / Host"
                      valor={fichaEquipo.equipo.nombreEquipo}
                      className="sm:col-span-2"
                    />
                  </div>
                </section>

                {/* SECCIÓN 2: RESPONSABLE ACTUAL */}
                <section className="bg-surface-container-lowest rounded-xl p-6 shadow-xs border border-surface-container flex flex-col gap-4">
                  <div className="flex items-center justify-between gap-3 pb-3 border-b border-surface-container">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-lg bg-secondary-container text-on-secondary-fixed flex items-center justify-center shrink-0">
                        <User size={20} />
                      </div>
                      <div className="min-w-0">
                        <h2 className="font-headline-sm text-headline-sm text-on-surface font-bold">
                          2. Responsable actual
                        </h2>
                        <span className="font-body-sm text-[12px] text-on-surface-variant">
                          Entrega activa más reciente del equipo
                        </span>
                      </div>
                    </div>
                    {fichaEquipo.responsableActual && (
                      <EstadoFirmaBadge
                        estado={fichaEquipo.responsableActual.estadoFirma}
                      />
                    )}
                  </div>

                  {!fichaEquipo.responsableActual ? (
                    <div className="flex-1 rounded-xl border border-dashed border-outline-variant/60 bg-surface-container-low/60 p-6 flex flex-col items-center justify-center text-center gap-1.5">
                      <CheckCircle2 size={24} className="text-primary" />
                      <span className="font-title-sm text-body-base font-bold text-on-surface">
                        Sin asignación activa
                      </span>
                      <span className="font-body-sm text-body-sm text-on-surface-variant max-w-sm">
                        Este equipo no cuenta con una entrega activa en este
                        momento.
                      </span>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-4">
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface-container-low/70 border border-surface-container p-3">
                        <div className="flex flex-col min-w-0">
                          <span className="font-title-md text-title-md font-bold text-on-surface truncate">
                            {fichaEquipo.responsableActual.nombre}
                          </span>
                          <span className="font-code-mono text-[12px] text-on-surface-variant truncate">
                            {fichaEquipo.responsableActual.correo ||
                              'Sin correo registrado'}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            abrirPersonaDesdeEquipo(
                              fichaEquipo.responsableActual?.correo ||
                                fichaEquipo.responsableActual?.nombre ||
                                ''
                            )
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-surface-container-lowest border border-outline-variant text-primary hover:bg-brand-green-50 text-xs font-semibold transition-colors cursor-pointer shrink-0"
                        >
                          <span>Ver ficha de persona</span>
                          <ArrowUpRight size={13} />
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <CampoFicha
                          label="Cargo"
                          valor={fichaEquipo.responsableActual.cargo}
                        />
                        <CampoFicha
                          label="Área / Departamento"
                          valor={fichaEquipo.responsableActual.area}
                        />
                        <CampoFicha
                          label="Sede / Ubicación"
                          valor={fichaEquipo.responsableActual.sede}
                        />
                        <CampoFicha
                          label="Jefe directo"
                          valor={
                            fichaEquipo.responsableActual.jefeNombre
                              ? fichaEquipo.responsableActual.correoJefe
                                ? `${fichaEquipo.responsableActual.jefeNombre} (${fichaEquipo.responsableActual.correoJefe})`
                                : fichaEquipo.responsableActual.jefeNombre
                              : ''
                          }
                        />
                        <CampoFicha
                          label="Fecha de entrega"
                          valor={
                            fichaEquipo.responsableActual.fechaEntrega
                              ? formatearFechaColombia(
                                  fichaEquipo.responsableActual.fechaEntrega
                                )
                              : ''
                          }
                        />
                        <CampoFicha
                          label="Acta de entrega"
                          valor={
                            fichaEquipo.responsableActual.codigoActaEntrega
                          }
                          mono
                        />
                      </div>

                      {permisos.generarActa && (
                        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-surface-container">
                          <button
                            type="button"
                            onClick={() =>
                              onAbrirActaEntrega(
                                fichaEquipo.responsableActual!.entrega,
                                fichaEquipo.responsableActual!.tieneActaFirmada
                                  ? 'firmada'
                                  : 'generar'
                              )
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-brand-green-50 text-brand-green-action border border-brand-green-dark/25 hover:bg-brand-green/20 text-xs font-semibold transition-colors cursor-pointer"
                          >
                            <FileCheck2 size={14} />
                            <span>
                              {fichaEquipo.responsableActual.tieneActaFirmada
                                ? 'Ver acta firmada'
                                : 'Abrir acta de entrega'}
                            </span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </section>
              </div>

              {/* SECCIÓN 3: HISTORIAL CRONOLÓGICO */}
              <section className="bg-surface-container-lowest rounded-xl p-6 shadow-xs border border-surface-container flex flex-col gap-4">
                <div className="flex items-center justify-between gap-3 pb-3 border-b border-surface-container">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg bg-surface-container text-primary flex items-center justify-center shrink-0">
                      <History size={20} />
                    </div>
                    <div>
                      <h2 className="font-headline-sm text-headline-sm text-on-surface font-bold">
                        3. Historial de entregas y devoluciones
                      </h2>
                      <span className="font-body-sm text-[12px] text-on-surface-variant">
                        Orden cronológico completo de movimientos del equipo
                      </span>
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-surface-container font-code-mono text-xs font-semibold text-on-surface-variant">
                    {fichaEquipo.historial.length} evento(s)
                  </span>
                </div>

                {fichaEquipo.historial.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-outline-variant/60 bg-surface-container-low/60 p-8 text-center flex flex-col items-center gap-1.5">
                    <Clock size={22} className="text-outline" />
                    <span className="font-title-sm text-body-base font-semibold text-on-surface">
                      Este equipo aún no tiene historial de entregas ni
                      devoluciones
                    </span>
                    <span className="font-body-sm text-body-sm text-on-surface-variant">
                      Cuando se registre una entrega o devolución asociada a su
                      placa o serial aparecerá aquí en orden cronológico.
                    </span>
                  </div>
                ) : (
                  <TablaHistorialEventos
                    eventos={fichaEquipo.historial}
                    mostrarColumnaEquipo={false}
                    puedeVerActas={permisos.generarActa}
                    descargandoDevolucionId={descargandoDevolucionId}
                    onAbrirActaEntrega={onAbrirActaEntrega}
                    onAbrirActaDevolucion={(ev) =>
                      void handleAbrirActaDevolucion(ev)
                    }
                    onAbrirPersona={abrirPersonaDesdeEquipo}
                  />
                )}
              </section>

              {/* SECCIÓN 4: INTUNE (FASE 2) */}
              <section className="bg-surface-container-lowest rounded-xl p-6 shadow-xs border border-surface-container flex flex-col gap-4">
                <div className="flex items-center justify-between gap-3 pb-3 border-b border-surface-container">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg bg-surface-container text-primary flex items-center justify-center shrink-0">
                      <ShieldCheck size={20} />
                    </div>
                    <div>
                      <h2 className="font-headline-sm text-headline-sm text-on-surface font-bold">
                        4. Intune (Fase 2)
                      </h2>
                      <span className="font-body-sm text-[12px] text-on-surface-variant">
                        Consulta de solo lectura por serial normalizado contra
                        Microsoft Graph
                      </span>
                    </div>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-full font-label-caps text-[11px] font-bold border ${
                      fichaEquipo.intune.estado === 'activo'
                        ? 'bg-brand-green-50 text-brand-green-action border-brand-green-dark/25'
                        : fichaEquipo.intune.estado === 'error'
                          ? 'bg-error-container text-on-error-container border-error/30'
                          : 'bg-surface-container text-on-surface-variant border-outline-variant/40'
                    }`}
                  >
                    {fichaEquipo.intune.estado === 'activo'
                      ? 'Conectado'
                      : fichaEquipo.intune.estado === 'error'
                        ? 'Error de consulta'
                        : 'No configurado'}
                  </span>
                </div>

                {consultandoIntune ? (
                  <div className="flex items-center gap-2 text-body-sm text-on-surface-variant py-3">
                    <Loader2 size={16} className="animate-spin text-primary" />
                    <span>Consultando dispositivo en Microsoft Intune…</span>
                  </div>
                ) : fichaEquipo.intune.estado === 'no_configurado' ? (
                  <div className="rounded-lg bg-surface-container-low border border-outline-variant/50 px-4 py-3.5 flex items-start gap-2.5 text-on-surface-variant">
                    <Info size={16} className="text-primary shrink-0 mt-0.5" />
                    <div className="text-body-sm">
                      <strong className="text-on-surface font-semibold">
                        {MENSAJE_INTUNE_NO_CONFIGURADO}.
                      </strong>{' '}
                      La integración de solo lectura con Microsoft Intune está
                      preparada para la fase 2 una vez aprobada por el
                      administrador de Entra ID.
                    </div>
                  </div>
                ) : fichaEquipo.intune.estado === 'error' ? (
                  <div
                    role="alert"
                    className="rounded-lg border border-error/30 bg-error-container/60 p-4 flex flex-col gap-1.5 text-on-error-container"
                  >
                    <span className="font-title-sm text-body-sm font-bold text-on-surface">
                      {fichaEquipo.intune.mensaje}
                    </span>
                    {fichaEquipo.intune.errorDetalle && (
                      <VerDetallesError
                        detalle={fichaEquipo.intune.errorDetalle}
                      />
                    )}
                  </div>
                ) : !fichaEquipo.intune.dispositivo ? (
                  <div className="rounded-lg bg-surface-container-low border border-outline-variant/50 px-4 py-3 text-body-sm text-on-surface-variant">
                    {fichaEquipo.intune.mensaje ||
                      'No se encontró un dispositivo coincidente en Intune para este serial.'}
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    <CampoFicha
                      label="Nombre del dispositivo"
                      valor={fichaEquipo.intune.dispositivo.deviceName}
                      mono
                    />
                    <CampoFicha
                      label="Serial (Intune)"
                      valor={fichaEquipo.intune.dispositivo.serialNumber}
                      mono
                    />
                    <CampoFicha
                      label="Sistema operativo"
                      valor={`${fichaEquipo.intune.dispositivo.operatingSystem} ${fichaEquipo.intune.dispositivo.osVersion}`.trim()}
                    />
                    <CampoFicha
                      label="Estado de cumplimiento"
                      valor={etiquetaCumplimientoIntune(
                        fichaEquipo.intune.dispositivo.complianceState
                      )}
                    />
                    <CampoFicha
                      label="Última sincronización"
                      valor={
                        fichaEquipo.intune.dispositivo.lastSyncDateTime
                          ? formatearFechaColombia(
                              fichaEquipo.intune.dispositivo.lastSyncDateTime
                            )
                          : ''
                      }
                    />
                    <CampoFicha
                      label="Usuario principal (UPN)"
                      valor={fichaEquipo.intune.dispositivo.userPrincipalName}
                      mono
                    />
                    <CampoFicha
                      label="Fabricante"
                      valor={fichaEquipo.intune.dispositivo.manufacturer}
                    />
                    <CampoFicha
                      label="Modelo"
                      valor={fichaEquipo.intune.dispositivo.model}
                    />
                  </div>
                )}
              </section>
            </div>
          )}
        </>
      )}

      {/* ================================================================= */}
      {/* MODO 2: FICHA POR PERSONA                                         */}
      {/* ================================================================= */}
      {modo === 'persona' && (
        <>
          {!consultaActiva ? (
            <div className="bg-surface-container-lowest rounded-xl border border-surface-container p-10 text-center flex flex-col items-center gap-2.5">
              <div className="w-12 h-12 rounded-full bg-surface-container-low text-primary flex items-center justify-center">
                <Users size={24} />
              </div>
              <h2 className="font-headline-sm text-headline-sm text-on-surface font-bold">
                Busca un colaborador por nombre o correo
              </h2>
              <p className="font-body-sm text-body-sm text-on-surface-variant max-w-md">
                Visualiza todos los equipos que la persona tiene asignados hoy y
                su historial cronológico de entregas y devoluciones.
              </p>
            </div>
          ) : !fichaPersona ? (
            <div className="bg-surface-container-lowest rounded-xl border border-surface-container p-10 text-center flex flex-col items-center gap-2">
              <div className="w-12 h-12 rounded-full bg-surface-container-low text-outline flex items-center justify-center">
                <Search size={22} />
              </div>
              <h2 className="font-headline-sm text-headline-sm text-on-surface font-bold">
                No se encontraron entregas para «{consultaActiva}»
              </h2>
              <p className="font-body-sm text-body-sm text-on-surface-variant max-w-md">
                Prueba buscando por otro nombre o por el correo corporativo del
                colaborador.
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-space-lg">
              {/* Perfil de la persona */}
              <section className="bg-surface-container-lowest rounded-xl p-6 shadow-xs border border-surface-container flex flex-col gap-4">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-surface-container">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-full bg-brand-green-50 text-brand-green-action border border-brand-green-dark/25 flex items-center justify-center font-bold text-sm shrink-0">
                      {fichaPersona.nombre
                        .split(/\s+/)
                        .slice(0, 2)
                        .map((p) => p[0] ?? '')
                        .join('')
                        .toUpperCase() || 'CO'}
                    </div>
                    <div className="min-w-0">
                      <h2 className="font-headline-sm text-headline-sm text-on-surface font-bold truncate">
                        {fichaPersona.nombre}
                      </h2>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[12px] text-on-surface-variant">
                        {fichaPersona.correo && (
                          <span className="inline-flex items-center gap-1 font-code-mono">
                            <Mail size={12} />
                            {fichaPersona.correo}
                          </span>
                        )}
                        {fichaPersona.cargo && <span>{fichaPersona.cargo}</span>}
                      </div>
                    </div>
                  </div>
                  <span className="px-3 py-1 rounded-full bg-brand-green-50 text-brand-green-action border border-brand-green-dark/25 font-label-caps text-xs font-bold">
                    {fichaPersona.equiposAsignadosHoy.length} equipo(s)
                    asignado(s) hoy
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <CampoFicha
                    label="Área / Departamento"
                    valor={fichaPersona.area}
                    icono={<Building2 size={13} />}
                  />
                  <CampoFicha
                    label="Sede / Ubicación"
                    valor={fichaPersona.sede}
                    icono={<MapPin size={13} />}
                  />
                  <CampoFicha
                    label="Jefe directo"
                    valor={fichaPersona.jefeNombre}
                    icono={<Users size={13} />}
                  />
                  <CampoFicha
                    label="Correo del jefe"
                    valor={fichaPersona.correoJefe}
                    mono
                  />
                </div>
              </section>

              {/* Equipos asignados hoy */}
              <section className="bg-surface-container-lowest rounded-xl p-6 shadow-xs border border-surface-container flex flex-col gap-4">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-surface-container">
                  <div className="flex items-center gap-2.5">
                    <HardDrive size={18} className="text-primary" />
                    <h2 className="font-headline-sm text-headline-sm text-on-surface font-bold">
                      Equipos asignados hoy
                    </h2>
                  </div>
                  <span className="font-code-mono text-xs text-on-surface-variant">
                    {fichaPersona.equiposAsignadosHoy.length} activo(s)
                  </span>
                </div>

                {fichaPersona.equiposAsignadosHoy.length === 0 ? (
                  <p className="text-body-sm text-on-surface-variant py-3">
                    Esta persona no tiene equipos asignados activos en este
                    momento.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {fichaPersona.equiposAsignadosHoy.map((eq) => (
                      <div
                        key={eq.entregaId}
                        className="rounded-xl border border-surface-container bg-surface-container-low/60 p-4 flex flex-col gap-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <span className="font-title-sm text-body-base font-bold text-on-surface block truncate">
                              {eq.nombreEquipo}
                            </span>
                            <span className="font-body-sm text-[12px] text-on-surface-variant">
                              {eq.marcaModelo || 'Sin marca/modelo'}
                            </span>
                          </div>
                          <EstadoFirmaBadge estado={eq.estadoFirma} />
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-xs font-code-mono">
                          <span className="px-2 py-0.5 rounded bg-surface-container-lowest border border-outline-variant/40 text-primary font-bold">
                            Placa: {eq.placa || '—'}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-surface-container-lowest border border-outline-variant/40 text-on-surface">
                            S/N: {eq.serial || '—'}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-surface-container text-[12px] text-on-surface-variant">
                          <span className="inline-flex items-center gap-1">
                            <Calendar size={12} />
                            <span>
                              Entregado:{' '}
                              {eq.fechaEntrega
                                ? formatearFechaColombia(eq.fechaEntrega)
                                : '—'}
                            </span>
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              abrirEquipoDesdePersona(
                                eq.placa || eq.serial,
                                eq.equipoIdInventario
                              )
                            }
                            className="inline-flex items-center gap-1 text-primary font-semibold hover:underline cursor-pointer"
                          >
                            <span>Abrir ficha</span>
                            <ArrowUpRight size={13} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Historial de la persona */}
              <section className="bg-surface-container-lowest rounded-xl p-6 shadow-xs border border-surface-container flex flex-col gap-4">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-surface-container">
                  <div className="flex items-center gap-2.5">
                    <History size={18} className="text-primary" />
                    <h2 className="font-headline-sm text-headline-sm text-on-surface font-bold">
                      Historial del colaborador
                    </h2>
                  </div>
                  <span className="font-code-mono text-xs text-on-surface-variant">
                    {fichaPersona.historial.length} evento(s)
                  </span>
                </div>

                <TablaHistorialEventos
                  eventos={fichaPersona.historial}
                  mostrarColumnaEquipo={true}
                  puedeVerActas={permisos.generarActa}
                  descargandoDevolucionId={descargandoDevolucionId}
                  onAbrirActaEntrega={onAbrirActaEntrega}
                  onAbrirActaDevolucion={(ev) =>
                    void handleAbrirActaDevolucion(ev)
                  }
                  onAbrirEquipo={abrirEquipoDesdePersona}
                />
              </section>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function CampoFicha({
  label,
  valor,
  mono = false,
  icono,
  className = '',
}: {
  label: string;
  valor?: string;
  mono?: boolean;
  icono?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-lg border border-surface-container bg-surface-container-low/50 px-3 py-2 flex flex-col gap-0.5 min-w-0 ${className}`}
    >
      <span className="font-label-caps text-[10px] uppercase text-outline font-semibold flex items-center gap-1">
        {icono}
        <span className="truncate">{label}</span>
      </span>
      <span
        className={`text-body-sm text-on-surface font-semibold break-words ${
          mono ? 'font-code-mono text-[12px]' : ''
        }`}
      >
        {valor?.trim() || '—'}
      </span>
    </div>
  );
}

function TablaHistorialEventos({
  eventos,
  mostrarColumnaEquipo,
  puedeVerActas,
  descargandoDevolucionId,
  onAbrirActaEntrega,
  onAbrirActaDevolucion,
  onAbrirPersona,
  onAbrirEquipo,
}: {
  eventos: EventoHistorialEquipo[];
  mostrarColumnaEquipo: boolean;
  puedeVerActas: boolean;
  descargandoDevolucionId: string | null;
  onAbrirActaEntrega: (
    entrega: EntregaEquipo,
    pestana?: 'generar' | 'firmada'
  ) => void;
  onAbrirActaDevolucion: (ev: EventoHistorialEquipo) => void;
  onAbrirPersona?: (correoONombre: string) => void;
  onAbrirEquipo?: (placaOSerial: string) => void;
}) {
  return (
    <div className="overflow-x-auto rounded-lg border border-surface-container">
      <table className="w-full text-left border-collapse min-w-[760px]">
        <thead>
          <tr className="bg-surface-container-low text-on-surface-variant font-label-caps text-[11px] uppercase tracking-wider border-b border-surface-container">
            <th className="px-3.5 py-2.5">Fecha</th>
            <th className="px-3.5 py-2.5">Evento</th>
            <th className="px-3.5 py-2.5">
              {mostrarColumnaEquipo ? 'Equipo' : 'Responsable'}
            </th>
            <th className="px-3.5 py-2.5">Estado</th>
            <th className="px-3.5 py-2.5">Condición</th>
            <th className="px-3.5 py-2.5 text-right">Actas</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-surface-container text-body-sm">
          {eventos.map((ev) => (
            <tr
              key={ev.id}
              className="hover:bg-surface-container-low/50 transition-colors"
            >
              <td className="px-3.5 py-3 font-code-mono text-xs text-on-surface whitespace-nowrap">
                {ev.fecha ? formatearFechaColombia(ev.fecha) : '—'}
              </td>
              <td className="px-3.5 py-3 whitespace-nowrap">
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                    ev.tipo === 'entrega'
                      ? 'bg-brand-green-50 text-brand-green-action border-brand-green-dark/25'
                      : ev.tipo === 'devolucion'
                        ? 'bg-sky-50 text-sky-800 border-sky-200'
                        : 'bg-error-container text-on-error-container border-error/30'
                  }`}
                >
                  {ev.tipo === 'entrega'
                    ? 'Entrega'
                    : ev.tipo === 'devolucion'
                      ? `Devolución R${ev.actaDevolucion?.numeroDevolucion ?? 1}`
                      : 'Anulación'}
                </span>
              </td>
              <td className="px-3.5 py-3">
                {mostrarColumnaEquipo ? (
                  <div className="flex flex-col">
                    <button
                      type="button"
                      onClick={() =>
                        onAbrirEquipo?.(ev.equipoPlaca || ev.equipoSerial)
                      }
                      className="font-semibold text-on-surface hover:text-primary text-left cursor-pointer"
                    >
                      {ev.equipoResumen}
                    </button>
                    <span className="font-code-mono text-[11px] text-on-surface-variant">
                      Placa: {ev.equipoPlaca || '—'} · S/N:{' '}
                      {ev.equipoSerial || '—'}
                    </span>
                  </div>
                ) : (
                  <div className="flex flex-col">
                    {onAbrirPersona ? (
                      <button
                        type="button"
                        onClick={() =>
                          onAbrirPersona(ev.correo || ev.responsable)
                        }
                        className="font-semibold text-on-surface hover:text-primary text-left cursor-pointer"
                      >
                        {ev.responsable}
                      </button>
                    ) : (
                      <span className="font-semibold text-on-surface">
                        {ev.responsable}
                      </span>
                    )}
                    <span className="text-[11px] text-on-surface-variant">
                      {ev.cargo || ev.correo || '—'}
                    </span>
                  </div>
                )}
              </td>
              <td className="px-3.5 py-3 whitespace-nowrap">
                <span className="font-medium text-on-surface">{ev.estado}</span>
              </td>
              <td className="px-3.5 py-3 whitespace-nowrap text-on-surface-variant">
                {ev.condicion}
              </td>
              <td className="px-3.5 py-3 text-right whitespace-nowrap">
                <div className="inline-flex items-center justify-end gap-1.5 flex-wrap">
                  {puedeVerActas && (
                    <button
                      type="button"
                      onClick={() =>
                        onAbrirActaEntrega(
                          ev.actaEntrega.entrega,
                          ev.actaEntrega.tieneFirmada ? 'firmada' : 'generar'
                        )
                      }
                      className="inline-flex items-center gap-1 px-2 py-1 rounded bg-surface-container-low hover:bg-brand-green-50 border border-outline-variant/50 text-primary text-[11px] font-semibold transition-colors cursor-pointer"
                      title={`Acta de entrega ${ev.actaEntrega.codigoActa} (${ev.actaEntrega.estadoFirma})`}
                    >
                      <FileText size={12} />
                      <span>Acta entrega</span>
                    </button>
                  )}

                  {ev.actaDevolucion && (
                    <button
                      type="button"
                      disabled={descargandoDevolucionId === ev.id}
                      onClick={() => onAbrirActaDevolucion(ev)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded bg-sky-50 hover:bg-sky-100 border border-sky-200 text-sky-800 text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-50"
                      title={`Acta de devolución ${ev.actaDevolucion.numeroActa} (${ev.actaDevolucion.estado})`}
                    >
                      {descargandoDevolucionId === ev.id ? (
                        <Loader2 size={12} className="animate-spin" />
                      ) : (
                        <Download size={12} />
                      )}
                      <span>Acta devolución</span>
                    </button>
                  )}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
