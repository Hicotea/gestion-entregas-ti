import { useMemo, useState } from 'react';
import {
  MODAL_SECONDARY_BUTTON_CLASS,
  ModalShell,
} from './ModalShell';
import {
  sonCategoriasIguales,
  sonEstadosIguales,
  type ProductoStock,
} from '../data/stock';
import type { CategoriaInventario, ItemInventarioEntrega } from '../data/types';

interface SelectorInventarioProps {
  open: boolean;
  onClose: () => void;
  productos: ProductoStock[];
  seleccionados: ItemInventarioEntrega[];
  onSelect: (producto: ProductoStock, cantidad: number) => void;
}

type FiltroCategoriaSelector = 'Todos' | CategoriaInventario;

const CATEGORIAS_FILTRO: { id: FiltroCategoriaSelector; label: string }[] = [
  { id: 'Todos', label: 'Todos' },
  { id: 'Equipo de Cómputo', label: 'Equipos de cómputo' },
  { id: 'Periférico', label: 'Periféricos' },
  { id: 'Red', label: 'Red' },
  { id: 'Otro', label: 'Otro' },
];

export function SelectorInventario({
  open,
  onClose,
  productos,
  seleccionados,
  onSelect,
}: SelectorInventarioProps) {
  const [busqueda, setBusqueda] = useState('');
  const [categoriaFiltro, setCategoriaFiltro] =
    useState<FiltroCategoriaSelector>('Todos');
  const [cantidadesPorId, setCantidadesPorId] = useState<Record<string, number>>(
    {}
  );

  // Cantidad ya agregada en la entrega actual por idInventario
  const cantidadYaSeleccionadaPorId = useMemo(() => {
    const mapa = new Map<string, number>();
    for (const item of seleccionados) {
      const id = String(item.idInventario || '');
      if (!id) continue;
      mapa.set(id, (mapa.get(id) ?? 0) + item.cantidad);
    }
    return mapa;
  }, [seleccionados]);

  // PASO 3.1: Solo Activo = Sí, Serializados con Estado = Disponible, Por cantidad con Stock > 0
  const articulosDisponibles = useMemo(() => {
    const query = busqueda.trim().toLowerCase();

    return productos.filter((p) => {
      if (!p.activo) return false;

      const yaSeleccionado = cantidadYaSeleccionadaPorId.get(p.id) ?? 0;

      if (p.controlPorSerial) {
        if (!sonEstadosIguales(p.estado, 'Disponible')) return false;
        if (yaSeleccionado >= 1) return false;
      } else {
        if (p.stock - yaSeleccionado <= 0) return false;
      }

      if (
        categoriaFiltro !== 'Todos' &&
        !sonCategoriasIguales(p.categoria, categoriaFiltro)
      ) {
        return false;
      }

      if (query) {
        const textoBusqueda = [
          p.nombreProducto,
          p.titulo,
          p.marca,
          p.modelo,
          p.serial,
          p.placa,
          p.tipoProductoTexto,
          p.categoria,
          p.procesador,
        ]
          .join(' ')
          .toLowerCase();
        if (!textoBusqueda.includes(query)) {
          return false;
        }
      }

      return true;
    });
  }, [productos, busqueda, categoriaFiltro, cantidadYaSeleccionadaPorId]);

  if (!open || typeof document === 'undefined') return null;

  const obtenerCantidadSeleccionada = (prod: ProductoStock, disponible: number) => {
    if (prod.controlPorSerial) return 1;
    const guardada = cantidadesPorId[prod.id];
    if (!guardada || guardada < 1) return 1;
    return Math.min(guardada, disponible);
  };

  return (
    <ModalShell
      titleId="selector-inventario-titulo"
      icon="inventory_2"
      title="Agregar artículo del inventario"
      subtitle="Solo se muestran artículos activos y disponibles en Inventario_Stock"
      onClose={onClose}
      footer={
        <>
          <span className="font-body-sm text-body-sm text-on-surface-variant flex-1">
            {seleccionados.length} artículo(s) agregado(s) a la entrega
          </span>
          <button
            type="button"
            onClick={onClose}
            className={MODAL_SECONDARY_BUTTON_CLASS}
          >
            Listo
          </button>
        </>
      }
    >
      {/* Buscador y filtro por categoría (ocupan las 2 columnas de la grilla) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="relative sm:col-span-2">
          <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-outline text-[20px]">
            search
          </span>
          <input
            type="text"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar por nombre, marca, modelo, serial o placa..."
            aria-label="Buscar artículo en inventario"
            className="w-full h-10 pl-10 pr-4 bg-surface-container-low rounded-lg text-body-base text-on-surface placeholder:text-outline border border-surface-container-highest focus:outline-none focus:bg-surface-container-lowest focus:ring-2 focus:ring-primary/20"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:col-span-2">
          {CATEGORIAS_FILTRO.map((cat) => {
            const activo = categoriaFiltro === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategoriaFiltro(cat.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  activo
                    ? 'bg-brand-green text-brand-black shadow-xs'
                    : 'bg-surface-container text-on-surface-variant hover:text-on-surface'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Lista de artículos disponibles */}
      <div className="flex flex-col gap-2.5">
        {articulosDisponibles.length === 0 ? (
          <div className="py-10 text-center text-on-surface-variant font-body-sm text-body-sm flex flex-col items-center gap-2">
            <span className="material-symbols-outlined text-[32px] text-outline">
              inventory_2
            </span>
            <span>
              No hay artículos disponibles con los criterios de búsqueda seleccionados.
            </span>
          </div>
        ) : (
          articulosDisponibles.map((prod) => {
            const yaEnEntrega = cantidadYaSeleccionadaPorId.get(prod.id) ?? 0;
            const stockRestante = prod.controlPorSerial
              ? 1
              : Math.max(0, prod.stock - yaEnEntrega);
            const cantSeleccionada = obtenerCantidadSeleccionada(
              prod,
              stockRestante
            );

            return (
              <div
                key={prod.id}
                className="rounded-lg border border-surface-container bg-surface-container-lowest hover:bg-surface-container-low/50 p-3.5 flex items-center justify-between gap-3 transition-colors"
              >
                <div className="flex flex-col min-w-0 flex-1 gap-1">
                  <div className="flex items-center gap-2 min-w-0 flex-wrap">
                    <span
                      className="font-title-sm text-body-base font-bold text-brand-black truncate max-w-full"
                      title={prod.nombreProducto}
                    >
                      {prod.nombreProducto}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-surface-container text-on-surface-variant font-label-caps text-[11px] font-semibold shrink-0">
                      {prod.categoria} · {prod.tipoProductoTexto}
                    </span>
                    {prod.controlPorSerial ? (
                      <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-code-mono text-xs font-bold shrink-0">
                        S/N: {prod.serial || '—'}
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded bg-brand-green-50 text-brand-green-dark border border-brand-green-dark/30 font-code-mono text-xs font-semibold shrink-0">
                        Stock disp.: {stockRestante}
                      </span>
                    )}
                    {prod.controlPorSerial && prod.placa && (
                      <span className="px-2 py-0.5 rounded bg-surface-container-high text-on-surface font-code-mono text-xs shrink-0">
                        Placa: {prod.placa}
                      </span>
                    )}
                  </div>

                  {prod.controlPorSerial &&
                    (prod.procesador || prod.ram || prod.almacenamiento) && (
                      <span className="text-xs text-on-surface-variant truncate">
                        {[prod.procesador, prod.ram, prod.almacenamiento]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {!prod.controlPorSerial && (
                    <div className="flex items-center gap-1.5">
                      <label
                        htmlFor={`cant-sel-${prod.id}`}
                        className="text-xs text-on-surface-variant font-semibold whitespace-nowrap"
                      >
                        Cant.:
                      </label>
                      <input
                        id={`cant-sel-${prod.id}`}
                        type="number"
                        min={1}
                        max={stockRestante}
                        value={cantSeleccionada}
                        onChange={(e) => {
                          const val = Math.max(
                            1,
                            Math.min(
                              stockRestante,
                              Math.trunc(Number(e.target.value) || 1)
                            )
                          );
                          setCantidadesPorId((prev) => ({
                            ...prev,
                            [prod.id]: val,
                          }));
                        }}
                        className="w-16 h-9 px-2 rounded-lg border border-surface-container-highest bg-surface-container-lowest font-code-mono text-sm text-center text-on-surface"
                      />
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      onSelect(prod, cantSeleccionada);
                    }}
                    className="h-9 px-3.5 rounded-lg bg-brand-green text-brand-black hover:bg-brand-green-dark border border-brand-green-dark/30 font-title-sm text-xs font-bold inline-flex items-center gap-1.5 shadow-xs transition-all shrink-0"
                  >
                    <span className="material-symbols-outlined text-[16px]">
                      add
                    </span>
                    <span>Agregar</span>
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </ModalShell>
  );
}
