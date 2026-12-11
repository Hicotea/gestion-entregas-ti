import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { leerSesion } from '../auth/sesion';
import { usePermisos } from '../auth/usePermisos';
import {
  CASILLAS_VERIFICACION_TECNICA,
  MOTIVOS_DEVOLUCION,
  normalizarFechaTextoAYmd,
  obtenerFechaHoyColombiaYmd,
  resolverMotivoDevolucion,
  serializarObservacionesConMetadatosDevolucion,
  validarFechaDevolucion,
} from '../data/actaDevolucionPdf';
import { datosEntregaBloqueados } from '../data/firma';
import {
  diagnosticarPermisoFaltanteDevolucion,
  mapDelivery,
  registrarDevolucionSharePoint,
  valorChoiceSharePoint,
} from '../data/sharepoint';
import { formatearFechaMovimiento, type ProductoStock } from '../data/stock';
import type {
  CondicionDevolucion,
  EntregaEquipo,
  EstadoEntrega,
  ItemInventarioEntrega,
} from '../data/types';
import { calcularSiguienteNumeroDevolucion } from '../services/actaDevolucionService';
import {
  extraerDetalleErrorConector,
  type DetalleErrorConector,
} from '../services/errorConector';
import {
  reintegrar,
  type SolicitudReintegroItem,
} from '../services/inventarioService';
import { ErrorBoundary, VerDetallesError } from './ErrorBoundary';
import { PanelActaDevolucion } from './PanelActaDevolucion';

interface ModalDevolucionProps {
  open: boolean;
  modo: 'devolucion' | 'anulacion';
  entrega: EntregaEquipo | null;
  productos: ProductoStock[];
  onClose: () => void;
  onSuccess: (
    entregaActualizada: EntregaEquipo,
    mensajeResumen: string,
    huboFallos: boolean
  ) => Promise<void>;
}

const CONDICIONES_DEVOLUCION: CondicionDevolucion[] = [
  'Buen estado',
  'En reparación',
  'Dañado / Baja',
];

interface SeleccionItemState {
  marcado: boolean;
  cantidadADevolver: number;
  condicion: CondicionDevolucion;
}

interface DevolucionCompletadaState {
  entregaActualizada: EntregaEquipo;
  consecutivoDevolucion: number;
  mensajeResumen: string;
  huboFallos: boolean;
  condicionLegacy: CondicionDevolucion;
}

function ModalDevolucionInterno({
  open,
  modo,
  entrega,
  productos,
  onClose,
  onSuccess,
}: ModalDevolucionProps) {
  const permisos = usePermisos();
  const [selecciones, setSelecciones] = useState<
    Record<number, SeleccionItemState>
  >({});
  const [observaciones, setObservaciones] = useState('');
  const [motivoDevolucion, setMotivoDevolucion] = useState('');
  const [motivoOtroDetalle, setMotivoOtroDetalle] = useState('');
  const [fechaDevolucionYmd, setFechaDevolucionYmd] = useState(() =>
    obtenerFechaHoyColombiaYmd()
  );
  const [verificacionTecnica, setVerificacionTecnica] = useState<
    Record<string, boolean>
  >({});
  const [condicionLegacy, setCondicionLegacy] =
    useState<CondicionDevolucion>('Buen estado');
  const [procesando, setProcesando] = useState(false);
  const [error, setError] = useState<{
    mensaje: string;
    permisoFaltante?: string;
    detalle?: DetalleErrorConector;
  } | null>(null);
  const [devolucionCompletada, setDevolucionCompletada] =
    useState<DevolucionCompletadaState | null>(null);

  // Para entregas antiguas sin ItemsInventario (PASO 5.7)
  const [busquedaManual, setBusquedaManual] = useState('');
  const [itemsManuales, setItemsManuales] = useState<ItemInventarioEntrega[]>(
    []
  );

  const tieneTrazabilidad = Boolean(
    entrega?.itemsInventario && entrega.itemsInventario.length > 0
  );

  const listaItemsBase = useMemo(() => {
    if (!entrega) return [];
    if (tieneTrazabilidad) {
      return entrega.itemsInventario ?? [];
    }
    return itemsManuales;
  }, [entrega, tieneTrazabilidad, itemsManuales]);

  const tieneEquipoComputo = useMemo(() => {
    if (!entrega) return false;
    if (
      listaItemsBase.some(
        (it) =>
          it.categoria === 'Equipo de Cómputo' ||
          it.categoria === 'Equipo de cómputo'
      )
    ) {
      return true;
    }
    if (!tieneTrazabilidad) {
      return Boolean(
        (entrega.placaActivo && entrega.placaActivo !== '—') ||
          (entrega.serialEquipo && entrega.serialEquipo !== '—') ||
          (entrega.marca && entrega.marca !== '—')
      );
    }
    return false;
  }, [entrega, listaItemsBase, tieneTrazabilidad]);

  useEffect(() => {
    if (!open || !entrega) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setError(null);
    setObservaciones('');
    setMotivoDevolucion('');
    setMotivoOtroDetalle('');
    setFechaDevolucionYmd(obtenerFechaHoyColombiaYmd());
    setVerificacionTecnica({});
    setCondicionLegacy('Buen estado');
    setDevolucionCompletada(null);
    setBusquedaManual(entrega.serialEquipo || entrega.placaActivo || '');
    setItemsManuales([]);

    const inicial: Record<number, SeleccionItemState> = {};
    const items = entrega.itemsInventario ?? [];
    items.forEach((it, idx) => {
      const yaDevuelto = it.cantidadDevuelta ?? (it.devuelto ? it.cantidad : 0);
      const pendiente = Math.max(0, it.cantidad - yaDevuelto);
      inicial[idx] = {
        marcado: modo === 'anulacion' ? pendiente > 0 && !it.devuelto : false,
        cantidadADevolver: pendiente > 0 ? pendiente : 1,
        condicion: 'Buen estado',
      };
    });
    setSelecciones(inicial);
  }, [open, entrega, modo]);

  const resultadosBusquedaManual = useMemo(() => {
    if (tieneTrazabilidad) return [];
    const q = busquedaManual.trim().toLowerCase();
    if (!q) return [];
    return productos
      .filter((p) => {
        if (!p.activo) return false;
        const haystack = [
          p.serial,
          p.placa,
          p.nombreProducto,
          p.marca,
          p.modelo,
        ]
          .join(' ')
          .toLowerCase();
        return haystack.includes(q);
      })
      .slice(0, 8);
  }, [tieneTrazabilidad, busquedaManual, productos]);

  if (!open || !entrega || typeof document === 'undefined') return null;

  const agregarItemManual = (prod: ProductoStock) => {
    if (itemsManuales.some((m) => m.idInventario === prod.id)) return;
    const nuevoIdx = itemsManuales.length;
    const nuevoItem: ItemInventarioEntrega = {
      idInventario: prod.id,
      nombre: prod.nombreProducto,
      categoria: prod.categoria,
      tipoProducto: prod.tipoProductoTexto || prod.tipoProducto,
      serial: prod.serial || '',
      placa: prod.placa || '',
      cantidad: 1,
      controlPorSerial: prod.controlPorSerial,
    };
    setItemsManuales((prev) => [...prev, nuevoItem]);
    setSelecciones((prev) => ({
      ...prev,
      [nuevoIdx]: {
        marcado: true,
        cantidadADevolver: 1,
        condicion: 'Buen estado',
      },
    }));
  };

  const handleConfirmar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (procesando) return;
    setError(null);

    const solicitudes: {
      index: number;
      solicitud: SolicitudReintegroItem;
    }[] = [];

    listaItemsBase.forEach((item, idx) => {
      const yaDev = item.cantidadDevuelta ?? (item.devuelto ? item.cantidad : 0);
      const maxPendiente = Math.max(0, item.cantidad - yaDev);
      if (item.devuelto || maxPendiente <= 0) return;

      const sel = selecciones[idx];
      const debeIncluir = modo === 'anulacion' ? true : Boolean(sel?.marcado);
      if (!debeIncluir) return;

      const cant =
        modo === 'anulacion' || item.controlPorSerial
          ? maxPendiente
          : Math.max(
              1,
              Math.min(maxPendiente, Math.trunc(sel?.cantidadADevolver || 1))
            );

      solicitudes.push({
        index: idx,
        solicitud: {
          item,
          cantidadADevolver: cant,
          condicion: sel?.condicion || 'Buen estado',
        },
      });
    });

    if (
      modo === 'devolucion' &&
      listaItemsBase.length > 0 &&
      solicitudes.length === 0
    ) {
      setError({
        mensaje: 'Seleccione al menos un artículo para registrar la devolución.',
      });
      return;
    }

    const validacionFecha = validarFechaDevolucion(
      fechaDevolucionYmd,
      entrega.fechaEntrega
    );
    if (modo === 'devolucion' && !validacionFecha.valida) {
      setError({
        mensaje:
          validacionFecha.mensajeError ||
          'La fecha de devolución no es válida.',
      });
      return;
    }

    const validacionMotivo = resolverMotivoDevolucion(
      motivoDevolucion,
      motivoOtroDetalle
    );
    if (modo === 'devolucion' && !validacionMotivo.valido) {
      setError({
        mensaje:
          validacionMotivo.mensajeError ||
          'Debe especificar el motivo de la devolución.',
      });
      return;
    }

    setProcesando(true);
    try {
      const sesion = leerSesion();
      const usuarioActual =
        sesion?.nombre || sesion?.usuario || 'Usuario TIC';
      const ahoraIso =
        modo === 'devolucion'
          ? validacionFecha.fechaIso
          : new Date().toISOString();
      const fechaLegible = formatearFechaMovimiento(ahoraIso);
      const consecutivoDevolucion =
        calcularSiguienteNumeroDevolucion(listaItemsBase);

      // 1. Reintegrar en Inventario_Stock (con validación y protección contra doble reintegro)
      const resultadoReintegro =
        solicitudes.length > 0
          ? await reintegrar(
              solicitudes.map((s) => s.solicitud),
              entrega.id
            )
          : { reintegrados: [], fallidos: [] };

      const idsReintegrados = new Set(
        resultadoReintegro.reintegrados.map((r) => r.idInventario)
      );

      // 2. Actualizar ItemsInventario sin borrar los registros originales y agregando numeroDevolucion
      const itemsActualizados: ItemInventarioEntrega[] = listaItemsBase.map(
        (item, idx) => {
          const solMatch = solicitudes.find((s) => s.index === idx);
          if (!solMatch || !idsReintegrados.has(item.idInventario)) {
            return item;
          }
          const prevDevuelta =
            item.cantidadDevuelta ?? (item.devuelto ? item.cantidad : 0);
          const nuevaCantidadDevuelta =
            prevDevuelta + solMatch.solicitud.cantidadADevolver;
          const totalmenteDevuelto = nuevaCantidadDevuelta >= item.cantidad;
          const prevDevoluciones = Array.isArray(item.devoluciones)
            ? item.devoluciones
            : [];

          return {
            ...item,
            devuelto: totalmenteDevuelto,
            cantidadDevuelta: nuevaCantidadDevuelta,
            condicion: solMatch.solicitud.condicion,
            fechaDevolucion: ahoraIso,
            numeroDevolucion: consecutivoDevolucion,
            devoluciones: [
              ...prevDevoluciones,
              {
                numeroDevolucion: consecutivoDevolucion,
                cantidad: solMatch.solicitud.cantidadADevolver,
                condicion: solMatch.solicitud.condicion,
                fechaDevolucion: ahoraIso,
              },
            ],
          };
        }
      );

      // 3. Determinar EstadoEntrega (PASO 5.4)
      let nuevoEstadoEntrega: EstadoEntrega = 'Activa';
      if (modo === 'anulacion') {
        nuevoEstadoEntrega = 'Anulada';
      } else if (itemsActualizados.length === 0) {
        // Entrega antigua sin artículos trazables en Inventario_Stock
        nuevoEstadoEntrega = 'Devuelta';
      } else {
        const todosDevueltos =
          itemsActualizados.length > 0 &&
          itemsActualizados.every(
            (it) =>
              Boolean(it.devuelto) ||
              (it.cantidadDevuelta ?? 0) >= it.cantidad
          );
        const algunoDevuelto = itemsActualizados.some(
          (it) => Boolean(it.devuelto) || (it.cantidadDevuelta ?? 0) > 0
        );
        nuevoEstadoEntrega = todosDevueltos
          ? 'Devuelta'
          : algunoDevuelto
            ? 'Devuelta parcial'
            : entrega.estadoEntrega || 'Activa';
      }

      // 4. Construir ObservacionesDevolucion acumulativas (con Motivo y Verificación TI en líneas prefijadas)
      const encabezadoAccion =
        modo === 'anulacion'
          ? `[${fechaLegible} - ANULACIÓN por ${usuarioActual}]:`
          : `[${fechaLegible} - DEVOLUCIÓN R${consecutivoDevolucion} por ${usuarioActual}]:`;

      const casillasMarcadas = CASILLAS_VERIFICACION_TECNICA.filter(
        (et) => verificacionTecnica[et]
      );

      const lineasNotas: string[] = [];
      if (observaciones.trim()) {
        lineasNotas.push(observaciones.trim());
      }

      for (const sol of solicitudes) {
        const { item, cantidadADevolver, condicion } = sol.solicitud;
        if (
          idsReintegrados.has(item.idInventario) &&
          !item.controlPorSerial &&
          condicion !== 'Buen estado'
        ) {
          lineasNotas.push(
            `Artículo por cantidad no sumado al stock (${condicion}): ${item.nombre} x${cantidadADevolver}.`
          );
        }
      }

      const nombresExitosos = resultadoReintegro.reintegrados.map((r) =>
        r.serial
          ? `${r.nombre} (${r.serial}) [${r.condicion}]`
          : `${r.nombre} x${r.cantidadDevuelta} [${r.condicion}]`
      );
      const nombresFallidos = resultadoReintegro.fallidos.map(
        (f) => `${f.nombre} (${f.razon})`
      );

      let mensajeResumen = '';
      if (nombresFallidos.length > 0) {
        mensajeResumen = `Se reintegraron: ${
          nombresExitosos.length > 0 ? nombresExitosos.join(', ') : 'ninguno'
        }. No se pudo reintegrar: ${nombresFallidos.join('; ')}`;
        lineasNotas.push(mensajeResumen);
      } else if (nombresExitosos.length > 0) {
        mensajeResumen = `Se reintegraron: ${nombresExitosos.join(', ')}.`;
      } else if (modo === 'anulacion') {
        mensajeResumen = 'Entrega marcada como Anulada.';
      } else {
        mensajeResumen = `Devolución registrada (${condicionLegacy}).`;
      }

      const cuerpoBloque =
        modo === 'devolucion'
          ? serializarObservacionesConMetadatosDevolucion({
              motivo: validacionMotivo.motivoFinal,
              verificacionTecnica:
                tieneEquipoComputo && casillasMarcadas.length > 0
                  ? [...casillasMarcadas]
                  : undefined,
              observacionesUsuario: lineasNotas.join('\n'),
            })
          : lineasNotas.join('\n');

      const bloqueNuevo = [encabezadoAccion, cuerpoBloque]
        .filter(Boolean)
        .join('\n');

      const observacionesDevolucionAcumuladas = [
        (entrega.observacionesDevolucion || '').trim(),
        bloqueNuevo,
      ]
        .filter(Boolean)
        .join('\n\n');

      // 5. Guardar EXCLUSIVAMENTE los campos de devolución en Relacion_Entregas
      // (sin tocar datos de la entrega ni el acta de entrega firmada)
      const saved = await registrarDevolucionSharePoint(
        entrega.id,
        {
          ItemsInventario: JSON.stringify(itemsActualizados),
          EstadoEntrega: valorChoiceSharePoint(nuevoEstadoEntrega),
          FechaDevolucion: ahoraIso,
          DevueltoPor: usuarioActual,
          ObservacionesDevolucion: observacionesDevolucionAcumuladas,
        },
        entrega
      );

      const entregaActualizada: EntregaEquipo = {
        ...mapDelivery(saved),
        tieneActaFirmada: entrega.tieneActaFirmada,
        actaFirmadaRuta: entrega.actaFirmadaRuta,
        estadoFirma: entrega.estadoFirma,
        adjuntos: entrega.adjuntos,
        itemsInventario: itemsActualizados,
        estadoEntrega: nuevoEstadoEntrega,
        fechaDevolucion: ahoraIso,
        devueltoPor: usuarioActual,
        observacionesDevolucion: observacionesDevolucionAcumuladas,
      };

      await onSuccess(
        entregaActualizada,
        mensajeResumen,
        nombresFallidos.length > 0
      );

      if (modo === 'devolucion') {
        // Mantener abierto el modal en vista de confirmación para descargar/subir el acta de devolución
        setDevolucionCompletada({
          entregaActualizada,
          consecutivoDevolucion,
          mensajeResumen,
          huboFallos: nombresFallidos.length > 0,
          condicionLegacy,
        });
      } else {
        onClose();
      }
    } catch (err) {
      setError({
        mensaje: 'No pudimos registrar la devolución en esta entrega',
        permisoFaltante: diagnosticarPermisoFaltanteDevolucion(err),
        detalle: extraerDetalleErrorConector(err),
      });
    } finally {
      setProcesando(false);
    }
  };

  return createPortal(
    <div
      className="ui-modal-portal"
      onMouseDown={(e) => {
        if (!procesando && e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className="ui-modal-portal__backdrop"
        onClick={() => !procesando && onClose()}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-devolucion-titulo"
        className="ui-modal-card max-w-2xl"
      >
        {/* Header */}
        <div className="px-6 py-4 bg-surface-container-low border-b border-surface-container flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div
              className={`w-9 h-9 rounded-lg flex items-center justify-center ${
                modo === 'anulacion'
                  ? 'bg-error-container text-on-error-container'
                  : 'bg-brand-green-50 text-brand-green-action border border-brand-green-dark/20'
              }`}
            >
              <span className="material-symbols-outlined text-[20px]">
                {modo === 'anulacion' ? 'cancel' : 'assignment_return'}
              </span>
            </div>
            <div>
              <h3
                id="modal-devolucion-titulo"
                className="font-headline-sm text-headline-sm text-brand-black font-bold"
              >
                {modo === 'anulacion'
                  ? 'Anular entrega'
                  : devolucionCompletada
                    ? 'Devolución registrada — Acta de devolución'
                    : 'Registrar devolución de entrega'}
              </h3>
              <p className="font-body-sm text-body-sm text-on-surface-variant">
                Entrega #{entrega.id} · {entrega.responsable} (
                {entrega.placaActivo || 'Sin placa'})
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={procesando}
            onClick={onClose}
            aria-label="Cerrar modal"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-outline hover:bg-surface-container"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        {devolucionCompletada ? (
          <div className="p-4 sm:p-6 flex flex-col gap-4 flex-1 overflow-y-auto min-h-0">
            <div
              className={`rounded-xl border p-4 flex items-start gap-3 ${
                devolucionCompletada.huboFallos
                  ? 'border-amber-300 bg-amber-50 text-amber-950'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-950'
              }`}
            >
              <span
                className={`material-symbols-outlined text-[24px] shrink-0 ${
                  devolucionCompletada.huboFallos
                    ? 'text-amber-700'
                    : 'text-emerald-700'
                }`}
              >
                {devolucionCompletada.huboFallos ? 'warning' : 'check_circle'}
              </span>
              <div className="flex flex-col gap-1">
                <strong className="font-title-sm text-body-base font-bold">
                  {devolucionCompletada.huboFallos
                    ? 'Devolución registrada con avisos'
                    : 'Devolución registrada correctamente'}
                </strong>
                <p className="text-xs">
                  {devolucionCompletada.mensajeResumen} Estado actual de la
                  entrega:{' '}
                  <strong>
                    {devolucionCompletada.entregaActualizada.estadoEntrega}
                  </strong>
                  .
                </p>
                <p className="text-xs text-on-surface-variant">
                  A continuación puedes descargar el acta de devolución en PDF
                  para firma o subir el acta ya firmada.
                </p>
              </div>
            </div>

            <PanelActaDevolucion
              entrega={devolucionCompletada.entregaActualizada}
              puedeSubir={permisos.editarEntrega && !permisos.soloLectura}
              numeroDevolucionInicial={
                devolucionCompletada.consecutivoDevolucion
              }
              condicionLegacyOverride={devolucionCompletada.condicionLegacy}
            />

            <div className="flex items-center justify-end pt-3 border-t border-surface-container">
              <button
                type="button"
                onClick={onClose}
                className="h-10 px-5 rounded-lg bg-brand-green text-brand-black hover:bg-brand-green-dark border border-brand-green-dark/30 font-title-sm text-title-sm font-bold shadow-sm transition-colors"
              >
                Finalizar y cerrar
              </button>
            </div>
          </div>
        ) : (
          <form
            onSubmit={handleConfirmar}
            className="p-4 sm:p-6 flex flex-col gap-4 flex-1 overflow-y-auto min-h-0"
          >
            {error && (
              <div
                role="alert"
                className="rounded-lg bg-error-container/70 text-on-error-container px-3.5 py-2.5 font-body-sm text-body-sm flex flex-col gap-1"
              >
                <div className="flex items-center gap-2 font-bold">
                  <span className="material-symbols-outlined text-[18px] text-error shrink-0">
                    error
                  </span>
                  <span>{error.mensaje}</span>
                </div>
                {error.permisoFaltante && (
                  <p className="text-xs text-on-error-container/90 pl-6">
                    {error.permisoFaltante}
                  </p>
                )}
                {error.detalle && <VerDetallesError detalle={error.detalle} />}
              </div>
            )}

            {datosEntregaBloqueados(entrega) && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3.5 py-2 text-xs text-emerald-900 flex items-center gap-2">
                <span className="material-symbols-outlined text-[17px] text-emerald-700 shrink-0">
                  verified_user
                </span>
                <span>
                  Esta entrega cuenta con acta de entrega firmada. Sus datos y
                  su acta firmada seguirán protegidos; solo se registrará la
                  devolución y su acta de devolución.
                </span>
              </div>
            )}

            {modo === 'anulacion' && (
              <div className="rounded-lg bg-amber-50 border border-amber-200 p-3.5 text-amber-950 font-body-sm text-body-sm flex items-start gap-2.5">
                <span className="material-symbols-outlined text-[20px] text-amber-700 shrink-0">
                  warning
                </span>
                <div>
                  <strong>Confirmación de anulación:</strong> Esta acción está
                  diseñada para entregas registradas por error. Se reintegrarán{' '}
                  <strong>TODOS</strong> los artículos pendientes al inventario
                  y el estado de la entrega quedará como{' '}
                  <strong>Anulada</strong> (sin borrar ni modificar actas PDF ya
                  generadas o firmadas).
                </div>
              </div>
            )}

            {/* PASO 5.7: Entregas antiguas sin ItemsInventario */}
            {!tieneTrazabilidad && (
              <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-4 flex flex-col gap-3">
                <div className="flex items-center gap-2 text-amber-900 font-title-sm text-body-sm font-bold">
                  <span className="material-symbols-outlined text-[18px] text-amber-700">
                    info
                  </span>
                  <span>Esta entrega no tiene trazabilidad de inventario</span>
                </div>
                <p className="font-body-sm text-xs text-amber-900">
                  Puedes buscar el equipo o artículo por serial o placa en{' '}
                  <code>Inventario_Stock</code> para reintegrarlo, o confirmar
                  la devolución directa con los datos de la entrega para generar
                  el acta:
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="relative">
                    <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-outline text-[18px]">
                      search
                    </span>
                    <input
                      type="text"
                      value={busquedaManual}
                      onChange={(e) => setBusquedaManual(e.target.value)}
                      placeholder="Buscar en Inventario_Stock por serial o placa..."
                      className="w-full h-9 pl-9 pr-3 rounded-lg border border-surface-container-highest bg-surface-container-lowest text-sm text-on-surface"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <label
                      htmlFor="select-condicion-legacy"
                      className="text-xs font-semibold text-amber-950 shrink-0"
                    >
                      Condición general:
                    </label>
                    <select
                      id="select-condicion-legacy"
                      value={condicionLegacy}
                      onChange={(e) =>
                        setCondicionLegacy(
                          e.target.value as CondicionDevolucion
                        )
                      }
                      className="h-9 flex-1 px-2.5 rounded-lg border border-surface-container-highest bg-surface-container-lowest text-xs text-on-surface"
                    >
                      {CONDICIONES_DEVOLUCION.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {resultadosBusquedaManual.length > 0 && (
                  <div className="flex flex-col gap-1.5 max-h-40 overflow-y-auto">
                    {resultadosBusquedaManual.map((prod) => (
                      <div
                        key={prod.id}
                        className="flex items-center justify-between gap-2 px-3 py-1.5 rounded bg-surface-container-lowest border border-surface-container text-xs"
                      >
                        <div>
                          <strong>{prod.nombreProducto}</strong> ·{' '}
                          {prod.categoria}
                          {prod.serial ? ` · S/N: ${prod.serial}` : ''}
                          {prod.placa ? ` · Placa: ${prod.placa}` : ''} (Estado:{' '}
                          {prod.controlPorSerial
                            ? prod.estado
                            : `Stock ${prod.stock}`}
                          )
                        </div>
                        <button
                          type="button"
                          onClick={() => agregarItemManual(prod)}
                          className="px-2.5 py-1 rounded bg-brand-green text-brand-black font-bold hover:bg-brand-green-dark"
                        >
                          Seleccionar
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Lista de artículos para devolver */}
            <div className="flex flex-col gap-2.5">
              <span className="font-label-caps text-label-caps uppercase text-on-surface-variant font-semibold">
                Artículos de la entrega
              </span>

              {listaItemsBase.length === 0 ? (
                <div className="rounded-lg border border-surface-container bg-surface-container-low p-3.5 text-xs text-on-surface-variant">
                  Se registrará la devolución con los datos de equipo y
                  periféricos de la entrega ({entrega.equipoNombre} ·{' '}
                  {entrega.placaActivo || entrega.serialEquipo || 'Sin serie'})
                  en condición <strong>{condicionLegacy}</strong>.
                </div>
              ) : (
                listaItemsBase.map((item, idx) => {
                  const yaDev =
                    item.cantidadDevuelta ?? (item.devuelto ? item.cantidad : 0);
                  const pendiente = Math.max(0, item.cantidad - yaDev);
                  const completado = Boolean(item.devuelto) || pendiente <= 0;
                  const sel = selecciones[idx] ?? {
                    marcado: modo === 'anulacion' && !completado,
                    cantidadADevolver: pendiente || 1,
                    condicion: 'Buen estado' as CondicionDevolucion,
                  };

                  return (
                    <div
                      key={`${item.idInventario}-${idx}`}
                      className={`rounded-lg border p-3.5 flex flex-col gap-2.5 ${
                        completado
                          ? 'border-surface-container bg-surface-container-low/60 opacity-65'
                          : sel.marcado || modo === 'anulacion'
                            ? 'border-brand-green-dark/40 bg-brand-green-50/20'
                            : 'border-surface-container bg-surface-container-lowest'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="inline-flex items-center gap-2.5 cursor-pointer">
                          <input
                            type="checkbox"
                            disabled={
                              completado || modo === 'anulacion' || procesando
                            }
                            checked={
                              completado
                                ? false
                                : modo === 'anulacion'
                                  ? true
                                  : sel.marcado
                            }
                            onChange={(e) =>
                              setSelecciones((prev) => ({
                                ...prev,
                                [idx]: {
                                  ...sel,
                                  marcado: e.target.checked,
                                },
                              }))
                            }
                            className="h-4 w-4 accent-primary"
                          />
                          <span className="font-title-sm text-body-base font-bold text-on-surface">
                            {item.nombre}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-surface-container text-on-surface-variant font-label-caps text-[11px] font-semibold">
                            {item.categoria}
                          </span>
                          {item.serial && (
                            <span className="px-2 py-0.5 rounded bg-secondary-container text-on-secondary-fixed font-code-mono text-xs font-bold">
                              S/N: {item.serial}
                            </span>
                          )}
                        </label>

                        {completado ? (
                          <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-xs font-semibold">
                            Devuelto ({item.condicion || 'Registrado'})
                          </span>
                        ) : (
                          <span className="text-xs font-code-mono text-on-surface-variant">
                            Pendiente por devolver: <strong>{pendiente}</strong>{' '}
                            de {item.cantidad}
                          </span>
                        )}
                      </div>

                      {!completado && (sel.marcado || modo === 'anulacion') && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-surface-container">
                          {!item.controlPorSerial && (
                            <div className="flex flex-col gap-1">
                              <label className="font-label-caps text-[11px] text-on-surface-variant uppercase font-semibold">
                                Cantidad devuelta (máx. {pendiente})
                              </label>
                              <input
                                type="number"
                                min={1}
                                max={pendiente}
                                disabled={modo === 'anulacion' || procesando}
                                value={
                                  modo === 'anulacion'
                                    ? pendiente
                                    : sel.cantidadADevolver
                                }
                                onChange={(e) => {
                                  const val = Math.max(
                                    1,
                                    Math.min(
                                      pendiente,
                                      Math.trunc(Number(e.target.value) || 1)
                                    )
                                  );
                                  setSelecciones((prev) => ({
                                    ...prev,
                                    [idx]: {
                                      ...sel,
                                      cantidadADevolver: val,
                                    },
                                  }));
                                }}
                                className="h-9 px-3 rounded-lg border border-surface-container-highest bg-surface-container-lowest font-code-mono text-sm text-on-surface"
                              />
                            </div>
                          )}

                          <div className="flex flex-col gap-1">
                            <label className="font-label-caps text-[11px] text-on-surface-variant uppercase font-semibold">
                              Condición del artículo
                            </label>
                            <select
                              disabled={procesando}
                              value={sel.condicion}
                              onChange={(e) =>
                                setSelecciones((prev) => ({
                                  ...prev,
                                  [idx]: {
                                    ...sel,
                                    condicion: e.target
                                      .value as CondicionDevolucion,
                                  },
                                }))
                              }
                              className="h-9 px-3 rounded-lg border border-surface-container-highest bg-surface-container-lowest text-sm text-on-surface"
                            >
                              {CONDICIONES_DEVOLUCION.map((cond) => (
                                <option key={cond} value={cond}>
                                  {cond}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* PARTE 3.7 y CAMBIOS #7: Fecha de devolución, Motivo (con Otro obligatorio) y Verificación técnica */}
            {modo === 'devolucion' && (
              <div className="rounded-xl border border-surface-container bg-surface-container-low/60 p-3.5 flex flex-col gap-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="input-fecha-devolucion"
                      className="font-label-caps text-label-caps text-on-surface-variant uppercase font-semibold"
                    >
                      Fecha de devolución
                    </label>
                    <input
                      id="input-fecha-devolucion"
                      type="date"
                      disabled={procesando}
                      value={fechaDevolucionYmd}
                      min={
                        normalizarFechaTextoAYmd(entrega.fechaEntrega) ||
                        undefined
                      }
                      max={obtenerFechaHoyColombiaYmd()}
                      onChange={(e) => setFechaDevolucionYmd(e.target.value)}
                      className="h-9 px-3 rounded-lg border border-surface-container-highest bg-surface-container-lowest text-sm text-on-surface"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="select-motivo-devolucion"
                      className="font-label-caps text-label-caps text-on-surface-variant uppercase font-semibold"
                    >
                      Motivo de la devolución (opcional)
                    </label>
                    <select
                      id="select-motivo-devolucion"
                      disabled={procesando}
                      value={motivoDevolucion}
                      onChange={(e) => setMotivoDevolucion(e.target.value)}
                      className="h-9 px-3 rounded-lg border border-surface-container-highest bg-surface-container-lowest text-sm text-on-surface"
                    >
                      <option value="">Seleccionar motivo...</option>
                      {MOTIVOS_DEVOLUCION.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {motivoDevolucion === 'Otro' && (
                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="input-motivo-otro-devolucion"
                      className="font-label-caps text-label-caps text-on-surface-variant uppercase font-semibold"
                    >
                      Especifique el motivo (&quot;Otro&quot; — obligatorio) *
                    </label>
                    <input
                      id="input-motivo-otro-devolucion"
                      type="text"
                      required
                      disabled={procesando}
                      value={motivoOtroDetalle}
                      onChange={(e) => setMotivoOtroDetalle(e.target.value)}
                      placeholder="Describa el motivo de la devolución..."
                      className="h-9 px-3 rounded-lg border border-surface-container-highest bg-surface-container-lowest text-sm text-on-surface"
                    />
                  </div>
                )}

                {tieneEquipoComputo && (
                  <div className="flex flex-col gap-1.5">
                    <span className="font-label-caps text-label-caps text-on-surface-variant uppercase font-semibold">
                      Verificación técnica (revisado por TI — opcional)
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-1.5 rounded-lg border border-surface-container bg-surface-container-lowest p-2.5">
                      {CASILLAS_VERIFICACION_TECNICA.map((etiqueta) => (
                        <label
                          key={etiqueta}
                          className="inline-flex items-center gap-2 text-xs text-on-surface cursor-pointer select-none py-0.5"
                        >
                          <input
                            type="checkbox"
                            disabled={procesando}
                            checked={Boolean(verificacionTecnica[etiqueta])}
                            onChange={(e) =>
                              setVerificacionTecnica((prev) => ({
                                ...prev,
                                [etiqueta]: e.target.checked,
                              }))
                            }
                            className="h-3.5 w-3.5 accent-primary shrink-0"
                          />
                          <span className="truncate" title={etiqueta}>
                            {etiqueta}
                          </span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Observaciones generales */}
            <div className="flex flex-col gap-1.5">
              <label className="font-label-caps text-label-caps text-on-surface-variant uppercase font-semibold">
                Observaciones generales de la{' '}
                {modo === 'anulacion' ? 'anulación' : 'devolución'}
              </label>
              <textarea
                rows={3}
                disabled={procesando}
                value={observaciones}
                onChange={(e) => setObservaciones(e.target.value)}
                placeholder={
                  modo === 'anulacion'
                    ? 'Indique el motivo de la anulación de la entrega...'
                    : 'Observaciones del estado de recepción de los equipos o periféricos...'
                }
                className="w-full p-3 bg-surface-container-lowest rounded-lg font-body-base text-body-base text-on-surface border border-surface-container-highest focus:border-primary focus:outline-none resize-none"
              />
            </div>

            {/* Footer */}
            <div className="flex items-center justify-end gap-2 pt-3 border-t border-surface-container">
              <button
                type="button"
                disabled={procesando}
                onClick={onClose}
                className="h-10 px-4 rounded-lg bg-surface-container text-brand-black hover:bg-surface-container-high border border-outline-variant/30 font-title-sm text-title-sm transition-colors"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={procesando}
                className={`h-10 px-5 rounded-lg font-title-sm text-title-sm font-bold shadow-sm transition-all disabled:opacity-60 ${
                  modo === 'anulacion'
                    ? 'bg-error text-on-error hover:opacity-95'
                    : 'bg-brand-green text-brand-black hover:bg-brand-green-dark border border-brand-green-dark/30'
                }`}
              >
                {procesando
                  ? 'Procesando...'
                  : modo === 'anulacion'
                    ? 'Confirmar anulación'
                    : 'Confirmar devolución'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>,
    document.body
  );
}

export function ModalDevolucion(props: ModalDevolucionProps) {
  if (!props.open || !props.entrega) return null;
  return (
    <ErrorBoundary modulo="Devolución de entrega">
      <ModalDevolucionInterno {...props} />
    </ErrorBoundary>
  );
}
