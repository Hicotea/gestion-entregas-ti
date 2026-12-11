/**
 * Tabla de actas de habilitación de dispositivos (USB / Bluetooth).
 * Incluye búsqueda, filtro por tipo de vigencia y filtro "Próximas a vencer (7 días)"
 * (calculado solo sobre vigencias temporales), además de descarga de PDF sin firmar o PDF firmado adjunto.
 */
import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Clock,
  Download,
  ExternalLink,
  FileCheck2,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { VerDetallesError } from './ErrorBoundary';
import {
  TIPOS_VIGENCIA_HABILITACION,
  type ActaHabilitacion,
  type TipoVigenciaHabilitacion,
} from '../data/actaHabilitacionConstantes';
import { descargarPdf } from '../data/actaPdf';
import { descargarActaHabilitacionPdf } from '../data/actaHabilitacionPdf';
import {
  calcularDiasRestantesVigencia,
  esActaProximaAVencer,
  obtenerPdfAdjuntoActa,
  tienePdfFirmadoAdjunto,
} from '../services/actaHabilitacionService';
import type { DetalleErrorConector } from '../services/errorConector';

interface TablaActasHabilitacionProps {
  actas: ActaHabilitacion[];
  cargando: boolean;
  errorDetalle?: DetalleErrorConector | null;
  globalSearch?: string;
  mostrarBotonNueva?: boolean;
  onRefresh: () => void;
  onNuevaActa: () => void;
  onAbrirActa: (acta: ActaHabilitacion) => void;
  onTriggerToast?: (title: string, desc: string, icon?: string) => void;
}

function formatearFechaCorta(iso: string): string {
  if (!iso?.trim()) return '—';
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  return iso;
}

export function TablaActasHabilitacion({
  actas,
  cargando,
  errorDetalle,
  globalSearch = '',
  mostrarBotonNueva = true,
  onRefresh,
  onNuevaActa,
  onAbrirActa,
  onTriggerToast,
}: TablaActasHabilitacionProps) {
  const [busqueda, setBusqueda] = useState('');
  const [filtroVigencia, setFiltroVigencia] = useState<
    TipoVigenciaHabilitacion | 'todas'
  >('todas');
  const [soloProximasVencer, setSoloProximasVencer] = useState(false);
  const [descargandoId, setDescargandoId] = useState<string | null>(null);

  const resumen = useMemo(() => {
    let conPdfFirmado = 0;
    let sinPdfFirmado = 0;
    let proximas7Dias = 0;

    for (const a of actas) {
      if (tienePdfFirmadoAdjunto(a.adjuntos, a.tieneAdjuntos)) {
        conPdfFirmado += 1;
      } else {
        sinPdfFirmado += 1;
      }
      if (esActaProximaAVencer(a, 7)) {
        proximas7Dias += 1;
      }
    }

    return {
      total: actas.length,
      conPdfFirmado,
      sinPdfFirmado,
      proximas7Dias,
    };
  }, [actas]);

  const actasFiltradas = useMemo(() => {
    const qLocal = busqueda.trim().toLowerCase();
    const qGlobal = globalSearch.trim().toLowerCase();
    return actas.filter((acta) => {
      if (filtroVigencia !== 'todas' && acta.tipoVigencia !== filtroVigencia) {
        return false;
      }
      if (soloProximasVencer && !esActaProximaAVencer(acta, 7)) {
        return false;
      }
      if (qLocal || qGlobal) {
        const texto = [
          acta.consecutivo,
          acta.colaborador,
          acta.cedula,
          acta.correoColaborador,
          acta.area,
          acta.sede,
          acta.equipo,
          acta.serial,
          acta.jefeNombre,
          ...acta.permisos,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (qLocal && !texto.includes(qLocal)) return false;
        if (qGlobal && !texto.includes(qGlobal)) return false;
      }
      return true;
    });
  }, [actas, busqueda, globalSearch, filtroVigencia, soloProximasVencer]);

  const handleDescargarPdfFila = async (acta: ActaHabilitacion) => {
    setDescargandoId(acta.id || acta.consecutivo);
    try {
      const pdfGuardado = await obtenerPdfAdjuntoActa(acta);
      if (pdfGuardado) {
        descargarPdf(pdfGuardado.bytes, pdfGuardado.nombre);
        onTriggerToast?.(
          'PDF firmado descargado',
          `Se recuperó ${pdfGuardado.nombre} desde SharePoint.`,
          'picture_as_pdf'
        );
        return;
      }
      await descargarActaHabilitacionPdf(acta);
      onTriggerToast?.(
        'PDF descargado',
        `Se generó ${acta.consecutivo}.pdf en formato carta Contoso TIC.`,
        'picture_as_pdf'
      );
    } catch {
      onTriggerToast?.(
        'Error al descargar PDF',
        'No se pudo obtener ni generar el PDF del acta seleccionada.',
        'error'
      );
    } finally {
      setDescargandoId(null);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Contadores de resumen (sin seguimiento ni etiquetas de trámite) */}
      <div className="grid grid-cols-2 md:grid-cols-2 lg:grid-cols-2 xl:grid-cols-4 gap-3">
        <div className="rounded-xl border border-surface-container bg-surface-container-lowest p-4 shadow-2xs">
          <div className="text-[11px] font-semibold uppercase text-on-surface-variant">
            Total actas
          </div>
          <div className="mt-1 font-headline-sm text-[22px] font-bold text-on-surface">
            {resumen.total}
          </div>
        </div>
        <div className="rounded-xl border border-brand-green-dark/30 bg-brand-green-50 p-4 shadow-2xs">
          <div className="text-[11px] font-semibold uppercase text-brand-green-action">
            PDF firmado adjunto
          </div>
          <div className="mt-1 font-headline-sm text-[22px] font-bold text-brand-green-action">
            {resumen.conPdfFirmado}
          </div>
        </div>
        <div className="rounded-xl border border-surface-container bg-surface-container-lowest p-4 shadow-2xs">
          <div className="text-[11px] font-semibold uppercase text-on-surface-variant">
            Sin PDF firmado
          </div>
          <div className="mt-1 font-headline-sm text-[22px] font-bold text-on-surface">
            {resumen.sinPdfFirmado}
          </div>
        </div>
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 shadow-2xs">
          <div className="text-[11px] font-semibold uppercase text-amber-800">
            Próximas a vencer (≤ 7 días)
          </div>
          <div className="mt-1 font-headline-sm text-[22px] font-bold text-amber-900">
            {resumen.proximas7Dias}
          </div>
        </div>
      </div>

      {/* Barra de búsqueda y filtros */}
      <div className="rounded-xl border border-surface-container bg-surface-container-lowest p-4 shadow-xs flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1">
          <div className="relative flex-1" style={{ minWidth: '220px' }}>
            <Search
              size={15}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-outline pointer-events-none"
            />
            <input
              type="text"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar por consecutivo, colaborador, cédula, serial..."
              className="w-full h-9 pl-9 pr-3 rounded-lg border border-surface-container-highest bg-white text-[13px] text-on-surface focus:border-primary focus:outline-none"
            />
          </div>

          <select
            aria-label="Filtrar por tipo de vigencia"
            value={filtroVigencia}
            onChange={(e) =>
              setFiltroVigencia(
                e.target.value as TipoVigenciaHabilitacion | 'todas'
              )
            }
            className="h-9 px-3 rounded-lg border border-surface-container-highest bg-white text-[12px] font-semibold text-on-surface"
          >
            <option value="todas">Todas las vigencias</option>
            {TIPOS_VIGENCIA_HABILITACION.map((tipo) => (
              <option key={tipo} value={tipo}>
                {tipo}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setSoloProximasVencer((v) => !v)}
            className={`inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-lg border text-[12px] font-bold transition-colors cursor-pointer shrink-0 ${
              soloProximasVencer
                ? 'bg-amber-100 border-amber-400 text-amber-900'
                : 'bg-white border-surface-container-highest text-on-surface-variant hover:bg-surface-container-low'
            }`}
          >
            <Clock size={14} />
            <span>Próximas a vencer (7 días)</span>
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={cargando}
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-surface-container-highest bg-white hover:bg-surface-container text-[12px] font-semibold text-on-surface cursor-pointer disabled:opacity-50"
          >
            <RefreshCw size={14} className={cargando ? 'animate-spin' : ''} />
            <span>Actualizar</span>
          </button>
          {mostrarBotonNueva && (
            <button
              type="button"
              onClick={onNuevaActa}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-brand-green hover:bg-brand-green-dark text-brand-black border border-brand-green-dark/30 text-[12px] font-bold shadow-xs cursor-pointer"
            >
              <ShieldCheck size={14} />
              <span>Nueva acta de habilitación</span>
            </button>
          )}
        </div>
      </div>

      {errorDetalle && (
        <div
          role="alert"
          className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-[12px] text-amber-900 flex flex-col gap-1.5"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle size={16} className="text-amber-700 shrink-0 mt-0.5" />
            <div>
              <strong>No se pudo consultar la lista ActasHabilitacion en SharePoint.</strong>{' '}
              {errorDetalle.mensajeUsuario}
            </div>
          </div>
          <VerDetallesError detalle={errorDetalle} />
        </div>
      )}

      {/* Tabla */}
      <div className="rounded-xl border border-surface-container bg-surface-container-lowest shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-[12px]">
            <thead>
              <tr className="bg-surface-container-low border-b border-surface-container text-[11px] uppercase font-bold text-on-surface-variant">
                <th className="px-4 py-3">Consecutivo</th>
                <th className="px-4 py-3">Colaborador</th>
                <th className="px-4 py-3">Equipo / Serial</th>
                <th className="px-4 py-3">Permisos</th>
                <th className="px-4 py-3">Vigencia</th>
                <th className="px-4 py-3">PDF firmado</th>
                <th className="px-4 py-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-container">
              {cargando && actas.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-4 py-12 text-center text-on-surface-variant"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Loader2 size={16} className="animate-spin text-primary" />
                      <span>Consultando actas de habilitación…</span>
                    </span>
                  </td>
                </tr>
              ) : actasFiltradas.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-4 py-12 text-center text-on-surface-variant"
                  >
                    {actas.length === 0
                      ? 'Aún no hay actas de habilitación registradas.'
                      : 'No hay actas que coincidan con los filtros seleccionados.'}
                  </td>
                </tr>
              ) : (
                actasFiltradas.map((acta) => {
                  const dias = calcularDiasRestantesVigencia(acta);
                  const proxima = esActaProximaAVencer(acta, 7);
                  const conPdfFirmado = tienePdfFirmadoAdjunto(
                    acta.adjuntos,
                    acta.tieneAdjuntos
                  );

                  return (
                    <tr
                      key={acta.id || acta.consecutivo}
                      className="hover:bg-surface-container-low/60 transition-colors"
                    >
                      <td className="px-4 py-3 align-top">
                        <div className="font-code-mono font-bold text-on-surface">
                          {acta.consecutivo}
                        </div>
                        <div className="text-[11px] text-on-surface-variant">
                          {formatearFechaCorta(acta.fechaEmision)}
                        </div>
                      </td>
                      <td className="px-4 py-3 align-top">
                        <div className="font-semibold text-on-surface">
                          {acta.colaborador || '—'}
                        </div>
                        <div className="text-[11px] text-on-surface-variant">
                          C.C. {acta.cedula || '—'}
                          {acta.area ? ` · ${acta.area}` : ''}
                        </div>
                        {acta.jefeNombre && (
                          <div className="text-[11px] text-outline">
                            Jefe: {acta.jefeNombre}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 align-top">
                        <div className="font-medium text-on-surface">
                          {acta.equipo || '—'}
                        </div>
                        {acta.serial && (
                          <div className="font-code-mono text-[11px] text-on-surface-variant">
                            {acta.serial}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 align-top">
                        <div
                          className="flex flex-wrap gap-1"
                          style={{ maxWidth: '220px' }}
                        >
                          {acta.permisos.map((p) => (
                            <span
                              key={p}
                              className="px-2 py-0.5 rounded bg-surface-container text-[11px] font-medium text-on-surface"
                            >
                              {p}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="px-4 py-3 align-top">
                        {acta.tipoVigencia === 'Temporal' ? (
                          <div className="flex flex-col gap-0.5">
                            <span className="font-medium text-on-surface">
                              {formatearFechaCorta(acta.fechaInicio)} →{' '}
                              {formatearFechaCorta(acta.fechaFin)}
                            </span>
                            {dias !== null && (
                              <span
                                className={`text-[11px] font-bold ${
                                  dias < 0
                                    ? 'text-red-700'
                                    : proxima
                                      ? 'text-amber-800'
                                      : 'text-on-surface-variant'
                                }`}
                              >
                                {dias < 0
                                  ? `Plazo cumplido hace ${Math.abs(dias)} día(s)`
                                  : dias === 0
                                    ? 'Vence hoy'
                                    : `Vence en ${dias} día(s)`}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-on-surface-variant">
                            Indefinida mientras ocupe el cargo
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 align-top">
                        {conPdfFirmado ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-brand-green-50 text-brand-green-action border border-brand-green-dark/30">
                            <FileCheck2 size={12} />
                            <span>PDF firmado adjunto</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-surface-container text-on-surface-variant border border-outline-variant/60">
                            Sin PDF firmado
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 align-top text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => onAbrirActa(acta)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-brand-green-dark/30 bg-brand-green-50 hover:bg-brand-green text-brand-green-action text-[11px] font-bold cursor-pointer"
                          >
                            <ExternalLink size={12} />
                            <span>Abrir</span>
                          </button>
                          <button
                            type="button"
                            disabled={
                              descargandoId === (acta.id || acta.consecutivo)
                            }
                            onClick={() => void handleDescargarPdfFila(acta)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-outline-variant bg-white hover:bg-surface-container text-on-surface text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                            title={
                              conPdfFirmado
                                ? 'Descargar PDF firmado adjunto en SharePoint'
                                : 'Descargar PDF para firma externa'
                            }
                          >
                            {descargandoId === (acta.id || acta.consecutivo) ? (
                              <Loader2 size={12} className="animate-spin" />
                            ) : conPdfFirmado ? (
                              <FileCheck2 size={12} />
                            ) : (
                              <Download size={12} />
                            )}
                            <span>{conPdfFirmado ? 'PDF firmado' : 'PDF'}</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
