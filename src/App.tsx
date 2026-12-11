import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import logoContoso from './assets/logo-contoso.png';
import { exigirPermiso, PermisoDenegadoError } from './auth/permisos';
import { useAuth } from './auth/useAuth';
import { usePermisos } from './auth/usePermisos';
import { ActaDialog } from './components/ActaDialog';
import { AvisosStock, type AvisoStock } from './components/AvisosStock';
import { EliminarEntregaModal } from './components/EliminarEntregaModal';
import { ErrorBoundary, VerDetallesError } from './components/ErrorBoundary';
import { Header } from './components/Header';
import { InstaladoresTIC } from './components/InstaladoresTIC';
import { ManualesTIC } from './components/ManualesTIC';
import { Sidebar } from './components/Sidebar';
import { Toast } from './components/Toast';
import { ErrorState, Spinner } from './components/ui/Feedback';
import {
  extraerDetalleErrorConector,
  type DetalleErrorConector,
} from './services/errorConector';
import {
  describirOperacion,
  ejecutarOperaciones,
  planificarCambiosEdicion,
  planificarDevolucionesEliminacion,
  validarAsignaciones,
  verificarSeriesDisponibles,
  type AsignacionesEntrega,
  type AsignacionCombo,
  type PendienteOperacion,
  type ResultadoGuardado,
} from './data/entregasStock';
import { datosEntregaBloqueados } from './data/firma';
import {
  actualizarEntregaSharePoint,
  construirPayloadEntrega,
  crearEntregaSharePoint,
  eliminarEntregaSharePoint,
  getAllDeliveriesPaginado,
  mapDelivery,
} from './data/sharepoint';
import {
  buscarProductoComboPorNombre,
  listarProductosStockPaginado,
  type ProductoStock,
} from './data/stock';
import type {
  EntregaEquipo,
  FichaTecnicaTarget,
  ItemInventarioEntrega,
  ScreenId,
  ToastMessage,
} from './data/types';
import { descontar, validarDisponibilidad } from './services/inventarioService';
import { ActasHabilitacionPage } from './pages/ActasHabilitacionPage';
import { DirectorioEntregasPage } from './pages/DirectorioEntregasPage';
import { FichaTecnicaPage } from './pages/FichaTecnicaPage';
import { FormularioEntregaPage } from './pages/FormularioEntregaPage';
import { InventarioPerifericosPage } from './pages/InventarioPerifericosPage';
import { LoginPage } from './pages/LoginPage';
import { PrestamosPage } from './pages/PrestamosPage';
import { UsuariosPage } from './pages/UsuariosPage';

function AplicacionAutenticada() {
  const permisos = usePermisos();
  const [activeScreen, setActiveScreen] = useState<ScreenId>(
    'relacion-de-entregas'
  );
  const [entregas, setEntregas] = useState<EntregaEquipo[]>([]);
  const [productosStock, setProductosStock] = useState<ProductoStock[]>([]);
  const [advertenciaEntregas, setAdvertenciaEntregas] = useState<
    string | null
  >(null);
  const [advertenciaStock, setAdvertenciaStock] = useState<string | null>(null);
  const [errorConectorInicial, setErrorConectorInicial] =
    useState<DetalleErrorConector | null>(null);
  const [editingEntrega, setEditingEntrega] = useState<EntregaEquipo | null>(
    null
  );
  const [pendientesStock, setPendientesStock] = useState<PendienteOperacion[]>([]);
  const [avisosStock, setAvisosStock] = useState<AvisoStock[]>([]);
  const [reintentandoId, setReintentandoId] = useState<string | null>(null);
  const [entregaAEliminar, setEntregaAEliminar] = useState<EntregaEquipo | null>(null);
  const [entregaActa, setEntregaActa] = useState<EntregaEquipo | null>(null);
  const [pestanaActaInicial, setPestanaActaInicial] = useState<
    'generar' | 'firmada'
  >('generar');
  const [eliminando, setEliminando] = useState(false);
  const avisoContadorRef = useRef(0);
  const [globalSearch, setGlobalSearch] = useState('');
  const [fichaTecnicaTarget, setFichaTecnicaTarget] = useState<{
    key: number;
    target: FichaTecnicaTarget;
  } | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const triggerToast = useCallback(
    (
      title: string,
      description: string,
      icon = 'check_circle',
      action?: { label: string; onAction: () => void }
    ) => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      setToast({
        id: Date.now(),
        title,
        description,
        icon,
        actionLabel: action?.label,
        onAction: action?.onAction,
      });
      const duracionMs = action ? 9500 : 4200;
      toastTimerRef.current = window.setTimeout(
        () => setToast(null),
        duracionMs
      );
    },
    []
  );

  const refreshData = useCallback(async () => {
    const [deliveryRes, stockRes] = await Promise.all([
      getAllDeliveriesPaginado(),
      listarProductosStockPaginado(),
    ]);
    setEntregas(deliveryRes.items);
    setProductosStock(stockRes.items);
    setAdvertenciaEntregas(deliveryRes.advertencia ?? null);
    setAdvertenciaStock(stockRes.advertencia ?? null);
    setErrorConectorInicial(null);
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([getAllDeliveriesPaginado(), listarProductosStockPaginado()])
      .then(([deliveryRes, stockRes]) => {
        if (!active) return;
        setEntregas(deliveryRes.items);
        setProductosStock(stockRes.items);
        setAdvertenciaEntregas(deliveryRes.advertencia ?? null);
        setAdvertenciaStock(stockRes.advertencia ?? null);
        setErrorConectorInicial(null);
      })
      .catch((error: unknown) => {
        if (!active) return;
        const detalle = extraerDetalleErrorConector(
          error,
          'No fue posible cargar las listas desde SharePoint.'
        );
        setErrorConectorInicial(detalle);
        triggerToast(
          'No se pudieron cargar los datos',
          detalle.mensajeUsuario,
          'error'
        );
      });
    return () => {
      active = false;
    };
  }, [triggerToast]);

  const denegarAccion = useCallback(
    (error: unknown) => {
      triggerToast(
        'Acción no permitida',
        error instanceof Error
          ? error.message
          : 'No tiene permiso para realizar esta acción.',
        'lock'
      );
    },
    [triggerToast]
  );

  const handleNavigate = (screen: ScreenId) => {
    if (
      (screen === 'nueva-entrega' && !permisos.crearEntrega) ||
      (screen === 'usuarios' && !permisos.gestionarUsuarios)
    ) {
      denegarAccion(new PermisoDenegadoError());
      return;
    }
    if (screen === 'nueva-entrega') setEditingEntrega(null);
    setActiveScreen(screen);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAbrirFichaTecnica = useCallback((target: FichaTecnicaTarget) => {
    setFichaTecnicaTarget({ key: Date.now(), target });
    setActiveScreen('ficha-tecnica');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleEditEntrega = (delivery: EntregaEquipo) => {
    if (!permisos.editarEntrega) {
      denegarAccion(new PermisoDenegadoError());
      return;
    }
    if (datosEntregaBloqueados(delivery)) {
      triggerToast(
        'Acta bloqueada',
        'Los datos de esta entrega y su acta firmada están bloqueados. Puedes registrar su devolución desde el directorio o el detalle.',
        'lock'
      );
      return;
    }
    setEditingEntrega(delivery);
    setActiveScreen('nueva-entrega');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const registrarResultadoStock = (
    pendientesNuevos: PendienteOperacion[],
    avisos: string[]
  ) => {
    if (pendientesNuevos.length > 0) {
      setPendientesStock((prev) => [...prev, ...pendientesNuevos]);
    }
    if (avisos.length > 0) {
      setAvisosStock((prev) => [
        ...prev,
        ...avisos.map((mensaje) => {
          avisoContadorRef.current += 1;
          return { id: `aviso-${avisoContadorRef.current}`, mensaje };
        }),
      ]);
    }
  };

  const handleReintentarOperacion = async (operacionId: string) => {
    const pendiente = pendientesStock.find((p) => p.operacion.id === operacionId);
    if (!pendiente || reintentandoId) return;
    setReintentandoId(operacionId);
    try {
      // Solo se repite esta operación; las que ya se hicieron no se vuelven a ejecutar.
      const resultado = await ejecutarOperaciones([pendiente.operacion]);
      setPendientesStock((prev) => [
        ...prev.filter((p) => p.operacion.id !== operacionId),
        ...resultado.pendientes,
      ]);
      registrarResultadoStock([], resultado.avisos);
      if (resultado.pendientes.length === 0 && resultado.avisos.length === 0) {
        triggerToast(
          'Operación completada',
          `${describirOperacion(pendiente.operacion)} se realizó correctamente.`,
          'check_circle'
        );
      }
      await refreshData();
    } catch (error) {
      denegarAccion(error);
    } finally {
      setReintentandoId(null);
    }
  };

  const handleSaveEntrega = async (
    delivery: EntregaEquipo,
    asignaciones: AsignacionesEntrega,
    combo?: AsignacionCombo | null
  ): Promise<ResultadoGuardado> => {
    const esEdicion = Boolean(delivery.id);
    const permiso = esEdicion ? 'editarEntrega' : 'crearEntrega';
    exigirPermiso(permiso);

    let comboFinal = combo ?? null;
    if (!comboFinal && delivery.comboEntregado && delivery.comboEntregado.trim()) {
      const prodCombo = buscarProductoComboPorNombre(
        productosStock,
        delivery.comboEntregado
      );
      comboFinal = {
        productoId: prodCombo?.id ?? '',
        nombre: delivery.comboEntregado.trim(),
        serieCaja: delivery.serieCaja ?? '',
        serieTeclado: delivery.serieTeclado ?? '',
        serieMouse: delivery.serieMouse ?? '',
      };
    }

    const erroresSeries = validarAsignaciones(asignaciones, comboFinal);
    if (erroresSeries.length > 0) throw new Error(erroresSeries.join(' '));

    // Lo anterior = lo que el formulario mostró al abrir la edición.
    const previa =
      esEdicion && editingEntrega?.id === delivery.id ? editingEntrega : undefined;

    // La serie no puede estar entregada a otra persona (consulta con filtro combinado en SharePoint).
    await verificarSeriesDisponibles(asignaciones, previa, comboFinal);

    // Determinar artículos de ItemsInventario que deben validarse y descontarse (PASO 4)
    const itemsActuales = delivery.itemsInventario ?? [];
    const itemsPrevios = previa?.itemsInventario ?? [];
    const itemsADescontar: ItemInventarioEntrega[] = [];

    for (const item of itemsActuales) {
      if (item.devuelto) continue;
      const previo = itemsPrevios.find(
        (p) => p.idInventario === item.idInventario
      );
      if (!previo) {
        itemsADescontar.push(item);
      } else if (!item.controlPorSerial && item.cantidad > previo.cantidad) {
        itemsADescontar.push({
          ...item,
          cantidad: item.cantidad - previo.cantidad,
        });
      }
    }

    // PASO 4a: Antes de guardar, releer cada artículo de Inventario_Stock y validar disponibilidad
    if (itemsADescontar.length > 0) {
      const validacionInv = await validarDisponibilidad(itemsADescontar);
      if (!validacionInv.disponible) {
        throw new Error(validacionInv.mensajeError);
      }
    }

    const deliveryPayload = construirPayloadEntrega(
      delivery,
      asignaciones,
      comboFinal
    );

    // PASO 4b: Crear/actualizar el registro en RelacionEntregas.
    const saved = esEdicion
      ? await actualizarEntregaSharePoint(delivery.id, deliveryPayload, previa)
      : await crearEntregaSharePoint(deliveryPayload);

    // Mapeamos los datos tal como quedaron en SharePoint (sin usar el estado del formulario).
    let entregaDesdeSharePoint = mapDelivery(saved);

    // PASO 4c y 4d: Actualizar el inventario de los artículos seleccionados en ItemsInventario.
    let avisosItemsInventario = 0;
    if (itemsADescontar.length > 0) {
      const idGuardado = entregaDesdeSharePoint.id || delivery.id;
      const resDescuento = await descontar(itemsADescontar, idGuardado);
      if (resDescuento.fallidos.length > 0) {
        avisosItemsInventario = resDescuento.fallidos.length;
        const notaFallo = `La entrega se guardó pero no se pudo actualizar el inventario de: ${resDescuento.fallidos.join(', ')}`;
        const obsActualizada = [
          (
            entregaDesdeSharePoint.observaciones ||
            delivery.observaciones ||
            ''
          ).trim(),
          notaFallo,
        ]
          .filter(Boolean)
          .join('\n');
        try {
          const savedObs = await actualizarEntregaSharePoint(idGuardado, {
            OBSERVACIONES: obsActualizada,
          });
          entregaDesdeSharePoint = mapDelivery(savedObs);
        } catch {
          entregaDesdeSharePoint = {
            ...entregaDesdeSharePoint,
            observaciones: obsActualizada,
          };
        }
        registrarResultadoStock([], [notaFallo]);
        triggerToast('Aviso de inventario', notaFallo, 'warning');
      }
    }

    // Excluir del descuento de periféricos tradicional (Sección 3) los productos ya descontados por ItemsInventario
    const idsYaDescontados = new Set(
      itemsADescontar.map((it) => it.idInventario)
    );
    const asignacionesRestantes: AsignacionesEntrega = {};
    for (const [cat, asig] of Object.entries(asignaciones)) {
      if (asig && !idsYaDescontados.has(asig.productoId)) {
        asignacionesRestantes[cat as keyof AsignacionesEntrega] = asig;
      }
    }
    const comboRestante =
      comboFinal && !idsYaDescontados.has(comboFinal.productoId)
        ? comboFinal
        : null;

    // 2) Mover stock de periféricos individuales/combo no incluidos en ItemsInventario.
    const plan = planificarCambiosEdicion(
      previa,
      asignacionesRestantes,
      productosStock,
      {
        responsable: delivery.responsable,
        placa: delivery.placaActivo,
        permiso,
      },
      comboRestante
    );
    const ejecucion = await ejecutarOperaciones(plan.operaciones);
    registrarResultadoStock(ejecucion.pendientes, [
      ...plan.avisos,
      ...ejecucion.avisos,
    ]);

    try {
      await refreshData();
    } catch (error) {
      triggerToast(
        'Entrega guardada; no se actualizó la vista',
        error instanceof Error
          ? error.message
          : 'Actualice los datos para ver los cambios.',
        'warning'
      );
    }
    return {
      entrega: entregaDesdeSharePoint,
      pendientes: ejecucion.pendientes.length,
      avisos:
        plan.avisos.length + ejecucion.avisos.length + avisosItemsInventario,
    };
  };

  const handleAbrirActa = (
    delivery: EntregaEquipo,
    pestana: 'generar' | 'firmada' = 'generar'
  ) => {
    if (!permisos.generarActa) {
      denegarAccion(new PermisoDenegadoError());
      return;
    }
    setPestanaActaInicial(pestana);
    setEntregaActa(delivery);
  };

  const handleSincronizarEntrega = useCallback((actualizada: EntregaEquipo) => {
    setEntregas((prev) =>
      prev.map((entrega) =>
        entrega.id === actualizada.id
          ? { ...entrega, ...actualizada }
          : entrega
      )
    );
    setEntregaActa((actual) =>
      actual && actual.id === actualizada.id
        ? { ...actual, ...actualizada }
        : actual
    );
  }, []);

  const handleActaEnviada = (actualizada: EntregaEquipo) => {
    handleSincronizarEntrega(actualizada);
    triggerToast(
      'Acta enviada para firma',
      `El acta de ${actualizada.responsable} quedó pendiente de firma.`,
      'send'
    );
  };

  const handleDeleteEntrega = async (
    delivery: EntregaEquipo,
    devolverAlStock: boolean
  ) => {
    exigirPermiso('eliminarEntrega');
    await eliminarEntregaSharePoint(delivery.id);
    if (devolverAlStock) {
      const plan = planificarDevolucionesEliminacion(
        delivery,
        productosStock,
        'eliminarEntrega'
      );
      const ejecucion = await ejecutarOperaciones(plan.operaciones);
      registrarResultadoStock(ejecucion.pendientes, [
        ...plan.avisos,
        ...ejecucion.avisos,
      ]);
    }
    await refreshData();
  };

  const confirmarEliminacion = async (devolverAlStock: boolean) => {
    if (!entregaAEliminar) return;
    setEliminando(true);
    try {
      await handleDeleteEntrega(entregaAEliminar, devolverAlStock);
      triggerToast(
        'Entrega eliminada',
        `Se eliminó la entrega de ${entregaAEliminar.responsable}.`,
        'delete'
      );
    } catch (error) {
      triggerToast(
        'No se pudo eliminar la entrega',
        error instanceof Error ? error.message : 'Error al eliminar la entrega.',
        'error'
      );
    } finally {
      setEliminando(false);
      setEntregaAEliminar(null);
    }
  };

  const ubicacionesSugeridas = useMemo(
    () =>
      Array.from(
        new Set(entregas.map((e) => e.ubicacion.trim()).filter(Boolean))
      ),
    [entregas]
  );

  const perifericosDisponiblesCount = productosStock
    .filter((p) => p.activo)
    .reduce((sum, p) => sum + p.stock, 0);

  return (
    <div className="ui-shell">
      <Header
        activeScreen={activeScreen}
        onNavigate={handleNavigate}
        globalSearch={globalSearch}
        onGlobalSearchChange={setGlobalSearch}
        onOpenMobileMenu={() => setMobileMenuOpen(true)}
      />

      <Sidebar
        activeScreen={activeScreen}
        onNavigate={handleNavigate}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <main className="ui-shell__main">
        {errorConectorInicial && (
          <div
            role="alert"
            className="mb-space-md flex items-start justify-between gap-3 rounded-xl border border-error/30 bg-error-container/70 p-4 text-on-error-container"
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <span className="material-symbols-outlined text-error text-[20px] shrink-0 mt-0.5">
                error
              </span>
              <div className="min-w-0">
                <p className="font-title-sm text-title-sm font-bold">
                  No pudimos completar la acción
                </p>
                <p className="font-body-sm text-body-sm mt-0.5">
                  {errorConectorInicial.mensajeUsuario}
                </p>
                <div className="mt-1.5">
                  <VerDetallesError detalle={errorConectorInicial} />
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void refreshData()}
              className="px-3 py-1.5 rounded-lg bg-surface-container-lowest text-on-surface border border-error/40 hover:bg-surface-container text-body-sm font-semibold shrink-0 cursor-pointer"
            >
              Reintentar
            </button>
          </div>
        )}

        <AvisosStock
          pendientes={pendientesStock}
          avisos={avisosStock}
          reintentandoId={reintentandoId}
          onReintentar={(id) => void handleReintentarOperacion(id)}
          onDescartarAviso={(id) =>
            setAvisosStock((prev) => prev.filter((a) => a.id !== id))
          }
        />

        <div key={activeScreen} className="ui-shell__page-transition">
          {activeScreen === 'relacion-de-entregas' && (
            <DirectorioEntregasPage
              entregas={entregas}
              productos={productosStock}
              globalSearch={globalSearch}
              perifericosDisponiblesCount={perifericosDisponiblesCount}
              advertenciaParcial={advertenciaEntregas}
              onNavigate={handleNavigate}
              onEditEntrega={handleEditEntrega}
              onDeleteEntrega={(delivery) => {
                if (!permisos.eliminarEntrega) {
                  denegarAccion(new PermisoDenegadoError());
                  return;
                }
                setEntregaAEliminar(delivery);
              }}
              onDescargarActa={handleAbrirActa}
              onAbrirFichaTecnica={handleAbrirFichaTecnica}
              onRefresh={refreshData}
              onTriggerToast={triggerToast}
            />
          )}

          {activeScreen === 'nueva-entrega' &&
            (editingEntrega ? permisos.editarEntrega : permisos.crearEntrega) && (
              <FormularioEntregaPage
                productos={productosStock}
                entregas={entregas}
                ubicacionesSugeridas={ubicacionesSugeridas}
                initialEntrega={editingEntrega || undefined}
                onSaveEntrega={handleSaveEntrega}
                onNavigate={handleNavigate}
                onAbrirFichaTecnica={handleAbrirFichaTecnica}
                onTriggerToast={triggerToast}
                onGenerarActa={handleAbrirActa}
              />
            )}

          {activeScreen === 'ficha-tecnica' && (
            <ErrorBoundary modulo="Ficha técnica">
              <FichaTecnicaPage
                key={fichaTecnicaTarget?.key ?? 'ficha-default'}
                productos={productosStock}
                entregas={entregas}
                globalSearch={globalSearch}
                targetInicial={fichaTecnicaTarget?.target ?? null}
                onNavigate={handleNavigate}
                onAbrirActaEntrega={handleAbrirActa}
                onTriggerToast={triggerToast}
              />
            </ErrorBoundary>
          )}

          {activeScreen === 'usuarios' && permisos.gestionarUsuarios && (
            <UsuariosPage
              globalSearch={globalSearch}
              onTriggerToast={triggerToast}
            />
          )}

          {((activeScreen === 'nueva-entrega' &&
            !(editingEntrega ? permisos.editarEntrega : permisos.crearEntrega)) ||
            (activeScreen === 'usuarios' && !permisos.gestionarUsuarios)) && (
            <ErrorState
              title="Acceso restringido"
              description="No tiene permisos para realizar esta acción."
              retryLabel="Volver a Relación de Entregas"
              onRetry={() => handleNavigate('relacion-de-entregas')}
            />
          )}

          {activeScreen === 'inventario-de-perifericos' && (
            <InventarioPerifericosPage
              productos={productosStock}
              entregas={entregas}
              globalSearch={globalSearch}
              advertenciaParcial={advertenciaStock}
              onNavigate={handleNavigate}
              onAbrirFichaTecnica={handleAbrirFichaTecnica}
              onRefresh={refreshData}
              onTriggerToast={triggerToast}
            />
          )}

          {activeScreen === 'prestamos' && (
            <PrestamosPage
              productos={productosStock}
              globalSearch={globalSearch}
              onNavigate={handleNavigate}
              onRefreshStock={refreshData}
              onTriggerToast={triggerToast}
            />
          )}

          {activeScreen === 'actas-habilitacion' && (
            <ErrorBoundary modulo="Actas de habilitación">
              <ActasHabilitacionPage
                globalSearch={globalSearch}
                onTriggerToast={triggerToast}
              />
            </ErrorBoundary>
          )}

          {activeScreen === 'instaladores-tic' && (
            <ErrorBoundary modulo="Instaladores TIC">
              <InstaladoresTIC
                globalSearch={globalSearch}
                onNavigate={handleNavigate}
                onTriggerToast={triggerToast}
              />
            </ErrorBoundary>
          )}

          {activeScreen === 'manuales-tic' && (
            <ManualesTIC
              globalSearch={globalSearch}
              onNavigate={handleNavigate}
              onTriggerToast={triggerToast}
            />
          )}
        </div>
      </main>

      {entregaAEliminar && (
        <EliminarEntregaModal
          key={entregaAEliminar.id}
          entrega={entregaAEliminar}
          procesando={eliminando}
          onCancelar={() => setEntregaAEliminar(null)}
          onConfirmar={(devolver) => void confirmarEliminacion(devolver)}
        />
      )}

      {entregaActa && (
        <ActaDialog
          key={`${entregaActa.id}-${pestanaActaInicial}`}
          entrega={entregaActa}
          pestanaInicial={pestanaActaInicial}
          onClose={() => setEntregaActa(null)}
          onSuccess={(nombreArchivo, codigoActa) =>
            triggerToast(
              'Acta descargada',
              `Se descargó "${nombreArchivo}" (${codigoActa}).`,
              'picture_as_pdf'
            )
          }
          onNotificar={(titulo, desc, icono) =>
            triggerToast(titulo, desc, icono)
          }
          onActaEnviada={handleActaEnviada}
          onSincronizarEntrega={handleSincronizarEntrega}
        />
      )}

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}

const DevUiKitDemo = import.meta.env.DEV
  ? lazy(() => import('./pages/UiKitDemoPage'))
  : null;

/** Muestra una pantalla de validación mientras AuthProvider comprueba la sesión de Entra; luego LoginPage o la app. */
export function App() {
  const { sesion, cargandoInicial } = useAuth();
  const [devUiKitActive, setDevUiKitActive] = useState<boolean>(() => {
    if (!import.meta.env.DEV || typeof window === 'undefined') return false;
    return (
      window.location.pathname.endsWith('/ui-kit') ||
      window.location.hash === '#ui-kit' ||
      new URLSearchParams(window.location.search).get('ui-kit') === '1'
    );
  });

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const syncRoute = () => {
      const match =
        window.location.pathname.endsWith('/ui-kit') ||
        window.location.hash === '#ui-kit' ||
        new URLSearchParams(window.location.search).get('ui-kit') === '1';
      setDevUiKitActive(match);
    };
    window.addEventListener('hashchange', syncRoute);
    window.addEventListener('popstate', syncRoute);
    return () => {
      window.removeEventListener('hashchange', syncRoute);
      window.removeEventListener('popstate', syncRoute);
    };
  }, []);

  if (import.meta.env.DEV && devUiKitActive && DevUiKitDemo) {
    return (
      <Suspense fallback={null}>
        <DevUiKitDemo
          onExitDemo={() => {
            if (window.location.hash === '#ui-kit') window.location.hash = '';
            if (window.location.pathname.endsWith('/ui-kit')) {
              window.history.replaceState({}, '', '/');
            }
            setDevUiKitActive(false);
          }}
        />
      </Suspense>
    );
  }

  if (cargandoInicial) {
    return (
      <main className="ui-auth-screen">
        <div
          className="ui-auth-card"
          style={{ alignItems: 'center', textAlign: 'center', padding: 'var(--space-8)' }}
        >
          <div className="ui-auth-card__logo-box">
            <img
              src={logoContoso}
              alt="Contoso TIC"
              className="ui-auth-card__logo-img"
            />
          </div>
          <Spinner size="lg" label="Verificando identidad de Microsoft 365…" />
          <p
            style={{
              margin: 0,
              fontFamily: 'var(--font-display)',
              fontSize: 'var(--text-body-size)',
              fontWeight: 600,
              color: 'var(--text-primary)',
            }}
          >
            Verificando identidad de Microsoft 365…
          </p>
        </div>
      </main>
    );
  }

  if (!sesion) {
    return (
      <ErrorBoundary modulo="Inicio de sesión">
        <LoginPage />
      </ErrorBoundary>
    );
  }
  return (
    <ErrorBoundary modulo="Gestión de Entregas">
      <AplicacionAutenticada key={sesion.usuario} />
    </ErrorBoundary>
  );
}

export default App;
