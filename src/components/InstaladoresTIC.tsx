import { useState, type MouseEvent } from 'react';
import { useInstaladores } from '../hooks/useInstaladores';
import {
  construirUrlDescargaDirecta,
  type ExtensionFiltro,
  type InstaladorArchivo,
} from '../services/instaladoresService';
import type { ScreenId } from '../data/types';
import { ErrorBoundary, VerDetallesError } from './ErrorBoundary';

interface InstaladoresTICProps {
  globalSearch?: string;
  onNavigate?: (screen: ScreenId) => void;
  onTriggerToast?: (title: string, desc: string, icon?: string) => void;
}

const EXTENSIONES: Array<{ id: ExtensionFiltro; label: string; icon: string }> = [
  { id: 'todos', label: 'Todos', icon: 'apps' },
  { id: '.exe', label: '.EXE', icon: 'terminal' },
  { id: '.msi', label: '.MSI', icon: 'package_2' },
  { id: '.zip', label: '.ZIP', icon: 'folder_zip' },
];

function obtenerIconoArchivo(extension: string): string {
  switch (extension) {
    case '.exe':
      return 'terminal';
    case '.msi':
      return 'package_2';
    case '.zip':
      return 'folder_zip';
    default:
      return 'description';
  }
}

function obtenerColorBadge(extension: string): string {
  switch (extension) {
    case '.exe':
      return 'bg-brand-green/20 text-brand-green-dark border-brand-green/40';
    case '.msi':
      return 'bg-blue-500/15 text-blue-700 border-blue-500/30';
    case '.zip':
      return 'bg-amber-500/15 text-amber-700 border-amber-500/30';
    default:
      return 'bg-surface-container text-on-surface-variant border-outline-variant/40';
  }
}

function InstaladoresTICContenido({
  globalSearch = '',
  onNavigate,
  onTriggerToast,
}: InstaladoresTICProps) {
  const {
    archivos,
    archivosFiltrados,
    cargando,
    errorCarga,
    detalleErrorCarga,
    busqueda,
    setBusqueda,
    filtroExtension,
    setFiltroExtension,
    descargandoId,
    estadosDescarga,
    conteoPorExtension,
    recargar,
    descargar,
    registrarAperturaArchivoGrande,
  } = useInstaladores(globalSearch);

  const [recargandoManual, setRecargandoManual] = useState(false);

  const terminoEfectivo = busqueda || globalSearch;

  const handleRecargar = async () => {
    setRecargandoManual(true);
    try {
      await recargar();
      onTriggerToast?.(
        'Lista actualizada',
        'Se verificaron los instaladores en SharePoint.',
        'sync'
      );
    } catch {
      onTriggerToast?.(
        'Error de sincronización',
        'No se pudo actualizar la lista de instaladores.',
        'error'
      );
    } finally {
      setRecargandoManual(false);
    }
  };

  const handleDescargarPequeno = async (archivo: InstaladorArchivo) => {
    try {
      const resultado = await descargar(archivo);
      if (!resultado) return;

      if (resultado.modo === 'reclasificado_grande') {
        onTriggerToast?.(
          'Archivo grande detectado',
          `"${archivo.nombre}" supera el límite del conector. Pulse nuevamente el enlace «Descargar» para abrir la descarga directa.`,
          'info'
        );
      } else {
        onTriggerToast?.(
          'Descarga completada',
          `El archivo "${archivo.nombre}" se guardó en su disco local.`,
          'download_done'
        );
      }
    } catch {
      onTriggerToast?.(
        'No se pudo descargar',
        `Revise los detalles del error en la fila de "${archivo.nombre}".`,
        'error'
      );
    }
  };

  const handleClicArchivoGrande = (
    e: MouseEvent<HTMLAnchorElement>,
    archivo: InstaladorArchivo,
    bloqueado: boolean
  ) => {
    if (bloqueado) {
      e.preventDefault();
      return;
    }
    const permitido = registrarAperturaArchivoGrande(archivo);
    if (!permitido) {
      e.preventDefault();
      return;
    }
    onTriggerToast?.(
      'Abriendo descarga…',
      `Se abrió la pestaña de descarga para "${archivo.nombre}".`,
      'open_in_new'
    );
  };

  return (
    <div className="flex flex-col w-full pb-margin-desktop">
      {/* Breadcrumbs */}
      <div className="pt-space-lg pb-space-md">
        <div className="flex flex-wrap items-center justify-between gap-space-md">
          <div className="flex items-center gap-space-xs font-body-sm text-body-sm text-outline">
            {onNavigate && (
              <>
                <button
                  type="button"
                  onClick={() => onNavigate('relacion-de-entregas')}
                  className="hover:text-on-surface transition-colors cursor-pointer"
                >
                  Relación de Entregas
                </button>
                <span className="text-outline-variant font-code-mono">/</span>
              </>
            )}
            <span className="text-on-surface font-title-sm text-title-sm">
              Instaladores TIC
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-brand-green/10 text-brand-green-dark text-[12px] font-semibold border border-brand-green/20">
              <span className="w-2 h-2 rounded-full bg-brand-green" />
              Compatible con equipos nuevos
            </span>
          </div>
        </div>
      </div>

      {/* Encabezado del módulo */}
      <div className="pb-space-xl">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-space-lg">
          <div className="max-w-3xl">
            <h1 className="font-display-lg text-display-lg text-brand-black tracking-tight font-bold">
              Instaladores TIC
            </h1>
            <p className="font-body-base text-body-base text-on-surface-variant mt-1">
              Software corporativo y paquetes oficiales de instalación para configuración de equipos nuevos.
              Los archivos de hasta 50 MB se descargan directamente por el conector; los mayores abren una pestaña de descarga de SharePoint.
            </p>
          </div>
          <div className="flex items-center gap-space-md shrink-0">
            <button
              type="button"
              onClick={() => void handleRecargar()}
              disabled={cargando || recargandoManual}
              className="inline-flex items-center gap-2 px-space-md py-2 h-10 rounded-lg bg-surface-container-lowest text-brand-black border border-outline-variant/40 hover:bg-surface-container font-title-sm text-title-sm transition-colors disabled:opacity-50 shadow-xs cursor-pointer focus:outline-none focus:ring-2 focus:ring-brand-green-dark"
              title="Consultar la carpeta en SharePoint para nuevos archivos"
            >
              <span
                className={`material-symbols-outlined text-[20px] text-primary ${
                  cargando || recargandoManual ? 'animate-spin' : ''
                }`}
              >
                refresh
              </span>
              <span>{cargando || recargandoManual ? 'Actualizando…' : 'Actualizar lista'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Barra de herramientas: Buscador y filtros de extensión */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-space-md mb-space-lg">
        {/* Campo de búsqueda */}
        <div className="relative flex-1 max-w-lg">
          <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-outline text-[20px] pointer-events-none">
            search
          </span>
          <input
            type="text"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar por nombre de instalador o software…"
            className="w-full h-10 pl-10 pr-9 bg-surface-container-lowest rounded-lg border border-outline-variant/40 text-body-base text-on-surface placeholder:text-outline focus:border-brand-green-dark focus:outline-none focus:ring-2 focus:ring-brand-green/30 transition-all shadow-xs"
          />
          {busqueda && (
            <button
              type="button"
              onClick={() => setBusqueda('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-outline hover:text-on-surface p-1 rounded-md"
              aria-label="Limpiar búsqueda"
            >
              <span className="material-symbols-outlined text-[18px]">close</span>
            </button>
          )}
        </div>

        {/* Chips de filtro por extensión */}
        <div
          className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0"
          role="group"
          aria-label="Filtro por tipo de archivo"
        >
          {EXTENSIONES.map((ext) => {
            const activo = filtroExtension === ext.id;
            const conteo =
              ext.id === 'todos'
                ? conteoPorExtension.todos
                : ext.id === '.exe'
                  ? conteoPorExtension.exe
                  : ext.id === '.msi'
                    ? conteoPorExtension.msi
                    : conteoPorExtension.zip;

            return (
              <button
                key={ext.id}
                type="button"
                onClick={() => setFiltroExtension(ext.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-body-sm font-semibold transition-all border shrink-0 cursor-pointer ${
                  activo
                    ? 'bg-brand-black text-white border-brand-black shadow-xs'
                    : 'bg-surface-container-lowest text-on-surface-variant hover:text-brand-black hover:bg-surface-container-low border-outline-variant/40'
                }`}
              >
                <span className="material-symbols-outlined text-[16px]">
                  {ext.icon}
                </span>
                <span>{ext.label}</span>
                <span
                  className={`ml-0.5 px-1.5 py-0.2 rounded-full text-[11px] ${
                    activo
                      ? 'bg-white/20 text-white'
                      : 'bg-surface-container text-on-surface-variant'
                  }`}
                >
                  {conteo}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Alerta de error de carga */}
      {errorCarga && (
        <div
          role="alert"
          className="mb-space-lg flex items-start gap-3 rounded-xl border border-error/30 bg-error-container/70 p-4 text-on-error-container"
        >
          <span className="material-symbols-outlined text-error text-[22px] shrink-0">
            error
          </span>
          <div className="flex-1 min-w-0">
            <h2 className="font-title-sm text-title-sm font-bold text-on-error-container">
              No se pudo cargar la lista de instaladores
            </h2>
            <p className="font-body-sm text-body-sm mt-0.5 text-on-error-container/90">
              {errorCarga}
            </p>
            <p className="font-body-sm text-[12px] text-on-error-container/80 mt-1">
              Verifique que la carpeta{' '}
              <code className="font-code-mono font-semibold">/TIC/Instaladores</code>{' '}
              exista en la biblioteca «Documentos compartidos» del sitio de SharePoint y que cuente con permisos de lectura.
            </p>
            {detalleErrorCarga && (
              <div className="mt-2">
                <VerDetallesError detalle={detalleErrorCarga} />
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => void handleRecargar()}
            className="px-3 py-1.5 rounded-lg bg-surface-container-lowest text-on-surface border border-error/40 hover:bg-surface-container text-body-sm font-semibold shrink-0 cursor-pointer"
          >
            Reintentar
          </button>
        </div>
      )}

      {/* Tabla de instaladores */}
      <div className="rounded-xl border border-outline-variant/30 bg-surface-container-lowest overflow-hidden shadow-xs">
        {cargando ? (
          <div className="flex flex-col items-center justify-center py-16 px-4 text-center">
            <span className="material-symbols-outlined text-[40px] text-brand-green animate-spin mb-3">
              sync
            </span>
            <p className="font-title-sm text-title-sm font-bold text-brand-black">
              Consultando instaladores en SharePoint…
            </p>
            <p className="font-body-sm text-body-sm text-on-surface-variant mt-1">
              Leyendo la biblioteca Documentos compartidos /TIC/Instaladores
            </p>
          </div>
        ) : archivosFiltrados.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 px-4 text-center">
            <div className="w-14 h-14 rounded-full bg-surface-container flex items-center justify-center mb-3 text-outline">
              <span className="material-symbols-outlined text-[28px]">
                {terminoEfectivo || filtroExtension !== 'todos'
                  ? 'search_off'
                  : 'folder_open'}
              </span>
            </div>
            <h2 className="font-title-sm text-title-sm font-bold text-brand-black">
              {terminoEfectivo || filtroExtension !== 'todos'
                ? 'No se encontraron instaladores con los filtros aplicados'
                : 'No hay instaladores disponibles en esta carpeta'}
            </h2>
            <p className="font-body-sm text-body-sm text-on-surface-variant mt-1 max-w-md">
              {terminoEfectivo || filtroExtension !== 'todos'
                ? 'Intente modificar el término de búsqueda o seleccione el filtro «Todos».'
                : 'La carpeta /TIC/Instaladores en SharePoint aún no contiene archivos .exe, .msi o .zip.'}
            </p>
            {(terminoEfectivo || filtroExtension !== 'todos') && (
              <button
                type="button"
                onClick={() => {
                  setBusqueda('');
                  setFiltroExtension('todos');
                }}
                className="mt-4 px-4 py-2 rounded-lg bg-surface-container text-on-surface hover:bg-surface-container-high text-body-sm font-semibold transition-colors cursor-pointer"
              >
                Restablecer filtros
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-outline-variant/30 bg-surface-container-low/70">
                  <th
                    scope="col"
                    className="py-3.5 px-4 font-label-caps text-label-caps text-outline uppercase font-bold tracking-wider"
                  >
                    Software / Archivo
                  </th>
                  <th
                    scope="col"
                    className="py-3.5 px-4 font-label-caps text-label-caps text-outline uppercase font-bold tracking-wider w-28"
                  >
                    Tipo
                  </th>
                  <th
                    scope="col"
                    className="py-3.5 px-4 font-label-caps text-label-caps text-outline uppercase font-bold tracking-wider w-32"
                  >
                    Tamaño
                  </th>
                  <th
                    scope="col"
                    className="py-3.5 px-4 font-label-caps text-label-caps text-outline uppercase font-bold tracking-wider w-44 hidden md:table-cell"
                  >
                    Modificado
                  </th>
                  <th
                    scope="col"
                    className="py-3.5 px-4 font-label-caps text-label-caps text-outline uppercase font-bold tracking-wider text-right w-72"
                  >
                    Acción
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/20">
                {archivosFiltrados.map((archivo) => {
                  const estadoFila = estadosDescarga[archivo.id];
                  const estaDescargando =
                    estadoFila?.estado === 'descargando' ||
                    descargandoId === archivo.id;
                  const estaAbriendoGrande = estadoFila?.estado === 'abriendo';
                  const esExito = estadoFila?.estado === 'exito';
                  const esError = estadoFila?.estado === 'error';
                  const hayOtraDescarga =
                    Boolean(descargandoId) && descargandoId !== archivo.id;

                  const icono = obtenerIconoArchivo(archivo.extension);
                  const badgeColor = obtenerColorBadge(archivo.extension);
                  const urlDirecta =
                    archivo.urlDescargaDirecta ||
                    construirUrlDescargaDirecta(archivo.nombre);

                  return (
                    <tr
                      key={archivo.id}
                      className="hover:bg-surface-container-low/40 transition-colors group"
                    >
                      {/* Nombre, ruta y etiqueta de tamaño */}
                      <td className="py-3 px-4">
                        <div className="flex items-start gap-3 min-w-0">
                          <div className="w-9 h-9 rounded-lg bg-surface-container flex items-center justify-center text-on-surface-variant shrink-0 group-hover:bg-brand-green/20 group-hover:text-brand-green-dark transition-colors mt-0.5">
                            <span className="material-symbols-outlined text-[20px]">
                              {icono}
                            </span>
                          </div>
                          <div className="flex flex-col min-w-0">
                            <span
                              className="font-title-sm text-title-sm font-semibold text-brand-black truncate max-w-sm sm:max-w-md lg:max-w-lg"
                              title={archivo.nombre}
                            >
                              {archivo.nombre}
                            </span>
                            <span className="font-code-mono text-[11px] text-outline truncate max-w-sm">
                              {archivo.path || archivo.nombre}
                            </span>
                            {archivo.esGrande && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20 mt-1 w-fit">
                                <span className="material-symbols-outlined text-[13px]">
                                  open_in_new
                                </span>
                                Archivo grande (&gt; 50 MB)
                              </span>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Tipo / Badge de extensión */}
                      <td className="py-3 px-4 align-top">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-code-mono font-bold uppercase border mt-1 ${badgeColor}`}
                        >
                          {archivo.extension
                            ? archivo.extension.replace('.', '')
                            : 'FILE'}
                        </span>
                      </td>

                      {/* Tamaño */}
                      <td className="py-3 px-4 align-top font-code-mono text-body-sm text-on-surface font-semibold">
                        <div className="mt-1">{archivo.tamanoLegible}</div>
                      </td>

                      {/* Fecha de modificación */}
                      <td className="py-3 px-4 align-top font-body-sm text-body-sm text-on-surface-variant hidden md:table-cell">
                        <div className="mt-1">{archivo.fechaModificacion}</div>
                      </td>

                      {/* Botón / Enlace de descarga y estados por fila */}
                      <td className="py-3 px-4 text-right align-top">
                        <div className="flex flex-col items-end gap-1">
                          {archivo.esGrande ? (
                            <>
                              {/* Excepción explícita para archivos grandes: enlace <a> real en el DOM con target="_blank" */}
                              <a
                                href={urlDirecta}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-disabled={
                                  estaAbriendoGrande || hayOtraDescarga
                                }
                                onClick={(e) =>
                                  handleClicArchivoGrande(
                                    e,
                                    archivo,
                                    estaAbriendoGrande || hayOtraDescarga
                                  )
                                }
                                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg font-title-sm text-title-sm font-semibold transition-all shadow-xs focus:outline-none focus:ring-2 focus:ring-brand-green-dark ${
                                  estaAbriendoGrande
                                    ? 'bg-brand-green/15 text-brand-green-dark border border-brand-green/30 opacity-90 cursor-not-allowed'
                                    : hayOtraDescarga
                                      ? 'bg-surface-container text-outline border border-outline-variant/30 opacity-50 cursor-not-allowed'
                                      : 'bg-brand-green text-brand-black hover:bg-brand-green-dark border border-brand-green-dark/30 hover:border-brand-green-dark cursor-pointer'
                                }`}
                                title={
                                  estaAbriendoGrande
                                    ? 'Abriendo descarga…'
                                    : `Descargar ${archivo.nombre}`
                                }
                              >
                                {estaAbriendoGrande ? (
                                  <>
                                    <span className="material-symbols-outlined text-[18px] animate-spin">
                                      sync
                                    </span>
                                    <span>Abriendo descarga…</span>
                                  </>
                                ) : (
                                  <>
                                    <span className="material-symbols-outlined text-[18px]">
                                      download
                                    </span>
                                    <span>Descargar</span>
                                  </>
                                )}
                              </a>
                              <p className="text-[11px] text-on-surface-variant text-right max-w-[260px] leading-snug mt-0.5">
                                Se abrirá una pestaña breve para iniciar la descarga. Si pide iniciar sesión, usa tu cuenta corporativa.
                              </p>
                            </>
                          ) : estaDescargando ? (
                            <button
                              type="button"
                              disabled
                              className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg bg-brand-green/15 text-brand-green-dark border border-brand-green/30 text-title-sm font-semibold opacity-90 cursor-not-allowed"
                            >
                              <span className="material-symbols-outlined text-[18px] animate-spin">
                                sync
                              </span>
                              <span>Descargando…</span>
                            </button>
                          ) : esExito ? (
                            <div className="flex items-center gap-2">
                              <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-brand-green-dark">
                                <span className="material-symbols-outlined text-[16px] text-brand-green">
                                  check_circle
                                </span>
                                <span>{estadoFila?.mensaje ?? 'Listo'}</span>
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleDescargarPequeno(archivo)
                                }
                                disabled={Boolean(descargandoId)}
                                className="px-2.5 py-1 rounded-md bg-surface-container text-[12px] font-semibold text-on-surface hover:bg-surface-container-high transition-colors disabled:opacity-40 cursor-pointer"
                                title="Descargar nuevamente"
                              >
                                Repetir
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                void handleDescargarPequeno(archivo)
                              }
                              disabled={hayOtraDescarga}
                              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg font-title-sm text-title-sm font-semibold transition-all shadow-xs cursor-pointer focus:outline-none focus:ring-2 focus:ring-brand-green-dark ${
                                hayOtraDescarga
                                  ? 'bg-surface-container text-outline border border-outline-variant/30 opacity-50 cursor-not-allowed'
                                  : 'bg-brand-green text-brand-black hover:bg-brand-green-dark border border-brand-green-dark/30 hover:border-brand-green-dark'
                              }`}
                              title={
                                hayOtraDescarga
                                  ? 'Espere a que termine la descarga actual'
                                  : `Descargar ${archivo.nombre}`
                              }
                            >
                              <span className="material-symbols-outlined text-[18px]">
                                download
                              </span>
                              <span>Descargar</span>
                            </button>
                          )}

                          {/* Estado de error por fila con "Ver detalles" */}
                          {esError && (
                            <div
                              className="flex flex-col items-end gap-0.5 mt-1"
                              role="alert"
                            >
                              <span className="text-[11px] font-semibold text-error text-right inline-flex items-center gap-1">
                                <span className="material-symbols-outlined text-[14px] shrink-0">
                                  error
                                </span>
                                <span>No se pudo descargar</span>
                              </span>
                              {estadoFila?.detalleError && (
                                <VerDetallesError
                                  detalle={estadoFila.detalleError}
                                  alineacion="derecha"
                                />
                              )}
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pie de tabla con información del origen */}
        {!cargando && archivos.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-outline-variant/30 bg-surface-container-low/40 px-4 py-2.5 text-[12px] text-on-surface-variant">
            <div className="flex items-center gap-1.5">
              <span className="material-symbols-outlined text-[16px] text-outline">
                folder
              </span>
              <span>
                Mostrando <strong>{archivosFiltrados.length}</strong> de{' '}
                <strong>{archivos.length}</strong> instalador(es) en{' '}
                <code className="font-code-mono font-semibold text-brand-black">
                  /TIC/Instaladores
                </code>
              </span>
            </div>
            <span className="font-code-mono text-[11px] text-outline">
              SharePoint: ContosoTIC
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

export function InstaladoresTIC(props: InstaladoresTICProps) {
  return (
    <ErrorBoundary modulo="Instaladores TIC">
      <InstaladoresTICContenido {...props} />
    </ErrorBoundary>
  );
}
