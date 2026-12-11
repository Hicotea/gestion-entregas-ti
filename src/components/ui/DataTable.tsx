import type { ReactNode } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Rows3 } from 'lucide-react';
import { Button } from './Button';
import { EmptyState, TableSkeleton } from './Feedback';
import { Checkbox } from './FormControls';
import { Pagination } from './Navigation';

export type SortDirection = 'asc' | 'desc';
export type TableDensity = 'comfortable' | 'compact';

export interface DataTableColumn<T> {
  /** Identificador único de la columna */
  id: string;
  /** Título visible en `<th>` */
  header: ReactNode;
  /** Renderizador de celda */
  cell: (row: T, rowIndex: number) => ReactNode;
  /** Habilita ordenación visual sobre esta columna */
  sortable?: boolean;
  /** Alineación horizontal */
  align?: 'left' | 'center' | 'right';
  /** Ancho opcional (ej. `'180px'`) */
  width?: string;
}

export interface DataTableProps<T> {
  /** Datos a renderizar (recibidos por props; nunca llama a servicios) */
  data: T[];
  /** Definición de columnas */
  columns: DataTableColumn<T>[];
  /** Función para extraer la clave única de cada fila */
  getRowId: (row: T) => string;
  /** Estado de carga integrado */
  loading?: boolean;
  /** Cabecera fija al hacer scroll vertical */
  stickyHeader?: boolean;
  /** Densidad visual de filas */
  density?: TableDensity;
  /** Callback para alternar densidad */
  onDensityChange?: (density: TableDensity) => void;
  /** Columna ordenada actualmente */
  sortBy?: string;
  /** Dirección de ordenación actual */
  sortDirection?: SortDirection;
  /** Callback al ordenar columna */
  onSortChange?: (columnId: string, direction: SortDirection) => void;
  /** Selección opcional de filas */
  selectable?: boolean;
  selectedIds?: string[];
  onSelectionChange?: (selectedIds: string[]) => void;
  /** Renderizador de acciones al final de cada fila */
  rowActions?: (row: T) => ReactNode;
  rowActionsHeader?: ReactNode;
  /** Callback opcional al hacer clic en una fila */
  onRowClick?: (row: T) => void;
  /** Barra superior de herramientas / filtros */
  toolbar?: ReactNode;
  /** Estado vacío integrado */
  emptyTitle?: ReactNode;
  emptyDescription?: ReactNode;
  emptyAction?: ReactNode;
  /** Paginación visual integrada */
  page?: number;
  pageSize?: number;
  totalItems?: number;
  pageSizeOptions?: number[];
  onPageChange?: (page: number) => void;
  onPageSizeChange?: (pageSize: number) => void;
  ariaLabel?: string;
  className?: string;
}

export function DataTable<T>({
  data,
  columns,
  getRowId,
  loading = false,
  stickyHeader = true,
  density = 'comfortable',
  onDensityChange,
  sortBy,
  sortDirection = 'asc',
  onSortChange,
  selectable = false,
  selectedIds = [],
  onSelectionChange,
  rowActions,
  rowActionsHeader = 'Acciones',
  onRowClick,
  toolbar,
  emptyTitle = 'No se encontraron registros',
  emptyDescription = 'Intente ajustar los filtros de búsqueda o cree un nuevo registro.',
  emptyAction,
  page,
  pageSize,
  totalItems,
  pageSizeOptions,
  onPageChange,
  onPageSizeChange,
  ariaLabel = 'Tabla de datos',
  className = '',
}: DataTableProps<T>) {
  const allRowIds = data.map(getRowId);
  const selectedSet = new Set(selectedIds);
  const allSelected =
    allRowIds.length > 0 && allRowIds.every((id) => selectedSet.has(id));
  const someSelected =
    !allSelected && allRowIds.some((id) => selectedSet.has(id));

  const handleToggleAll = () => {
    if (!onSelectionChange) return;
    if (allSelected) {
      onSelectionChange(selectedIds.filter((id) => !allRowIds.includes(id)));
    } else {
      const merged = Array.from(new Set([...selectedIds, ...allRowIds]));
      onSelectionChange(merged);
    }
  };

  const handleToggleRow = (rowId: string) => {
    if (!onSelectionChange) return;
    if (selectedSet.has(rowId)) {
      onSelectionChange(selectedIds.filter((id) => id !== rowId));
    } else {
      onSelectionChange([...selectedIds, rowId]);
    }
  };

  const handleSortClick = (columnId: string) => {
    if (!onSortChange) return;
    const nextDir: SortDirection =
      sortBy === columnId && sortDirection === 'asc' ? 'desc' : 'asc';
    onSortChange(columnId, nextDir);
  };

  const totalCols =
    columns.length + (selectable ? 1 : 0) + (rowActions ? 1 : 0);

  return (
    <div className={`ui-table-card ${className}`.trim()}>
      {(toolbar || onDensityChange) && (
        <div className="ui-table-toolbar">
          <div className="flex items-center gap-2 flex-wrap flex-1 min-w-0">
            {toolbar}
          </div>
          {onDensityChange && (
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Rows3 size={14} />}
              onClick={() =>
                onDensityChange(
                  density === 'comfortable' ? 'compact' : 'comfortable'
                )
              }
              aria-pressed={density === 'compact'}
              title="Alternar densidad de filas"
            >
              {density === 'compact' ? 'Vista compacta' : 'Vista cómoda'}
            </Button>
          )}
        </div>
      )}

      {loading ? (
        <TableSkeleton rows={6} columns={Math.min(6, totalCols)} />
      ) : data.length === 0 ? (
        <EmptyState
          title={emptyTitle}
          description={emptyDescription}
          action={emptyAction}
        />
      ) : (
        <div
          className={`ui-table-scroll ${
            stickyHeader ? 'ui-table-scroll--sticky' : ''
          }`.trim()}
        >
          <table
            aria-label={ariaLabel}
            className={[
              'ui-table',
              stickyHeader ? 'ui-table--sticky-header' : '',
              density === 'compact' ? 'ui-table--compact' : '',
            ]
              .filter(Boolean)
              .join(' ')}
          >
            <thead>
              <tr>
                {selectable && (
                  <th style={{ width: 'var(--space-10)' }}>
                    <Checkbox
                      checked={allSelected}
                      indeterminate={someSelected}
                      onChange={handleToggleAll}
                      aria-label="Seleccionar todas las filas visibles"
                    />
                  </th>
                )}
                {columns.map((col) => {
                  const isSorted = sortBy === col.id;
                  const ariaSort = isSorted
                    ? sortDirection === 'asc'
                      ? 'ascending'
                      : 'descending'
                    : col.sortable
                      ? 'none'
                      : undefined;

                  return (
                    <th
                      key={col.id}
                      scope="col"
                      aria-sort={ariaSort}
                      style={{
                        width: col.width,
                        textAlign: col.align ?? 'left',
                      }}
                    >
                      {col.sortable && onSortChange ? (
                        <button
                          type="button"
                          onClick={() => handleSortClick(col.id)}
                          className="ui-table__sort-btn"
                        >
                          <span>{col.header}</span>
                          {isSorted ? (
                            sortDirection === 'asc' ? (
                              <ArrowUp size={13} aria-hidden="true" />
                            ) : (
                              <ArrowDown size={13} aria-hidden="true" />
                            )
                          ) : (
                            <ArrowUpDown
                              size={13}
                              style={{ opacity: 0.45 }}
                              aria-hidden="true"
                            />
                          )}
                        </button>
                      ) : (
                        col.header
                      )}
                    </th>
                  );
                })}
                {rowActions && (
                  <th scope="col" style={{ textAlign: 'right' }}>
                    {rowActionsHeader}
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {data.map((row, idx) => {
                const rowId = getRowId(row);
                const isSelected = selectedSet.has(rowId);

                return (
                  <tr
                    key={rowId}
                    aria-selected={selectable ? isSelected : undefined}
                    onClick={onRowClick ? () => onRowClick(row) : undefined}
                    style={onRowClick ? { cursor: 'pointer' } : undefined}
                  >
                    {selectable && (
                      <td
                        onClick={(e) => e.stopPropagation()}
                        style={{ width: 'var(--space-10)' }}
                      >
                        <Checkbox
                          checked={isSelected}
                          onChange={() => handleToggleRow(rowId)}
                          aria-label={`Seleccionar fila ${rowId}`}
                        />
                      </td>
                    )}
                    {columns.map((col) => (
                      <td
                        key={col.id}
                        style={{ textAlign: col.align ?? 'left' }}
                      >
                        {col.cell(row, idx)}
                      </td>
                    ))}
                    {rowActions && (
                      <td
                        onClick={(e) => e.stopPropagation()}
                        style={{ textAlign: 'right' }}
                      >
                        <div className="ui-table__actions">
                          {rowActions(row)}
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {typeof page === 'number' &&
        typeof pageSize === 'number' &&
        typeof totalItems === 'number' &&
        onPageChange && (
          <Pagination
            page={page}
            pageSize={pageSize}
            totalItems={totalItems}
            pageSizeOptions={pageSizeOptions}
            onPageChange={onPageChange}
            onPageSizeChange={onPageSizeChange}
          />
        )}
    </div>
  );
}
