import { useEffect, useMemo, useRef, useState } from 'react';
import { getAllDeliveriesPaginado } from '../data/sharepoint';
import { listarProductosStockPaginado, type ProductoStock } from '../data/stock';
import type { EntregaEquipo } from '../data/types';
import {
  aplicar,
  comparar,
  consultarColumnasFaltantesInventario,
  descargarReporteImportacion,
  generarPlantilla,
  leerArchivo,
  obtenerCamposNoGuardadosPorColumnaFaltante,
  validar,
  type EquipoSoloEnEntrega,
  type FilaComparadaExcel,
  type ItemAplicarExcel,
  type OpcionResueltaEquipo,
  type ResultadoAplicacionExcel,
} from '../services/inventarioExcelService';

export interface ImportarEquiposProps {
  open: boolean;
  productosActuales: ProductoStock[];
  entregasActuales: EntregaEquipo[];
  onClose: () => void;
  onImportSuccess: () => Promise<void>;
  onTriggerToast: (title: string, desc: string, icon?: string) => void;
}

type FiltroVistaPrevia =
  | 'todos'
  | 'nuevo'
  | 'actualizar'
  | 'sin_cambios'
  | 'error'
  | 'responsable_distinto'
  | 'solo_entregas';

function obtenerOpcionActiva(fila: FilaComparadaExcel): OpcionResueltaEquipo {
  return fila.usarResponsableExcel
    ? fila.resueltoPorExcel
    : fila.resueltoPorEntrega;
}

export function ImportarEquipos({
  open,
  productosActuales,
  entregasActuales,
  onClose,
  onImportSuccess,
  onTriggerToast,
}: ImportarEquiposProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [nombreArchivo, setNombreArchivo] = useState<string>('');
  const [analizandoArchivo, setAnalizandoArchivo] = useState(false);
  const [errorLectura, setErrorLectura] = useState<string | null>(null);

  const [filasComparadas, setFilasComparadas] = useState<FilaComparadaExcel[]>(
    []
  );
  const [soloEnEntregas, setSoloEnEntregas] = useState<EquipoSoloEnEntrega[]>(
    []
  );
  const [vistaPreviaLista, setVistaPreviaLista] = useState(false);

  const [filtroTab, setFiltroTab] = useState<FiltroVistaPrevia>('todos');
  const [busquedaPreview, setBusquedaPreview] = useState('');

  // Columnas extendidas que faltan en SharePoint
  const [columnasFaltantes, setColumnasFaltantes] = useState<string[]>([]);

  useEffect(() => {
    if (!open) return;
    let activo = true;
    consultarColumnasFaltantesInventario()
      .then((faltantes) => {
        if (activo) {
          setColumnasFaltantes(faltantes);
        }
      })
      .catch(() => {
        if (activo) {
          setColumnasFaltantes([]);
        }
      });
    return () => {
      activo = false;
    };
  }, [open]);

  // Confirmación, progreso y resultado final
  const [confirmandoImportacion, setConfirmandoImportacion] = useState(false);
  const [importando, setImportando] = useState(false);
  const [progresoActual, setProgresoActual] = useState(0);
  const [progresoTotal, setProgresoTotal] = useState(0);
  const [resultadoFinal, setResultadoFinal] =
    useState<ResultadoAplicacionExcel | null>(null);

  const reiniciarEstado = () => {
    setNombreArchivo('');
    setAnalizandoArchivo(false);
    setErrorLectura(null);
    setFilasComparadas([]);
    setSoloEnEntregas([]);
    setVistaPreviaLista(false);
    setFiltroTab('todos');
    setBusquedaPreview('');
    setConfirmandoImportacion(false);
    setImportando(false);
    setProgresoActual(0);
    setProgresoTotal(0);
    setResultadoFinal(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleCerrar = () => {
    if (importando || analizandoArchivo) return;
    reiniciarEstado();
    onClose();
  };

  const procesarArchivoSeleccionado = async (file: File) => {
    setErrorLectura(null);
    setResultadoFinal(null);
    setConfirmandoImportacion(false);

    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    if (ext !== 'xlsx' && ext !== 'csv' && ext !== 'xls') {
      setErrorLectura(
        'Formato no permitido. Seleccione un archivo .xlsx o .csv.'
      );
      return;
    }

    setNombreArchivo(file.name);
    setAnalizandoArchivo(true);

    try {
      const filasCrudas = await leerArchivo(file);
      if (filasCrudas.length === 0) {
        throw new Error(
          'El archivo no contiene filas de equipos para importar (recuerde que la fila con Serial = "EJEMPLO" se ignora).'
        );
      }

      const filasValidadas = validar(filasCrudas);

      // Consultar inventario y entregas actualizados con paginación completa
      const [resInv, resEnt] = await Promise.all([
        listarProductosStockPaginado().catch(() => ({
          items: productosActuales,
          parcial: false,
        })),
        entregasActuales.length > 0
          ? Promise.resolve({ items: entregasActuales, parcial: false })
          : getAllDeliveriesPaginado().catch(() => ({
              items: entregasActuales,
              parcial: false,
            })),
      ]);

      const comparacion = comparar(
        filasValidadas,
        resInv.items.length > 0 ? resInv.items : productosActuales,
        resEnt.items.length > 0 ? resEnt.items : entregasActuales
      );

      setFilasComparadas(comparacion.filas);
      setSoloEnEntregas(comparacion.soloEnEntregas);
      setVistaPreviaLista(true);
      setFiltroTab('todos');
    } catch (err) {
      setVistaPreviaLista(false);
      setFilasComparadas([]);
      setSoloEnEntregas([]);
      setErrorLectura(
        err instanceof Error
          ? err.message
          : 'No se pudo leer o validar el archivo seleccionado.'
      );
    } finally {
      setAnalizandoArchivo(false);
    }
  };

  // Contadores de PASO 6.1
  const contadores = useMemo(() => {
    let nuevos = 0;
    let actualizar = 0;
    let sinCambios = 0;
    let conError = 0;
    let responsableDistinto = 0;

    for (const f of filasComparadas) {
      const op = obtenerOpcionActiva(f);
      if (op.estadoFila === 'nuevo') nuevos += 1;
      else if (op.estadoFila === 'actualizar') actualizar += 1;
      else if (op.estadoFila === 'sin_cambios') sinCambios += 1;
      else if (op.estadoFila === 'error') conError += 1;

      if (f.responsableDistinto) {
        responsableDistinto += 1;
      }
    }

    return {
      todos: filasComparadas.length,
      nuevos,
      actualizar,
      sinCambios,
      conError,
      responsableDistinto,
      soloEntregas: soloEnEntregas.length,
    };
  }, [filasComparadas, soloEnEntregas]);

  // Filas filtradas según pestaña activa y buscador
  const filasVisibles = useMemo(() => {
    if (filtroTab === 'solo_entregas') return [];
    const q = busquedaPreview.trim().toLowerCase();

    return filasComparadas.filter((f) => {
      const op = obtenerOpcionActiva(f);
      if (filtroTab === 'nuevo' && op.estadoFila !== 'nuevo') return false;
      if (filtroTab === 'actualizar' && op.estadoFila !== 'actualizar')
        return false;
      if (filtroTab === 'sin_cambios' && op.estadoFila !== 'sin_cambios')
        return false;
      if (filtroTab === 'error' && op.estadoFila !== 'error') return false;
      if (filtroTab === 'responsable_distinto' && !f.responsableDistinto)
        return false;

      if (q) {
        const texto = [
          f.serialMostrar,
          f.placaMostrar,
          op.valoresFinales.marca,
          op.valoresFinales.modelo,
          op.valoresFinales.responsable,
          f.responsableEntrega,
          f.responsableExcel,
          op.valoresFinales.centroOperativo,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!texto.includes(q)) return false;
      }
      return true;
    });
  }, [filasComparadas, filtroTab, busquedaPreview]);

  const soloEnEntregasVisibles = useMemo(() => {
    const q = busquedaPreview.trim().toLowerCase();
    if (!q) return soloEnEntregas;
    return soloEnEntregas.filter((e) => {
      const texto = [
        e.serial,
        e.placa,
        e.marca,
        e.modelo,
        e.responsable,
        e.centroOperativo,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return texto.includes(q);
    });
  }, [soloEnEntregas, busquedaPreview]);

  // Elementos seleccionados para importar
  const resumenSeleccion = useMemo(() => {
    const items: ItemAplicarExcel[] = [];
    let crearCount = 0;
    let actualizarCount = 0;

    for (const f of filasComparadas) {
      if (!f.seleccionado) continue;
      const op = obtenerOpcionActiva(f);
      if (op.estadoFila === 'nuevo') {
        crearCount += 1;
        items.push({
          idFila: f.idFila,
          numeroFila: f.numeroFila,
          origen: 'excel',
          accion: 'crear',
          valores: op.valoresFinales,
          fechaUltimaEntrega: op.fechaUltimaEntrega,
          entregaAsignada: op.entregaAsignada,
          cambios: [],
        });
      } else if (op.estadoFila === 'actualizar') {
        actualizarCount += 1;
        items.push({
          idFila: f.idFila,
          numeroFila: f.numeroFila,
          origen: 'excel',
          accion: 'actualizar',
          idInventarioExistente: f.idInventarioExistente,
          modifiedExistente: f.modifiedExistente,
          valores: op.valoresFinales,
          fechaUltimaEntrega: op.fechaUltimaEntrega,
          entregaAsignada: op.entregaAsignada,
          cambios: op.cambios,
        });
      }
    }

    for (const se of soloEnEntregas) {
      if (!se.seleccionado) continue;
      crearCount += 1;
      items.push({
        idFila: se.idFila,
        origen: 'solo_entrega',
        accion: 'crear',
        valores: {
          serial: se.serial,
          placa: se.placa || null,
          tipoProducto: se.tipoProducto,
          marca: se.marca,
          modelo: se.modelo,
          procesador: se.procesador,
          ram: se.ram,
          almacenamiento: se.almacenamiento,
          propietario: se.propietario,
          estado: 'Entregado',
          responsable: se.responsable,
          correo: se.correo,
          telefono: se.telefono,
          ciudad: se.ciudad,
          centroOperativo: se.centroOperativo,
          acta: se.entregaId,
          vigenciaInicio: null,
          vigenciaFin: null,
          observaciones: se.observaciones,
        },
        fechaUltimaEntrega: se.fechaEntrega,
        entregaAsignada: se.entregaId,
        cambios: [],
      });
    }

    return {
      items,
      crearCount,
      actualizarCount,
      totalSeleccionados: items.length,
    };
  }, [filasComparadas, soloEnEntregas]);

  const toggleSeleccionFila = (idFila: string, checked: boolean) => {
    setFilasComparadas((prev) =>
      prev.map((f) => {
        if (f.idFila !== idFila) return f;
        const op = obtenerOpcionActiva(f);
        if (op.estadoFila === 'error' || op.estadoFila === 'sin_cambios') {
          return { ...f, seleccionado: false };
        }
        return { ...f, seleccionado: checked };
      })
    );
  };

  const toggleUsarResponsableExcel = (idFila: string, usarExcel: boolean) => {
    setFilasComparadas((prev) =>
      prev.map((f) => {
        if (f.idFila !== idFila) return f;
        const nuevaOp = usarExcel ? f.resueltoPorExcel : f.resueltoPorEntrega;
        const puedeSeleccionarse =
          nuevaOp.estadoFila === 'nuevo' || nuevaOp.estadoFila === 'actualizar';
        return {
          ...f,
          usarResponsableExcel: usarExcel,
          seleccionado: puedeSeleccionarse ? true : false,
        };
      })
    );
  };

  const toggleSeleccionarVisiblesExcel = (checked: boolean) => {
    const idsVisibles = new Set(filasVisibles.map((f) => f.idFila));
    setFilasComparadas((prev) =>
      prev.map((f) => {
        if (!idsVisibles.has(f.idFila)) return f;
        const op = obtenerOpcionActiva(f);
        if (op.estadoFila !== 'nuevo' && op.estadoFila !== 'actualizar') {
          return { ...f, seleccionado: false };
        }
        return { ...f, seleccionado: checked };
      })
    );
  };

  const toggleSeleccionSoloEntrega = (idFila: string, checked: boolean) => {
    setSoloEnEntregas((prev) =>
      prev.map((e) => (e.idFila === idFila ? { ...e, seleccionado: checked } : e))
    );
  };

  const toggleSeleccionarTodosSoloEntrega = (checked: boolean) => {
    const idsVisibles = new Set(soloEnEntregasVisibles.map((e) => e.idFila));
    setSoloEnEntregas((prev) =>
      prev.map((e) =>
        idsVisibles.has(e.idFila) ? { ...e, seleccionado: checked } : e
      )
    );
  };

  const ejecutarImportacionConfirmada = async () => {
    if (importando || resumenSeleccion.totalSeleccionados === 0) return;

    setConfirmandoImportacion(false);
    setImportando(true);
    setProgresoActual(0);
    setProgresoTotal(resumenSeleccion.totalSeleccionados);

    try {
      const resultado = await aplicar(
        resumenSeleccion.items,
        (procesados, total) => {
          setProgresoActual(procesados);
          setProgresoTotal(total);
        },
        columnasFaltantes
      );

      setResultadoFinal(resultado);
      await onImportSuccess();
      onTriggerToast(
        'Importación finalizada',
        `Creados: ${resultado.creados} · Actualizados: ${resultado.actualizados} · Fallidos: ${resultado.fallidos}`,
        resultado.fallidos > 0 ? 'warning' : 'check_circle'
      );
    } catch (err) {
      setErrorLectura(
        err instanceof Error
          ? err.message
          : 'Ocurrió un error durante la importación por lotes.'
      );
    } finally {
      setImportando(false);
    }
  };

  if (!open) return null;

  const usarAnchoAmplio = vistaPreviaLista && !resultadoFinal;
  const porcentajeProgreso =
    progresoTotal > 0
      ? Math.min(100, Math.round((progresoActual / progresoTotal) * 100))
      : 0;

  return (
    <div
      className="ui-modal-portal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="importar-equipos-title"
    >
      <div className="ui-modal-portal__backdrop" onClick={handleCerrar} />
      <div
        className={`ui-modal-card w-full ${
          usarAnchoAmplio ? 'max-w-5xl' : 'max-w-3xl'
        } rounded-xl bg-surface-container-lowest shadow-xl border border-surface-container flex flex-col overflow-hidden`}
      >
        {/* Header fijo igual al estilo de Nuevo préstamo */}
        <div className="p-space-lg border-b border-surface-container flex items-center justify-between bg-surface-container-low shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-brand-green/20 text-brand-green-dark flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[22px]">
                upload_file
              </span>
            </div>
            <div>
              <h2
                id="importar-equipos-title"
                className="font-title-md text-title-md font-bold text-brand-black"
              >
                Importar equipos desde Excel
              </h2>
              <p className="font-body-sm text-body-sm text-on-surface-variant">
                Valida, cruza con Relación de Entregas (solo lectura) y actualiza
                Equipos de cómputo en Inventario_Stock.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={importando || analizandoArchivo}
            onClick={handleCerrar}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-outline hover:bg-surface-container hover:text-on-surface disabled:opacity-50"
            aria-label="Cerrar modal"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        {/* Cuerpo con scroll interno */}
        <div className="p-space-lg overflow-y-auto flex-1 space-y-5">
          {/* Aviso amarillo destacado si faltan columnas extendidas en SharePoint */}
          {columnasFaltantes.length > 0 && !resultadoFinal && (
            <div
              role="status"
              className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 font-body-sm text-xs flex items-start gap-2.5 shadow-sm"
            >
              <span className="material-symbols-outlined text-[20px] text-amber-700 shrink-0 mt-0.5">
                warning
              </span>
              <div className="space-y-1">
                <p className="font-bold text-amber-900">
                  Estas columnas no existen en SharePoint y sus datos NO se guardarán:
                </p>
                <p className="font-code-mono text-[11px] text-amber-950 font-semibold leading-relaxed">
                  {columnasFaltantes.join(', ')}
                </p>
              </div>
            </div>
          )}

          {/* Barra superior de selección de archivo y descarga de plantilla */}
          {!resultadoFinal && (
            <div className="rounded-xl border border-surface-container bg-surface-container-low/60 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.csv"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void procesarArchivoSeleccionado(f);
                  }}
                />
                <button
                  type="button"
                  disabled={analizandoArchivo || importando}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-brand-green text-brand-black hover:bg-brand-green-dark font-title-sm text-xs font-bold shadow-sm transition-colors disabled:opacity-60 shrink-0"
                >
                  <span className="material-symbols-outlined text-[18px]">
                    folder_open
                  </span>
                  <span>
                    {nombreArchivo ? 'Cambiar archivo' : 'Seleccionar archivo (.xlsx / .csv)'}
                  </span>
                </button>
                {nombreArchivo ? (
                  <div className="flex flex-col min-w-0">
                    <span className="font-title-sm text-xs font-semibold text-on-surface truncate">
                      {nombreArchivo}
                    </span>
                    <span className="font-body-sm text-[11px] text-outline">
                      {analizandoArchivo
                        ? 'Leyendo y comparando contra Inventario_Stock y RelacionEntregas...'
                        : `${filasComparadas.length} fila(s) leída(s)`}
                    </span>
                  </div>
                ) : (
                  <span className="font-body-sm text-xs text-on-surface-variant">
                    Acepta archivos <strong>.xlsx</strong> y <strong>.csv</strong>{' '}
                    con las columnas de Equipos de cómputo.
                  </span>
                )}
              </div>

              <button
                type="button"
                disabled={importando}
                onClick={() => generarPlantilla()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-surface-container-highest bg-surface-container-lowest text-on-surface hover:bg-surface-container font-title-sm text-xs font-semibold transition-colors shrink-0"
              >
                <span className="material-symbols-outlined text-[16px] text-primary">
                  download
                </span>
                <span>Descargar plantilla</span>
              </button>
            </div>
          )}

          {/* Error de lectura */}
          {errorLectura && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3.5 rounded-xl bg-error-container/70 border border-error/20 text-on-error-container font-body-sm text-xs"
            >
              <span className="material-symbols-outlined text-[18px] text-error shrink-0">
                error
              </span>
              <span>{errorLectura}</span>
            </div>
          )}

          {/* Estado inicial sin archivo */}
          {!vistaPreviaLista && !analizandoArchivo && !resultadoFinal && (
            <div
              onClick={() => fileInputRef.current?.click()}
              className="rounded-xl border-2 border-dashed border-surface-container-highest hover:border-primary/50 bg-surface-container-lowest p-8 text-center cursor-pointer transition-colors"
            >
              <div className="w-12 h-12 rounded-full bg-surface-container mx-auto flex items-center justify-center text-primary mb-3">
                <span className="material-symbols-outlined text-[26px]">
                  table_view
                </span>
              </div>
              <p className="font-title-sm text-title-sm font-bold text-brand-black">
                Haga clic aquí para elegir su archivo Excel (.xlsx) o CSV (.csv)
              </p>
              <p className="font-body-sm text-xs text-on-surface-variant mt-1 max-w-lg mx-auto">
                El sistema validará cada fila, respetará ceros a la izquierda en
                placas y seriales, no borrará datos existentes cuando una celda
                venga vacía y cruzará automáticamente con las entregas activas.
              </p>
            </div>
          )}

          {/* Indicador de carga mientras analiza */}
          {analizandoArchivo && (
            <div className="rounded-xl border border-surface-container p-8 text-center space-y-2">
              <span className="material-symbols-outlined text-[30px] text-primary animate-spin">
                sync
              </span>
              <p className="font-title-sm text-sm font-bold text-on-surface">
                Analizando archivo y comparando registros...
              </p>
              <p className="font-body-sm text-xs text-on-surface-variant">
                Consultando Inventario_Stock y RelacionEntregas para detectar
                equipos nuevos, cambios y entregas activas.
              </p>
            </div>
          )}

          {/* PASO 6: VISTA PREVIA Y COMPARACIÓN */}
          {vistaPreviaLista && !resultadoFinal && (
            <div className="space-y-4">
              {/* Tarjetas de contadores / filtros */}
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
                <button
                  type="button"
                  onClick={() => setFiltroTab('todos')}
                  className={`p-2.5 rounded-lg border text-left transition-all ${
                    filtroTab === 'todos'
                      ? 'border-primary bg-secondary-container/40 shadow-sm'
                      : 'border-surface-container bg-surface-container-lowest hover:bg-surface-container-low'
                  }`}
                >
                  <div className="font-label-caps text-[10px] uppercase text-outline font-bold">
                    Filas Excel
                  </div>
                  <div className="font-stat-lg text-lg font-bold text-on-surface tabular-nums">
                    {contadores.todos}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setFiltroTab('nuevo')}
                  className={`p-2.5 rounded-lg border text-left transition-all ${
                    filtroTab === 'nuevo'
                      ? 'border-emerald-600 bg-emerald-50 shadow-sm'
                      : 'border-surface-container bg-surface-container-lowest hover:bg-surface-container-low'
                  }`}
                >
                  <div className="font-label-caps text-[10px] uppercase text-emerald-800 font-bold">
                    Nuevos
                  </div>
                  <div className="font-stat-lg text-lg font-bold text-emerald-700 tabular-nums">
                    {contadores.nuevos}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setFiltroTab('actualizar')}
                  className={`p-2.5 rounded-lg border text-left transition-all ${
                    filtroTab === 'actualizar'
                      ? 'border-sky-600 bg-sky-50 shadow-sm'
                      : 'border-surface-container bg-surface-container-lowest hover:bg-surface-container-low'
                  }`}
                >
                  <div className="font-label-caps text-[10px] uppercase text-sky-800 font-bold">
                    Actualizar
                  </div>
                  <div className="font-stat-lg text-lg font-bold text-sky-700 tabular-nums">
                    {contadores.actualizar}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setFiltroTab('sin_cambios')}
                  className={`p-2.5 rounded-lg border text-left transition-all ${
                    filtroTab === 'sin_cambios'
                      ? 'border-outline bg-surface-container shadow-sm'
                      : 'border-surface-container bg-surface-container-lowest hover:bg-surface-container-low'
                  }`}
                >
                  <div className="font-label-caps text-[10px] uppercase text-outline font-bold">
                    Sin cambios
                  </div>
                  <div className="font-stat-lg text-lg font-bold text-on-surface-variant tabular-nums">
                    {contadores.sinCambios}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setFiltroTab('error')}
                  className={`p-2.5 rounded-lg border text-left transition-all ${
                    filtroTab === 'error'
                      ? 'border-error bg-error-container/50 shadow-sm'
                      : 'border-surface-container bg-surface-container-lowest hover:bg-surface-container-low'
                  }`}
                >
                  <div className="font-label-caps text-[10px] uppercase text-error font-bold">
                    Con error
                  </div>
                  <div className="font-stat-lg text-lg font-bold text-error tabular-nums">
                    {contadores.conError}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setFiltroTab('responsable_distinto')}
                  className={`p-2.5 rounded-lg border text-left transition-all ${
                    filtroTab === 'responsable_distinto'
                      ? 'border-amber-600 bg-amber-50 shadow-sm'
                      : 'border-surface-container bg-surface-container-lowest hover:bg-surface-container-low'
                  }`}
                >
                  <div className="font-label-caps text-[10px] uppercase text-amber-900 font-bold">
                    Resp. distinto
                  </div>
                  <div className="font-stat-lg text-lg font-bold text-amber-800 tabular-nums">
                    {contadores.responsableDistinto}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setFiltroTab('solo_entregas')}
                  className={`p-2.5 rounded-lg border text-left transition-all ${
                    filtroTab === 'solo_entregas'
                      ? 'border-purple-600 bg-purple-50 shadow-sm'
                      : 'border-surface-container bg-surface-container-lowest hover:bg-surface-container-low'
                  }`}
                >
                  <div className="font-label-caps text-[10px] uppercase text-purple-900 font-bold">
                    Solo en entregas
                  </div>
                  <div className="font-stat-lg text-lg font-bold text-purple-800 tabular-nums">
                    {contadores.soloEntregas}
                  </div>
                </button>
              </div>

              {/* Buscador y acciones rápidas de selección */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="relative flex-1">
                  <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-outline text-[18px]">
                    search
                  </span>
                  <input
                    type="text"
                    value={busquedaPreview}
                    onChange={(e) => setBusquedaPreview(e.target.value)}
                    placeholder="Filtrar vista previa por serial, placa, marca, modelo o responsable..."
                    className="w-full h-9 pl-9 pr-3 rounded-lg border border-surface-container-highest bg-surface-container-lowest text-xs text-on-surface placeholder:text-outline focus:outline-none focus:border-primary"
                  />
                </div>

                {filtroTab === 'solo_entregas' ? (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => toggleSeleccionarTodosSoloEntrega(true)}
                      className="px-2.5 py-1.5 rounded-lg border border-surface-container-highest bg-surface-container-lowest hover:bg-surface-container font-title-sm text-[11px] font-semibold text-on-surface"
                    >
                      Marcar todos ({soloEnEntregasVisibles.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleSeleccionarTodosSoloEntrega(false)}
                      className="px-2.5 py-1.5 rounded-lg border border-surface-container-highest bg-surface-container-lowest hover:bg-surface-container font-title-sm text-[11px] font-semibold text-on-surface-variant"
                    >
                      Desmarcar todos
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => toggleSeleccionarVisiblesExcel(true)}
                      className="px-2.5 py-1.5 rounded-lg border border-surface-container-highest bg-surface-container-lowest hover:bg-surface-container font-title-sm text-[11px] font-semibold text-on-surface"
                    >
                      Marcar aplicables
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleSeleccionarVisiblesExcel(false)}
                      className="px-2.5 py-1.5 rounded-lg border border-surface-container-highest bg-surface-container-lowest hover:bg-surface-container font-title-sm text-[11px] font-semibold text-on-surface-variant"
                    >
                      Desmarcar visibles
                    </button>
                  </div>
                )}
              </div>

              {/* Tabla de vista previa: Pestaña "Solo en entregas" vs Filas del Excel */}
              {filtroTab === 'solo_entregas' ? (
                <div className="rounded-xl border border-surface-container overflow-hidden">
                  <div className="px-4 py-2.5 bg-purple-50/70 border-b border-surface-container flex items-center justify-between gap-2">
                    <span className="font-body-sm text-xs text-purple-950">
                      Equipos con entrega activa en{' '}
                      <strong>RelacionEntregas</strong> que no están ni en el
                      Excel ni en <strong>Inventario_Stock</strong>. Márquelos si
                      desea crearlos en el inventario.
                    </span>
                  </div>
                  <div className="overflow-x-auto max-h-[360px]">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-surface-container-low border-b border-surface-container font-label-caps text-[10px] uppercase text-outline">
                          <th className="p-2.5 w-10 text-center">Crear</th>
                          <th className="p-2.5">Serial / Placa</th>
                          <th className="p-2.5">Equipo (Marca · Modelo)</th>
                          <th className="p-2.5">Especificaciones</th>
                          <th className="p-2.5">Responsable en Entrega</th>
                          <th className="p-2.5">Centro operativo / Acta</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-surface-container">
                        {soloEnEntregasVisibles.length === 0 ? (
                          <tr>
                            <td
                              colSpan={6}
                              className="p-6 text-center text-on-surface-variant"
                            >
                              No hay equipos pendientes solo en entregas con el
                              filtro actual.
                            </td>
                          </tr>
                        ) : (
                          soloEnEntregasVisibles.map((se) => (
                            <tr
                              key={se.idFila}
                              className="hover:bg-surface-container-low/50"
                            >
                              <td className="p-2.5 text-center">
                                <input
                                  type="checkbox"
                                  checked={se.seleccionado}
                                  onChange={(e) =>
                                    toggleSeleccionSoloEntrega(
                                      se.idFila,
                                      e.target.checked
                                    )
                                  }
                                  aria-label={`Seleccionar equipo ${se.serial}`}
                                  className="w-4 h-4 accent-brand-green-dark cursor-pointer"
                                />
                              </td>
                              <td className="p-2.5 font-code-mono">
                                <div className="font-bold text-on-surface">
                                  {se.serial}
                                </div>
                                <div className="text-[11px] text-outline">
                                  Placa: {se.placa || '—'}
                                </div>
                              </td>
                              <td className="p-2.5">
                                <div className="font-semibold text-on-surface">
                                  {se.marca} {se.modelo}
                                </div>
                                <div className="text-[11px] text-outline">
                                  {se.tipoProducto}
                                </div>
                              </td>
                              <td className="p-2.5 text-[11px] text-on-surface-variant">
                                {[se.procesador, se.ram, se.almacenamiento]
                                  .filter(Boolean)
                                  .join(' · ') || '—'}
                              </td>
                              <td className="p-2.5">
                                <div className="font-semibold text-on-surface">
                                  {se.responsable}
                                </div>
                                {se.correo && (
                                  <div className="text-[11px] text-outline">
                                    {se.correo}
                                  </div>
                                )}
                              </td>
                              <td className="p-2.5 text-[11px] text-on-surface-variant">
                                <div>{se.centroOperativo || '—'}</div>
                                <div className="font-code-mono text-outline">
                                  Entrega #{se.entregaId}{' '}
                                  {se.fechaEntrega ? `(${se.fechaEntrega})` : ''}
                                </div>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-surface-container overflow-hidden">
                  <div className="overflow-x-auto max-h-[380px]">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-surface-container-low border-b border-surface-container font-label-caps text-[10px] uppercase text-outline">
                          <th className="p-2.5 w-10 text-center">Imp.</th>
                          <th className="p-2.5 w-14">Fila</th>
                          <th className="p-2.5">Estado</th>
                          <th className="p-2.5">Serial / Placa</th>
                          <th className="p-2.5">Equipo</th>
                          <th className="p-2.5">Cruce Entrega / Responsable</th>
                          <th className="p-2.5">
                            Cambios detectados / Errores de validación
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-surface-container">
                        {filasVisibles.length === 0 ? (
                          <tr>
                            <td
                              colSpan={7}
                              className="p-6 text-center text-on-surface-variant"
                            >
                              No hay filas que coincidan con el filtro seleccionado.
                            </td>
                          </tr>
                        ) : (
                          filasVisibles.map((f) => {
                            const op = obtenerOpcionActiva(f);
                            const v = op.valoresFinales;
                            const deshabilitado =
                              op.estadoFila === 'error' ||
                              op.estadoFila === 'sin_cambios';

                            return (
                              <tr
                                key={f.idFila}
                                className={`hover:bg-surface-container-low/50 align-top ${
                                  op.estadoFila === 'error'
                                    ? 'bg-error-container/15'
                                    : ''
                                }`}
                              >
                                <td className="p-2.5 text-center">
                                  <input
                                    type="checkbox"
                                    checked={f.seleccionado && !deshabilitado}
                                    disabled={deshabilitado}
                                    onChange={(e) =>
                                      toggleSeleccionFila(
                                        f.idFila,
                                        e.target.checked
                                      )
                                    }
                                    aria-label={`Seleccionar fila ${f.numeroFila}`}
                                    className="w-4 h-4 accent-brand-green-dark cursor-pointer disabled:opacity-40"
                                  />
                                </td>
                                <td className="p-2.5 font-code-mono text-outline">
                                  #{f.numeroFila}
                                </td>
                                <td className="p-2.5 whitespace-nowrap">
                                  {op.estadoFila === 'nuevo' && (
                                    <span className="inline-flex px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-label-caps text-[10px] font-bold">
                                      NUEVO
                                    </span>
                                  )}
                                  {op.estadoFila === 'actualizar' && (
                                    <span className="inline-flex px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 font-label-caps text-[10px] font-bold">
                                      ACTUALIZAR
                                    </span>
                                  )}
                                  {op.estadoFila === 'sin_cambios' && (
                                    <span className="inline-flex px-2 py-0.5 rounded-full bg-surface-container text-on-surface-variant font-label-caps text-[10px] font-semibold">
                                      SIN CAMBIOS
                                    </span>
                                  )}
                                  {op.estadoFila === 'error' && (
                                    <span className="inline-flex px-2 py-0.5 rounded-full bg-error-container text-on-error-container font-label-caps text-[10px] font-bold">
                                      CON ERROR
                                    </span>
                                  )}
                                </td>
                                <td className="p-2.5 font-code-mono">
                                  <div className="font-bold text-on-surface">
                                    {f.serialMostrar}
                                  </div>
                                  <div className="text-[11px] text-outline">
                                    Placa: {f.placaMostrar}
                                  </div>
                                </td>
                                <td className="p-2.5">
                                  <div className="font-semibold text-on-surface">
                                    {v.marca || '—'} {v.modelo || ''}
                                  </div>
                                  <div className="text-[11px] text-outline">
                                    {v.tipoProducto || '—'} · Estado:{' '}
                                    <strong>{v.estado || 'Disponible'}</strong>
                                  </div>
                                </td>
                                <td className="p-2.5">
                                  {f.estadoCruceEntrega === 'con_entrega' && (
                                    <div className="space-y-0.5">
                                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-semibold">
                                        Con entrega
                                      </span>
                                      <div className="text-[11px] text-on-surface font-medium">
                                        {v.responsable || '—'}
                                      </div>
                                    </div>
                                  )}
                                  {f.estadoCruceEntrega ===
                                    'responsable_distinto' && (
                                    <div className="space-y-1">
                                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-bold">
                                        Responsable distinto
                                      </span>
                                      <div className="text-[11px] text-on-surface">
                                        <div>
                                          <strong>Entrega:</strong>{' '}
                                          {f.responsableEntrega}
                                        </div>
                                        <div>
                                          <strong>Excel:</strong>{' '}
                                          {f.responsableExcel}
                                        </div>
                                      </div>
                                      <label className="inline-flex items-center gap-1.5 cursor-pointer text-[11px] font-semibold text-primary mt-0.5">
                                        <input
                                          type="checkbox"
                                          checked={f.usarResponsableExcel}
                                          onChange={(e) =>
                                            toggleUsarResponsableExcel(
                                              f.idFila,
                                              e.target.checked
                                            )
                                          }
                                          className="w-3.5 h-3.5 accent-brand-green-dark"
                                        />
                                        <span>Usar el del Excel</span>
                                      </label>
                                    </div>
                                  )}
                                  {f.estadoCruceEntrega === 'sin_entrega' && (
                                    <div className="space-y-0.5">
                                      <span className="inline-flex px-1.5 py-0.5 rounded bg-surface-container text-outline text-[10px]">
                                        Sin entrega registrada
                                      </span>
                                      {v.responsable && (
                                        <div className="text-[11px] text-on-surface">
                                          {v.responsable}
                                        </div>
                                      )}
                                    </div>
                                  )}
                                </td>
                                <td className="p-2.5">
                                  {op.estadoFila === 'error' ? (
                                    <ul className="list-disc list-inside text-error space-y-0.5">
                                      {f.errores.map((err, idx) => (
                                        <li key={idx}>{err}</li>
                                      ))}
                                    </ul>
                                  ) : op.estadoFila === 'actualizar' ? (
                                    <div className="space-y-1.5">
                                      <div className="flex flex-wrap gap-1">
                                        {op.cambios.map((c) => (
                                          <span
                                            key={c.campo}
                                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-sky-50 border border-sky-200 text-sky-950 text-[11px]"
                                          >
                                            <strong>{c.etiqueta}:</strong>{' '}
                                            <span className="line-through text-outline">
                                              {c.valorActual}
                                            </span>{' '}
                                            <span>→</span>{' '}
                                            <span className="font-semibold text-sky-900">
                                              {c.valorNuevo}
                                            </span>
                                          </span>
                                        ))}
                                      </div>
                                      {columnasFaltantes.length > 0 && (() => {
                                        const noG = obtenerCamposNoGuardadosPorColumnaFaltante(
                                          op.valoresFinales,
                                          columnasFaltantes
                                        );
                                        return noG.length > 0 ? (
                                          <div className="text-[10px] text-amber-800 font-medium">
                                            No se guardarán por columna faltante: {noG.join(', ')}
                                          </div>
                                        ) : null;
                                      })()}
                                    </div>
                                  ) : op.estadoFila === 'nuevo' ? (
                                    <div className="space-y-1">
                                      <span className="text-emerald-800 text-[11px] block">
                                        Se creará como Equipo de cómputo (Stock ={' '}
                                        {v.estado === 'Disponible' ? 1 : 0})
                                      </span>
                                      {columnasFaltantes.length > 0 && (() => {
                                        const noG = obtenerCamposNoGuardadosPorColumnaFaltante(
                                          op.valoresFinales,
                                          columnasFaltantes
                                        );
                                        return noG.length > 0 ? (
                                          <div className="text-[10px] text-amber-800 font-medium">
                                            No se guardarán por columna faltante: {noG.join(', ')}
                                          </div>
                                        ) : null;
                                      })()}
                                    </div>
                                  ) : (
                                    <span className="text-outline text-[11px]">
                                      Sin diferencias frente al inventario actual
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
                </div>
              )}

              {/* Paso de confirmación previa a importar (PASO 6.3) */}
              {confirmandoImportacion && !importando && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 text-amber-950 text-xs">
                    <span className="material-symbols-outlined text-[20px] text-amber-700 shrink-0">
                      help
                    </span>
                    <span>
                      Confirmación:{' '}
                      <strong>
                        Se crearán {resumenSeleccion.crearCount} y se actualizarán{' '}
                        {resumenSeleccion.actualizarCount} equipos
                      </strong>{' '}
                      en Inventario_Stock (en lotes de 20). ¿Desea continuar?
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setConfirmandoImportacion(false)}
                      className="px-3 py-1.5 rounded-lg border border-amber-300 bg-white text-amber-950 hover:bg-amber-100 font-title-sm text-xs font-semibold"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={() => void ejecutarImportacionConfirmada()}
                      className="px-3.5 py-1.5 rounded-lg bg-brand-green text-brand-black hover:bg-brand-green-dark font-title-sm text-xs font-bold shadow-sm"
                    >
                      Confirmar e importar
                    </button>
                  </div>
                </div>
              )}

              {/* Barra de progreso en lotes de 20 (PASO 6.4) */}
              {importando && (
                <div className="rounded-xl border border-surface-container bg-surface-container-low p-4 space-y-2">
                  <div className="flex items-center justify-between text-xs font-semibold text-on-surface">
                    <span>
                      Importando equipos en SharePoint (lotes de 20)...
                    </span>
                    <span className="font-code-mono">
                      {progresoActual} / {progresoTotal} ({porcentajeProgreso}%)
                    </span>
                  </div>
                  <div className="w-full h-2.5 rounded-full bg-surface-container-highest overflow-hidden">
                    <div
                      className="h-full bg-brand-green transition-all"
                      style={{ width: `${porcentajeProgreso}%` }}
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* PASO 6.5: RESUMEN FINAL Y DESCARGA DE REPORTE (.xlsx) */}
          {resultadoFinal && (
            <div className="space-y-4">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="material-symbols-outlined text-[26px] text-emerald-700">
                    task_alt
                  </span>
                  <div>
                    <h3 className="font-title-sm text-sm font-bold text-emerald-950">
                      Creados: {resultadoFinal.creados} · Actualizados:{' '}
                      {resultadoFinal.actualizados} · Fallidos:{' '}
                      {resultadoFinal.fallidos}
                    </h3>
                    <p className="font-body-sm text-xs text-emerald-900">
                      Proceso completado sobre la lista Inventario_Stock.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => descargarReporteImportacion(resultadoFinal)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-brand-green text-brand-black hover:bg-brand-green-dark font-title-sm text-xs font-bold shadow-sm shrink-0"
                >
                  <span className="material-symbols-outlined text-[18px]">
                    download
                  </span>
                  <span>Descargar reporte (.xlsx)</span>
                </button>
              </div>

              {resultadoFinal.columnasFaltantesSharePoint.length > 0 && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-amber-950 text-xs space-y-1 shadow-sm">
                  <div className="font-bold flex items-center gap-1.5 text-amber-900">
                    <span className="material-symbols-outlined text-[18px] text-amber-700">
                      warning
                    </span>
                    <span>
                      Estas columnas no existen en SharePoint y sus datos NO se guardaron:
                    </span>
                  </div>
                  <p className="font-code-mono text-[11px] text-amber-950 font-semibold leading-relaxed">
                    {resultadoFinal.columnasFaltantesSharePoint.join(', ')}
                  </p>
                  <p className="text-[11px] text-amber-800">
                    A continuación se detalla por fila qué datos no pudieron guardarse en SharePoint por falta de columna.
                  </p>
                </div>
              )}

              <div className="rounded-xl border border-surface-container overflow-hidden">
                <div className="overflow-x-auto max-h-[300px]">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-surface-container-low border-b border-surface-container font-label-caps text-[10px] uppercase text-outline">
                        <th className="p-2.5">Origen</th>
                        <th className="p-2.5">Serial / Placa</th>
                        <th className="p-2.5">Equipo</th>
                        <th className="p-2.5">Resultado</th>
                        <th className="p-2.5">Detalle</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-surface-container">
                      {resultadoFinal.filasReporte.map((r, idx) => (
                        <tr key={idx} className="align-top hover:bg-surface-container-low/50">
                          <td className="p-2.5 font-code-mono text-outline">
                            {r.origen}
                          </td>
                          <td className="p-2.5 font-code-mono">
                            <strong>{r.serial}</strong>
                            {r.placa ? ` · ${r.placa}` : ''}
                          </td>
                          <td className="p-2.5">
                            <div className="font-semibold text-on-surface">
                              {r.marca} {r.modelo}
                            </div>
                          </td>
                          <td className="p-2.5 whitespace-nowrap">
                            {r.accion === 'Creado' && (
                              <span className="inline-flex px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-label-caps text-[10px] font-bold">
                                CREADO
                              </span>
                            )}
                            {r.accion === 'Actualizado' && (
                              <span className="inline-flex px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 font-label-caps text-[10px] font-bold">
                                ACTUALIZADO
                              </span>
                            )}
                            {r.accion === 'Omitido' && (
                              <span className="inline-flex px-2 py-0.5 rounded-full bg-surface-container text-on-surface-variant font-label-caps text-[10px] font-semibold">
                                OMITIDO
                              </span>
                            )}
                            {r.accion === 'Fallido' && (
                              <span className="inline-flex px-2 py-0.5 rounded-full bg-error-container text-on-error-container font-label-caps text-[10px] font-bold">
                                FALLIDO
                              </span>
                            )}
                          </td>
                          <td className="p-2.5 text-on-surface-variant space-y-1">
                            {r.cambiosTexto && (
                              <div className="text-[11px] text-on-surface">
                                {r.cambiosTexto}
                              </div>
                            )}
                            {r.errorTexto && (
                              <div
                                className={`text-[11px] ${
                                  r.accion === 'Fallido'
                                    ? 'text-error font-medium'
                                    : 'text-amber-800 font-medium'
                                }`}
                              >
                                {r.errorTexto}
                              </div>
                            )}
                            {!r.cambiosTexto && !r.errorTexto && (
                              <span className="text-outline text-[11px]">—</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer fijo alineado a la derecha */}
        <div className="p-space-lg border-t border-surface-container bg-surface-container-low flex items-center justify-between gap-2 shrink-0">
          <div className="font-body-sm text-xs text-on-surface-variant">
            {vistaPreviaLista && !resultadoFinal && (
              <span>
                Seleccionados: <strong>{resumenSeleccion.crearCount}</strong> por
                crear · <strong>{resumenSeleccion.actualizarCount}</strong> por
                actualizar
              </span>
            )}
          </div>

          <div className="flex items-center justify-end gap-2">
            {resultadoFinal ? (
              <>
                <button
                  type="button"
                  onClick={reiniciarEstado}
                  className="px-4 py-2 rounded-lg bg-surface-container text-on-surface hover:bg-surface-container-high font-title-sm text-title-sm"
                >
                  Importar otro archivo
                </button>
                <button
                  type="button"
                  onClick={handleCerrar}
                  className="px-4 py-2 rounded-lg bg-brand-green text-brand-black hover:bg-brand-green-dark font-title-sm text-title-sm font-bold"
                >
                  Cerrar
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  disabled={importando || analizandoArchivo}
                  onClick={handleCerrar}
                  className="px-4 py-2 rounded-lg bg-surface-container text-on-surface hover:bg-surface-container-high font-title-sm text-title-sm disabled:opacity-50"
                >
                  Cancelar
                </button>
                {vistaPreviaLista && (
                  <button
                    type="button"
                    disabled={
                      importando ||
                      analizandoArchivo ||
                      resumenSeleccion.totalSeleccionados === 0
                    }
                    onClick={() => setConfirmandoImportacion(true)}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-brand-green text-brand-black hover:bg-brand-green-dark font-title-sm text-title-sm font-bold disabled:opacity-50"
                  >
                    <span className="material-symbols-outlined text-[18px]">
                      cloud_upload
                    </span>
                    <span>
                      Importar ({resumenSeleccion.totalSeleccionados})
                    </span>
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
