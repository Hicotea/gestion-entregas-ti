import { useMemo, useState } from 'react';
import {
  Boxes,
  CheckCircle2,
  ClipboardList,
  Download,
  Eye,
  FileText,
  Laptop,
  Pencil,
  Plus,
  Search,
  Send,
  Trash2,
} from 'lucide-react';
import {
  Avatar,
  Breadcrumb,
  Button,
  Card,
  CardBody,
  CardHeader,
  Checkbox,
  Combobox,
  ConfirmDialog,
  DataTable,
  DatePicker,
  Drawer,
  EmptyState,
  ErrorState,
  FormField,
  Input,
  KpiCard,
  Modal,
  PageHeader,
  Pagination,
  RadioGroup,
  Section,
  Select,
  Skeleton,
  Spinner,
  StatusBadge,
  Switch,
  Tabs,
  Textarea,
  ToastQueue,
  Tooltip,
  type AppStatusKey,
  type ComboboxOption,
  type DataTableColumn,
  type SortDirection,
  type TableDensity,
  type ToastQueueItem,
} from '../components/ui';

interface DemoRow {
  id: string;
  codigo: string;
  responsable: string;
  correo: string;
  equipo: string;
  placa: string;
  serial: string;
  estadoActa: AppStatusKey;
  estadoStock: AppStatusKey;
}

const DEMO_ROWS: DemoRow[] = [
  {
    id: '1',
    codigo: 'ENT-001',
    responsable: 'Ana Torres',
    correo: 'ana.torres@example.com',
    equipo: 'HP EliteBook 840 G10',
    placa: 'CT-1001',
    serial: '5CG3421XYZ',
    estadoActa: 'Firmado',
    estadoStock: 'Disponible',
  },
  {
    id: '2',
    codigo: 'ENT-002',
    responsable: 'Luis Ramírez',
    correo: 'luis.ramirez@example.com',
    equipo: 'Dell Latitude 5440',
    placa: 'CT-1002',
    serial: '9HT8812ABC',
    estadoActa: 'Pendiente',
    estadoStock: 'Stock bajo',
  },
  {
    id: '3',
    codigo: 'ENT-003',
    responsable: 'Marta Silva',
    correo: 'marta.silva@example.com',
    equipo: 'Lenovo ThinkPad T14',
    placa: 'CT-1003',
    serial: 'PF40K991',
    estadoActa: 'Enviado',
    estadoStock: 'Agotado',
  },
  {
    id: '4',
    codigo: 'ENT-004',
    responsable: 'Pedro Castro',
    correo: 'pedro.castro@example.com',
    equipo: 'HP ProBook 450 G9',
    placa: 'CT-1004',
    serial: '5CD2910LMN',
    estadoActa: 'Borrador',
    estadoStock: 'Disponible',
  },
];

const INITIAL_COMBOBOX_OPTIONS: ComboboxOption[] = [
  {
    value: 'combo-logitech-mk270',
    label: 'Combo Teclado + Mouse Logitech MK270',
    subtitle: 'Inventario Stock · Combo',
    meta: '14 disp.',
  },
  {
    value: 'diadema-jabra-evolve20',
    label: 'Diadema USB Jabra Evolve 20 MS',
    subtitle: 'Inventario Stock · Diadema',
    meta: '6 disp.',
  },
  {
    value: 'base-ergonomica-aluminio',
    label: 'Base Refrigerante Ajustable Aluminio',
    subtitle: 'Inventario Stock · Base',
    meta: '2 disp.',
  },
];

const ALL_REAL_STATUSES: AppStatusKey[] = [
  'Borrador',
  'Pendiente',
  'Enviado',
  'Firmado',
  'Rechazado',
  'Firmada',
  'Vigente',
  'Pendiente firma',
  'Sin acta firmada',
  'Disponible',
  'Stock bajo',
  'Agotado',
  'Activo',
  'Inactivo',
  'Vencido',
  'Prestado',
  'Devuelto',
  'Devuelto con novedad',
  'Perdido',
  'Entregado',
  'Préstamo activo',
  'SIN SERIE',
  'COMBO',
  'Registro antiguo',
  '.EXE',
  '.MSI',
  '.ZIP',
  '.PDF',
  'Descargando',
  'Descargado',
  'Error',
];

export interface UiKitDemoPageProps {
  onExitDemo?: () => void;
}

export function UiKitDemoPage({ onExitDemo }: UiKitDemoPageProps) {
  const [activeTab, setActiveTab] = useState('todos');
  const [modalidadRadio, setModalidadRadio] = useState('combo');
  const [sinSerieCheck, setSinSerieCheck] = useState(false);
  const [notificarSwitch, setNotificarSwitch] = useState(true);
  const [searchValue, setSearchValue] = useState('');
  const [fechaValue, setFechaValue] = useState('2026-11-05');
  const [comboOptions, setComboOptions] = useState<ComboboxOption[]>(INITIAL_COMBOBOX_OPTIONS);
  const [selectedCombo, setSelectedCombo] = useState('combo-logitech-mk270');

  const [density, setDensity] = useState<TableDensity>('comfortable');
  const [sortBy, setSortBy] = useState<string>('codigo');
  const [sortDir, setSortDir] = useState<SortDirection>('asc');
  const [selectedRows, setSelectedRows] = useState<string[]>(['1']);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [tableLoading, setTableLoading] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastQueueItem[]>([]);

  const pushToast = (
    title: string,
    description: string,
    variant: ToastQueueItem['variant'] = 'success',
    withAction = false
  ) => {
    setToasts((prev) => [
      ...prev,
      {
        id: `${Date.now()}-${Math.random()}`,
        title,
        description,
        variant,
        actionLabel: withAction ? 'Generar acta' : undefined,
        onAction: withAction ? () => setModalOpen(true) : undefined,
      },
    ]);
  };

  const sortedRows = useMemo(() => {
    const copy = [...DEMO_ROWS];
    copy.sort((a, b) => {
      const valA = String(a[sortBy as keyof DemoRow] ?? '');
      const valB = String(b[sortBy as keyof DemoRow] ?? '');
      return sortDir === 'asc'
        ? valA.localeCompare(valB)
        : valB.localeCompare(valA);
    });
    return copy;
  }, [sortBy, sortDir]);

  const columns: DataTableColumn<DemoRow>[] = [
    {
      id: 'codigo',
      header: 'Expediente',
      sortable: true,
      width: '120px',
      cell: (row) => (
        <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}>
          {row.codigo}
        </span>
      ),
    },
    {
      id: 'responsable',
      header: 'Colaborador',
      sortable: true,
      cell: (row) => (
        <div className="flex items-center gap-2.5">
          <Avatar name={row.responsable} size="sm" tone="tint" />
          <div>
            <div style={{ fontWeight: 600 }}>{row.responsable}</div>
            <div
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: 'var(--text-mono-size)',
                color: 'var(--text-muted)',
              }}
            >
              {row.correo}
            </div>
          </div>
        </div>
      ),
    },
    {
      id: 'equipo',
      header: 'Equipo y Serial',
      sortable: true,
      cell: (row) => (
        <div>
          <div style={{ fontWeight: 500 }}>{row.equipo}</div>
          <div className="flex items-center gap-1.5 mt-1">
            <StatusBadge status="COMBO" label={row.placa} mono size="sm" />
            <span
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: 'var(--text-mono-size)',
                color: 'var(--text-secondary)',
              }}
            >
              S/N: {row.serial}
            </span>
          </div>
        </div>
      ),
    },
    {
      id: 'estadoActa',
      header: 'Estado Acta',
      sortable: true,
      cell: (row) => (
        <StatusBadge
          status={row.estadoActa}
          version={row.estadoActa === 'Firmado' ? 1 : undefined}
        />
      ),
    },
    {
      id: 'estadoStock',
      header: 'Stock Periféricos',
      cell: (row) => <StatusBadge status={row.estadoStock} />,
    },
  ];

  return (
    <div
      style={{
        minHeight: '100%',
        backgroundColor: 'var(--bg-app)',
        color: 'var(--text-primary)',
        padding: 'var(--space-6)',
      }}
    >
      <div
        style={{
          maxWidth: '80rem',
          margin: '0 auto',
          display: 'flex',
          flexDirection: 'column',
          gap: 'var(--space-6)',
        }}
      >
        <PageHeader
          breadcrumb={
            <Breadcrumb
              items={[
                { label: 'Gestión Entregas Contoso TIC', onClick: onExitDemo },
                { label: 'Design System', onClick: onExitDemo },
                { label: 'UI Kit (Solo Desarrollo)', current: true },
              ]}
            />
          }
          title="Catálogo de Componentes Base — Etapa 4"
          badge={<StatusBadge tone="brand" label="DEV ONLY · UI KIT" mono />}
          description="Librería de primitivos presentacionales 100% basada en tokens CSS de modo claro, accesible (ARIA + teclado) y con contraste WCAG AA verificado."
          actions={
            onExitDemo ? (
              <Button variant="primary" size="md" onClick={onExitDemo}>
                Volver a la aplicación
              </Button>
            ) : undefined
          }
        />

        {/* 1. KPI CARDS */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
            gap: 'var(--space-4)',
          }}
        >
          <KpiCard
            label="Total Entregas Registradas"
            value="248"
            icon={<Laptop size={18} />}
            tone="brand"
            trend={{ value: '+12%', direction: 'up', label: 'Respecto al mes anterior' }}
          />
          <KpiCard
            label="Actas Firmadas Vigentes"
            value="214"
            icon={<CheckCircle2 size={18} />}
            tone="success"
            progress={86}
            subtitle="86.2% de cumplimiento documental"
          />
          <KpiCard
            label="Pendientes de Firma"
            value="19"
            icon={<FileText size={18} />}
            tone="warning"
            subtitle="Enviadas por flujo Power Automate"
          />
          <KpiCard
            label="Unidades en Stock"
            value="64"
            icon={<Boxes size={18} />}
            tone="info"
            subtitle="Diademas, mouses, teclados y combos"
          />
        </div>

        {/* 2. BUTTONS, TABS, TOOLTIPS & AVATARS */}
        <Section
          stepNumber="01"
          title="Botones, Navegación por Pestañas, Avatares y Tooltips"
          description="Variantes primary (#61B22E con texto #1C1C1B, ratio 6.44:1 AAA), secondary, ghost, danger, estados de carga e icon-only con aria-label."
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
            <div className="flex items-center flex-wrap gap-2.5">
              <Button variant="primary" leftIcon={<Plus size={16} />}>
                Nueva entrega
              </Button>
              <Button variant="secondary" leftIcon={<Download size={16} />}>
                Descargar acta PDF
              </Button>
              <Button variant="ghost" leftIcon={<Eye size={16} />}>
                Vista previa
              </Button>
              <Button variant="danger" leftIcon={<Trash2 size={16} />}>
                Eliminar registro
              </Button>
              <Button variant="primary" loading loadingText="Guardando…">
                Guardar
              </Button>
              <Tooltip content="Enviar acta por flujo">
                <Button variant="secondary" iconOnly aria-label="Enviar acta por flujo">
                  <Send size={16} />
                </Button>
              </Tooltip>
            </div>

            <div className="flex items-center justify-between flex-wrap gap-4">
              <Tabs
                variant="underline"
                activeId={activeTab}
                onChange={setActiveTab}
                tabs={[
                  { id: 'todos', label: 'Relación de entregas', icon: <ClipboardList size={15} />, count: 248 },
                  { id: 'seguimiento', label: 'Seguimiento de actas', icon: <FileText size={15} />, count: 19 },
                  { id: 'combos', label: 'Combos asignados', count: 42 },
                ]}
              />

              <div className="flex items-center gap-2">
                <Avatar name="Ana Torres" size="xs" tone="brand" />
                <Avatar name="Luis Ramírez" size="sm" tone="tint" />
                <Avatar name="Marta Silva" size="md" tone="charcoal" />
                <Avatar name="Pedro Castro" size="lg" tone="neutral" />
              </div>
            </div>
          </div>
        </Section>

        {/* 3. FORM CONTROLS & COMBOBOX */}
        <Section
          stepNumber="02"
          title="Controles de Formulario y Combobox / Autocomplete"
          description="Input, Textarea, Select, Combobox con creación en línea, DatePicker, Checkbox, RadioGroup, Switch y FormField."
        >
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
              gap: 'var(--space-4)',
            }}
          >
            <FormField label="Buscar colaborador o serial" hint="Soporta búsqueda por placa, serie o correo UPN">
              {(a11y) => (
                <Input
                  {...a11y}
                  value={searchValue}
                  onChange={(e) => setSearchValue(e.target.value)}
                  placeholder="Ej. ED-4589 o 5CG3421XYZ"
                  leftIcon={<Search size={15} />}
                  clearable
                  onClear={() => setSearchValue('')}
                />
              )}
            </FormField>

            <FormField label="Producto o Combo de Stock (Combobox)" required hint="Use las flechas ↑/↓ y Enter para seleccionar o crear">
              {(a11y) => (
                <Combobox
                  id={a11y.id}
                  ariaDescribedBy={a11y['aria-describedby']}
                  value={selectedCombo}
                  onChange={setSelectedCombo}
                  options={comboOptions}
                  creatable
                  onCreateOption={(nuevo) => {
                    const item: ComboboxOption = {
                      value: nuevo.toLowerCase().replace(/\s+/g, '-'),
                      label: nuevo,
                      subtitle: 'Creado en sesión',
                      meta: 'Nuevo',
                    };
                    setComboOptions((prev) => [...prev, item]);
                    setSelectedCombo(item.value);
                  }}
                />
              )}
            </FormField>

            <FormField label="Centro Operativo" required>
              {(a11y) => (
                <Select
                  {...a11y}
                  defaultValue="sede-norte"
                  options={[
                    { value: 'sede-norte', label: 'Sede Norte - Oficina Principal' },
                    { value: 'sede-sur', label: 'Sede Sur - Centro Operativo' },
                    { value: 'remoto', label: 'Operación Remota' },
                  ]}
                />
              )}
            </FormField>

            <FormField label="Fecha de entrega" required>
              {(a11y) => (
                <DatePicker
                  {...a11y}
                  value={fechaValue}
                  onChange={(e) => setFechaValue(e.target.value)}
                />
              )}
            </FormField>

            <FormField
              label="Serial de caja del combo"
              error="El serial ingresado ya se encuentra asignado en ENT-001."
            >
              {(a11y) => (
                <Input
                  {...a11y}
                  mono
                  invalid
                  defaultValue="SN-BOX-99201"
                />
              )}
            </FormField>

            <FormField label="Observaciones técnicas">
              {(a11y) => (
                <Textarea
                  {...a11y}
                  rows={2}
                  placeholder="Detalle estado físico del equipo o accesorios adicionales…"
                />
              )}
            </FormField>
          </div>

          <div
            style={{
              marginTop: 'var(--space-4)',
              paddingTop: 'var(--space-4)',
              borderTop: '1px solid var(--border-subtle)',
              display: 'flex',
              flexWrap: 'wrap',
              gap: 'var(--space-6)',
              alignItems: 'flex-start',
            }}
          >
            <RadioGroup
              name="modalidad-demo"
              ariaLabel="Modalidad de periféricos"
              direction="horizontal"
              value={modalidadRadio}
              onChange={setModalidadRadio}
              options={[
                { value: 'individual', label: 'Periféricos individuales' },
                { value: 'combo', label: 'Combo Teclado + Mouse (3 series)' },
              ]}
            />

            <Checkbox
              checked={sinSerieCheck}
              onChange={(e) => setSinSerieCheck(e.target.checked)}
              label="Sin serie legible"
              description="Marcar cuando el periférico no cuenta con etiqueta de serial"
            />

            <Switch
              checked={notificarSwitch}
              onChange={setNotificarSwitch}
              label="Enviar acta automáticamente al guardar"
            />
          </div>
        </Section>

        {/* 4. STATUS BADGE MATRIX (01-AUDIT.md §7) */}
        <Section
          stepNumber="03"
          title="Catálogo Completo de StatusBadge (Estados Reales de 01-AUDIT.md §7)"
          description="Mapeo 1:1 de todos los estados de firma de acta, expediente PDF, stock, préstamos, series y extensiones."
        >
          <div className="flex flex-wrap gap-2">
            {ALL_REAL_STATUSES.map((st) => (
              <StatusBadge
                key={st}
                status={st}
                version={st === 'Firmada' ? 2 : undefined}
              />
            ))}
          </div>
        </Section>

        {/* 5. DATA TABLE */}
        <Section
          stepNumber="04"
          title="DataTable (Cabecera fija, ordenación, selección, densidad y paginación)"
          description="Componente 100% presentacional: recibe filas y callbacks por props, sin llamadas a servicios."
          actions={
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setTableLoading((prev) => !prev)}
            >
              {tableLoading ? 'Mostrar datos' : 'Simular Skeleton de carga'}
            </Button>
          }
        >
          <DataTable
            data={sortedRows}
            columns={columns}
            getRowId={(r) => r.id}
            loading={tableLoading}
            density={density}
            onDensityChange={setDensity}
            sortBy={sortBy}
            sortDirection={sortDir}
            onSortChange={(col, dir) => {
              setSortBy(col);
              setSortDir(dir);
            }}
            selectable
            selectedIds={selectedRows}
            onSelectionChange={setSelectedRows}
            page={page}
            pageSize={pageSize}
            totalItems={sortedRows.length}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
            rowActions={(row) => (
              <>
                <Tooltip content="Ver expediente">
                  <Button
                    variant="ghost"
                    size="sm"
                    iconOnly
                    aria-label={`Ver detalle de ${row.responsable}`}
                    onClick={() => setDrawerOpen(true)}
                  >
                    <Eye size={15} />
                  </Button>
                </Tooltip>
                <Tooltip content="Editar entrega">
                  <Button
                    variant="ghost"
                    size="sm"
                    iconOnly
                    aria-label={`Editar entrega de ${row.responsable}`}
                    onClick={() => setModalOpen(true)}
                  >
                    <Pencil size={15} />
                  </Button>
                </Tooltip>
                <Tooltip content="Eliminar entrega">
                  <Button
                    variant="ghost"
                    size="sm"
                    iconOnly
                    aria-label={`Eliminar entrega de ${row.responsable}`}
                    onClick={() => setConfirmOpen(true)}
                  >
                    <Trash2 size={15} />
                  </Button>
                </Tooltip>
              </>
            )}
          />
        </Section>

        {/* 6. OVERLAYS, TOASTS & FEEDBACK STATES */}
        <Section
          stepNumber="05"
          title="Modales, Drawers, ConfirmDialog, Cola de Toasts y Estados Vacíos / Error"
          description="Trampa de foco (Tab / Shift+Tab), cierre con tecla Escape y anuncios ARIA."
        >
          <div className="flex flex-wrap gap-2.5" style={{ marginBottom: 'var(--space-4)' }}>
            <Button variant="primary" onClick={() => setModalOpen(true)}>
              Abrir Modal (Focus Trap + Esc)
            </Button>
            <Button variant="secondary" onClick={() => setDrawerOpen(true)}>
              Abrir Drawer Lateral
            </Button>
            <Button variant="danger" onClick={() => setConfirmOpen(true)}>
              Abrir ConfirmDialog Destructivo
            </Button>
            <Button
              variant="secondary"
              onClick={() =>
                pushToast(
                  'Entrega registrada correctamente',
                  'Se descontaron los periféricos del stock de forma exitosa.',
                  'success',
                  true
                )
              }
            >
              Disparar Toast con CTA
            </Button>
            <Button
              variant="ghost"
              onClick={() =>
                pushToast(
                  'Stock bajo detectado',
                  'Quedan solo 2 unidades de Base Refrigerante Ajustable.',
                  'warning'
                )
              }
            >
              Toast Advertencia
            </Button>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
              gap: 'var(--space-4)',
            }}
          >
            <Card padding="sm">
              <EmptyState
                compact
                title="Sin préstamos vencidos"
                description="Todos los equipos en préstamo temporal se encuentran dentro de la fecha esperada."
                action={<Button variant="secondary" size="sm">Registrar préstamo</Button>}
              />
            </Card>
            <Card padding="sm">
              <ErrorState
                compact
                title="Error al consultar biblioteca"
                description="No fue posible sincronizar la biblioteca documental de SharePoint."
                errorCode="SP-403-TIMEOUT"
                onRetry={() => pushToast('Reintentando conexión…', 'Consultando SharePoint Online', 'info')}
              />
            </Card>
            <Card>
              <CardHeader title="Skeletons y Spinners" subtitle="Indicadores de carga" />
              <CardBody>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
                  <Spinner size="sm" label="Sincronizando catálogo con SharePoint…" />
                  <Skeleton variant="text" width="90%" />
                  <Skeleton variant="text" width="65%" />
                  <Pagination page={1} pageSize={10} totalItems={42} onPageChange={() => undefined} />
                </div>
              </CardBody>
            </Card>
          </div>
        </Section>
      </div>

      {/* Modal Demo */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Vista Previa de Modal Accesible"
        description="Presione Tab para recorrer los controles internos o Escape para cerrar."
        icon={<FileText size={18} />}
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                setModalOpen(false);
                pushToast('Cambios aplicados', 'El modal se cerró correctamente.', 'success');
              }}
            >
              Confirmar acción
            </Button>
          </>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
          <FormField label="Correo del colaborador para envío de acta" required>
            {(a11y) => <Input {...a11y} mono defaultValue="usuario@example.com" />}
          </FormField>
        </div>
      </Modal>

      {/* Drawer Demo */}
      <Drawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title="Expediente de Entrega ENT-001"
        description="Panel lateral deslizable con foco atrapado y soporte de tecla Escape."
        icon={<Laptop size={18} />}
        footer={
          <Button variant="secondary" onClick={() => setDrawerOpen(false)}>
            Cerrar panel
          </Button>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
          <StatusBadge status="Firmado" version={1} />
          <p style={{ margin: 0, fontSize: 'var(--text-body-size)', color: 'var(--text-secondary)' }}>
            Responsable: <strong>Ana Torres</strong> — Equipo HP EliteBook 840 G10.
          </p>
        </div>
      </Drawer>

      {/* Confirm Dialog Demo */}
      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={() => {
          setConfirmOpen(false);
          pushToast('Registro eliminado', 'Se confirmó la acción en el diálogo.', 'danger');
        }}
        title="¿Eliminar entrega seleccionada?"
        description="Esta acción eliminará el registro de SharePoint. Puede elegir si desea reintegrar los periféricos al inventario."
      >
        <Checkbox defaultChecked label="Devolver periféricos y combo al stock disponible" />
      </ConfirmDialog>

      {/* Toast Queue */}
      <ToastQueue
        items={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
}

export default UiKitDemoPage;
