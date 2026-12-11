import { useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  Download,
  Eye,
  FileText,
  RefreshCw,
  Search,
} from 'lucide-react';
import { useManuales } from '../hooks/useManuales';
import type { ManualArchivo } from '../services/manualesService';
import type { ScreenId } from '../data/types';
import { VisorPdfModal } from './VisorPdfModal';
import {
  Breadcrumb,
  Button,
  DataTable,
  ErrorState,
  Input,
  PageHeader,
  StatusBadge,
  type DataTableColumn,
  type SortDirection,
  type TableDensity,
} from './ui';

interface ManualesTICProps {
  globalSearch?: string;
  onNavigate?: (screen: ScreenId) => void;
  onTriggerToast?: (title: string, desc: string, icon?: string) => void;
}

export function ManualesTIC({
  globalSearch = '',
  onNavigate,
  onTriggerToast,
}: ManualesTICProps) {
  const {
    manuales,
    manualesFiltrados,
    cargando,
    errorCarga,
    busqueda,
    setBusqueda,
    accionEnCurso,
    estadosFilas,
    recargar,
    verManual,
    descargar,
  } = useManuales();

  const [recargandoManual, setRecargandoManual] = useState(false);
  const [manualVisualizando, setManualVisualizando] = useState<{
    manual: ManualArchivo;
    blob: Blob;
  } | null>(null);

  const [density, setDensity] = useState<TableDensity>('comfortable');
  const [sortBy, setSortBy] = useState<string>('nombre');
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc');

  // Sincronizar término de búsqueda local con el global del encabezado si aplica
  const terminoEfectivo = busqueda || globalSearch;

  const listaFiltrada = useMemo(() => {
    if (!busqueda && globalSearch) {
      const term = globalSearch.trim().toLowerCase();
      return manuales.filter((m) => m.nombre.toLowerCase().includes(term));
    }
    return manualesFiltrados;
  }, [manuales, manualesFiltrados, busqueda, globalSearch]);

  const manualesOrdenados = useMemo(() => {
    const lista = [...listaFiltrada];
    lista.sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'nombre') {
        cmp = a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' });
      } else if (sortBy === 'tamano') {
        cmp = a.tamanoBytes - b.tamanoBytes;
      } else if (sortBy === 'modificado') {
        const fechaA = a.fechaModificacionRaw ?? a.fechaModificacion;
        const fechaB = b.fechaModificacionRaw ?? b.fechaModificacion;
        cmp = fechaA.localeCompare(fechaB);
      }
      return sortDirection === 'asc' ? cmp : -cmp;
    });
    return lista;
  }, [listaFiltrada, sortBy, sortDirection]);

  const handleRecargar = async () => {
    setRecargandoManual(true);
    try {
      await recargar();
      onTriggerToast?.(
        'Lista actualizada',
        'Se verificaron los manuales en SharePoint.',
        'sync'
      );
    } catch {
      onTriggerToast?.(
        'Error de sincronización',
        'No se pudo actualizar la lista de manuales.',
        'error'
      );
    } finally {
      setRecargandoManual(false);
    }
  };

  const handleVer = async (manual: ManualArchivo) => {
    try {
      const blob = await verManual(manual);
      setManualVisualizando({ manual, blob });
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No se pudo abrir el visor del manual.';
      onTriggerToast?.('Error al visualizar', msg, 'error');
    }
  };

  const handleDescargar = async (manual: ManualArchivo) => {
    try {
      await descargar(manual);
      onTriggerToast?.(
        'Descarga completada',
        `El manual "${manual.nombre}" se guardó en su equipo.`,
        'download_done'
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Error al descargar el archivo.';
      onTriggerToast?.('Error de descarga', msg, 'error');
    }
  };

  const columns = useMemo<DataTableColumn<ManualArchivo>[]>(
    () => [
      {
        id: 'nombre',
        header: 'Manual / Documento',
        sortable: true,
        cell: (manual) => {
          const estadoFila = estadosFilas[manual.id];
          const esError = estadoFila?.estado === 'error';
          return (
            <div
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 'var(--space-3)',
                minWidth: 0,
              }}
            >
              <div
                style={{
                  width: '2.25rem',
                  height: '2.25rem',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--status-error-bg)',
                  color: 'var(--status-error-dot)',
                  border: '1px solid var(--status-error-border)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                  marginTop: '2px',
                }}
                aria-hidden="true"
              >
                <FileText size={18} />
              </div>
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  minWidth: 0,
                }}
              >
                <span
                  style={{
                    fontWeight: 600,
                    fontSize: 'var(--text-body-size)',
                    color: 'var(--text-primary)',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    maxWidth: '520px',
                  }}
                  title={manual.nombre}
                >
                  {manual.nombre}
                </span>
                <span
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: 'var(--text-caption-size)',
                    color: 'var(--text-muted)',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    maxWidth: '520px',
                  }}
                  title={manual.path || manual.nombre}
                >
                  {manual.path || manual.nombre}
                </span>
                {esError && estadoFila?.mensaje && (
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 'var(--space-1)',
                      fontSize: 'var(--text-caption-size)',
                      color: 'var(--status-error-text)',
                      background: 'var(--status-error-bg)',
                      border: '1px solid var(--status-error-border)',
                      padding: '1px 6px',
                      borderRadius: 'var(--radius-sm)',
                      marginTop: 'var(--space-1)',
                      width: 'fit-content',
                    }}
                  >
                    <AlertCircle size={12} aria-hidden="true" />
                    {estadoFila.mensaje}
                  </span>
                )}
              </div>
            </div>
          );
        },
      },
      {
        id: 'formato',
        header: 'Formato',
        align: 'center',
        width: '100px',
        cell: () => <StatusBadge status=".PDF" size="sm" />,
      },
      {
        id: 'tamano',
        header: 'Tamaño',
        sortable: true,
        width: '130px',
        cell: (manual) => (
          <span
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: 'var(--text-small-size)',
              fontWeight: 600,
              color: 'var(--text-primary)',
            }}
          >
            {manual.tamanoLegible}
          </span>
        ),
      },
      {
        id: 'modificado',
        header: 'Modificado',
        sortable: true,
        width: '180px',
        cell: (manual) => (
          <span
            style={{
              fontSize: 'var(--text-small-size)',
              color: 'var(--text-secondary)',
            }}
          >
            {manual.fechaModificacion}
          </span>
        ),
      },
    ],
    [estadosFilas]
  );

  const renderRowActions = (manual: ManualArchivo) => {
    const estadoFila = estadosFilas[manual.id];
    const estaCargandoVisor =
      estadoFila?.estado === 'cargando' ||
      (accionEnCurso?.id === manual.id && accionEnCurso.tipo === 'ver');
    const estaDescargando =
      estadoFila?.estado === 'descargando' ||
      (accionEnCurso?.id === manual.id && accionEnCurso.tipo === 'descargar');
    const esExito = estadoFila?.estado === 'exito';
    const hayOtraOperacion =
      Boolean(accionEnCurso) && accionEnCurso?.id !== manual.id;

    return (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'flex-end',
          gap: 'var(--space-2)',
        }}
      >
        <Button
          variant="secondary"
          size="sm"
          leftIcon={<Eye size={15} />}
          loading={estaCargandoVisor}
          loadingText="Cargando…"
          disabled={estaCargandoVisor || estaDescargando || hayOtraOperacion}
          onClick={() => void handleVer(manual)}
          title="Previsualizar manual en el visor interno"
        >
          Ver
        </Button>
        <Button
          variant={esExito ? 'secondary' : 'primary'}
          size="sm"
          leftIcon={esExito ? <Check size={15} /> : <Download size={15} />}
          loading={estaDescargando}
          loadingText="Descargando…"
          disabled={estaDescargando || estaCargandoVisor || hayOtraOperacion}
          onClick={() => void handleDescargar(manual)}
          title="Descargar archivo PDF al equipo"
        >
          {esExito ? 'Listo' : 'Descargar'}
        </Button>
      </div>
    );
  };

  const toolbarNode = (
    <>
      <div
        style={{
          minWidth: '260px',
          maxWidth: '440px',
          flex: '1 1 260px',
        }}
      >
        <Input
          leftIcon={<Search size={16} />}
          placeholder="Buscar por nombre de manual o guía técnica…"
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          clearable
          onClear={() => setBusqueda('')}
          aria-label="Buscar manuales"
        />
      </div>

      <div
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 'var(--space-2)',
          fontSize: 'var(--text-small-size)',
          color: 'var(--text-muted)',
          fontWeight: 500,
          marginLeft: 'auto',
          paddingRight: 'var(--space-2)',
        }}
      >
        <span
          style={{
            padding: '2px 8px',
            borderRadius: 'var(--radius-md)',
            background: 'var(--surface-sunken)',
            border: '1px solid var(--border-subtle)',
            fontFamily: 'var(--font-mono)',
            fontWeight: 600,
            color: 'var(--text-primary)',
          }}
        >
          {terminoEfectivo
            ? `${manualesOrdenados.length} / ${manuales.length}`
            : manuales.length}
        </span>
        <span className="hidden sm:inline">
          {manualesOrdenados.length === 1
            ? 'manual disponible'
            : 'manuales disponibles'}
        </span>
      </div>
    </>
  );

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 'var(--space-6)',
        width: '100%',
        paddingBottom: 'var(--space-8)',
      }}
    >
      {/* Cabecera institucional */}
      <PageHeader
        breadcrumb={
          <Breadcrumb
            items={
              onNavigate
                ? [
                    {
                      label: 'Relación de Entregas',
                      onClick: () => onNavigate('relacion-de-entregas'),
                    },
                    {
                      label: 'Manuales TIC',
                      current: true,
                    },
                  ]
                : [
                    {
                      label: 'Manuales TIC',
                      current: true,
                    },
                  ]
            }
          />
        }
        badge={
          <StatusBadge
            tone="brand"
            dot
            label="Visualización y descarga interna sin pestañas externas"
          />
        }
        title="Manuales TIC"
        description="Documentación técnica, guías operativas y manuales de procedimientos en formato PDF. Visualiza en pantalla o descarga directamente con un solo clic, sin redirigir a SharePoint."
        actions={
          <Button
            variant="secondary"
            size="md"
            leftIcon={
              <RefreshCw
                size={16}
                className={cargando || recargandoManual ? 'animate-spin' : ''}
              />
            }
            onClick={() => void handleRecargar()}
            disabled={cargando || recargandoManual}
            title="Consultar la carpeta en SharePoint para nuevos manuales"
          >
            {cargando || recargandoManual ? 'Actualizando…' : 'Actualizar lista'}
          </Button>
        }
      />

      {/* Alerta de error de carga de SharePoint */}
      {errorCarga && (
        <ErrorState
          title="No se pudo cargar la lista de manuales"
          description={
            <div>
              <p>{errorCarga}</p>
              <p
                style={{
                  marginTop: 'var(--space-1)',
                  fontSize: 'var(--text-caption-size)',
                  color: 'var(--text-muted)',
                }}
              >
                Verifique que la carpeta{' '}
                <code
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontWeight: 600,
                  }}
                >
                  /TIC/MANUALES CONTOSO PDF
                </code>{' '}
                exista en la biblioteca «Documentos compartidos» del sitio de SharePoint y que cuente con permisos de lectura.
              </p>
            </div>
          }
          onRetry={() => void handleRecargar()}
          retryLabel="Reintentar"
        />
      )}

      {/* Tabla de manuales con ordenación, densidad y estado vacío */}
      <DataTable<ManualArchivo>
        data={manualesOrdenados}
        columns={columns}
        getRowId={(m) => m.id}
        loading={cargando}
        density={density}
        onDensityChange={setDensity}
        sortBy={sortBy}
        sortDirection={sortDirection}
        onSortChange={(colId, dir) => {
          setSortBy(colId);
          setSortDirection(dir);
        }}
        rowActions={renderRowActions}
        rowActionsHeader="Acciones"
        toolbar={toolbarNode}
        emptyTitle={
          terminoEfectivo
            ? 'No se encontraron manuales con el criterio de búsqueda'
            : 'No hay manuales disponibles en esta carpeta'
        }
        emptyDescription={
          terminoEfectivo
            ? 'Intente modificar el texto de búsqueda o limpiar el filtro para ver todos los documentos.'
            : 'La carpeta /TIC/MANUALES CONTOSO PDF en SharePoint aún no contiene archivos .pdf.'
        }
        emptyAction={
          terminoEfectivo ? (
            <Button variant="secondary" size="sm" onClick={() => setBusqueda('')}>
              Limpiar búsqueda
            </Button>
          ) : undefined
        }
        ariaLabel="Tabla de manuales TIC"
      />

      {/* Modal visor embebido 100% CSP-safe en hilo principal */}
      {manualVisualizando && (
        <VisorPdfModal
          key={manualVisualizando.manual.id}
          manual={manualVisualizando.manual}
          blob={manualVisualizando.blob}
          onClose={() => setManualVisualizando(null)}
          onDescargar={(manual) => void handleDescargar(manual)}
          descargando={
            accionEnCurso?.id === manualVisualizando.manual.id &&
            accionEnCurso.tipo === 'descargar'
          }
        />
      )}
    </div>
  );
}
