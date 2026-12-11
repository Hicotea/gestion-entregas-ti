import type { ReactNode } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  Clock,
  FileArchive,
  FileClock,
  FileEdit,
  FileText,
  HelpCircle,
  Layers,
  Loader2,
  Package,
  PackageCheck,
  Send,
  ShieldCheck,
  Terminal,
  XCircle,
  XOctagon,
} from 'lucide-react';

export type BadgeTone = 'brand' | 'success' | 'warning' | 'danger' | 'info' | 'neutral';
export type BadgeSize = 'sm' | 'md';

/**
 * Catálogo completo de estados reales de la aplicación extraídos en `01-AUDIT.md` §7.
 */
export type AppStatusKey =
  // Flujo de Firma del Acta (EstadoFirma)
  | 'Borrador'
  | 'Pendiente'
  | 'Pendiente de firma'
  | 'Enviado'
  | 'Firmado'
  | 'Rechazado'
  // Expediente de Acta Firmada Subida
  | 'Firmada'
  | 'Vigente'
  | 'Pendiente firma'
  | 'Sin acta firmada'
  // Stock de Productos (EstadoStock)
  | 'disponible'
  | 'Disponible'
  | 'bajo'
  | 'Stock bajo'
  | 'agotado'
  | 'Agotado'
  // Vigencia Producto / Usuario
  | 'Activo'
  | 'Inactivo'
  // Préstamos Temporales
  | 'Vencido'
  | 'Prestado'
  | 'Devuelto'
  | 'Devuelto con novedad'
  | 'Perdido'
  // Movimientos y Series Especiales
  | 'Entregado'
  | 'Préstamo activo'
  | 'SIN SERIE'
  | 'COMBO'
  | 'Registro antiguo'
  // Extensiones y Descargas TIC
  | '.EXE'
  | '.MSI'
  | '.ZIP'
  | '.PDF'
  | 'Descargando'
  | 'Descargado'
  | 'Error';

interface StatusPreset {
  tone: BadgeTone;
  label: string;
  icon?: ReactNode;
  dot?: boolean;
  mono?: boolean;
}

const ICON_SIZE = 13;

const STATUS_PRESETS: Record<string, StatusPreset> = {
  // Firma Acta
  Borrador: {
    tone: 'neutral',
    label: 'Borrador',
    icon: <FileEdit size={ICON_SIZE} aria-hidden="true" />,
  },
  Pendiente: {
    tone: 'warning',
    label: 'Pendiente de firma',
    icon: <Clock size={ICON_SIZE} aria-hidden="true" />,
  },
  'Pendiente de firma': {
    tone: 'warning',
    label: 'Pendiente de firma',
    icon: <Clock size={ICON_SIZE} aria-hidden="true" />,
  },
  Enviado: {
    tone: 'info',
    label: 'Enviado',
    icon: <Send size={ICON_SIZE} aria-hidden="true" />,
  },
  Firmado: {
    tone: 'success',
    label: 'Firmado',
    icon: <CheckCircle2 size={ICON_SIZE} aria-hidden="true" />,
  },
  Rechazado: {
    tone: 'danger',
    label: 'Rechazado',
    icon: <XCircle size={ICON_SIZE} aria-hidden="true" />,
  },

  // Expediente Acta Firmada
  Firmada: {
    tone: 'success',
    label: 'Firmada',
    icon: <ShieldCheck size={ICON_SIZE} aria-hidden="true" />,
  },
  Vigente: {
    tone: 'success',
    label: 'Vigente',
    icon: <ShieldCheck size={ICON_SIZE} aria-hidden="true" />,
  },
  'Pendiente firma': {
    tone: 'warning',
    label: 'Pendiente firma',
    icon: <FileClock size={ICON_SIZE} aria-hidden="true" />,
  },
  'Sin acta firmada': {
    tone: 'warning',
    label: 'Sin acta firmada',
    icon: <FileClock size={ICON_SIZE} aria-hidden="true" />,
  },

  // Stock
  disponible: {
    tone: 'brand',
    label: 'Disponible',
    icon: <CheckCircle2 size={ICON_SIZE} aria-hidden="true" />,
  },
  Disponible: {
    tone: 'brand',
    label: 'Disponible',
    icon: <CheckCircle2 size={ICON_SIZE} aria-hidden="true" />,
  },
  bajo: {
    tone: 'warning',
    label: 'Stock bajo',
    icon: <AlertTriangle size={ICON_SIZE} aria-hidden="true" />,
  },
  'Stock bajo': {
    tone: 'warning',
    label: 'Stock bajo',
    icon: <AlertTriangle size={ICON_SIZE} aria-hidden="true" />,
  },
  agotado: {
    tone: 'danger',
    label: 'Agotado',
    icon: <XOctagon size={ICON_SIZE} aria-hidden="true" />,
  },
  Agotado: {
    tone: 'danger',
    label: 'Agotado',
    icon: <XOctagon size={ICON_SIZE} aria-hidden="true" />,
  },

  // Activo / Inactivo
  Activo: {
    tone: 'brand',
    label: 'Activo',
    dot: true,
  },
  Inactivo: {
    tone: 'neutral',
    label: 'Inactivo',
    dot: true,
  },

  // Préstamos
  Vencido: {
    tone: 'danger',
    label: 'Vencido',
    icon: <AlertCircle size={ICON_SIZE} aria-hidden="true" />,
  },
  Prestado: {
    tone: 'brand',
    label: 'Prestado',
    icon: <Clock size={ICON_SIZE} aria-hidden="true" />,
  },
  Devuelto: {
    tone: 'success',
    label: 'Devuelto',
    icon: <CheckCircle2 size={ICON_SIZE} aria-hidden="true" />,
  },
  'Devuelto con novedad': {
    tone: 'warning',
    label: 'Devuelto con novedad',
    icon: <AlertTriangle size={ICON_SIZE} aria-hidden="true" />,
  },
  Perdido: {
    tone: 'neutral',
    label: 'Perdido',
    icon: <HelpCircle size={ICON_SIZE} aria-hidden="true" />,
  },

  // Movimientos y Series
  Entregado: {
    tone: 'brand',
    label: 'Entregado',
    icon: <PackageCheck size={ICON_SIZE} aria-hidden="true" />,
  },
  'Préstamo activo': {
    tone: 'warning',
    label: 'Préstamo activo',
    icon: <ArrowLeftRight size={ICON_SIZE} aria-hidden="true" />,
  },
  'SIN SERIE': {
    tone: 'neutral',
    label: 'SIN SERIE',
    mono: true,
  },
  COMBO: {
    tone: 'brand',
    label: 'COMBO',
    icon: <Layers size={ICON_SIZE} aria-hidden="true" />,
    mono: true,
  },
  'Registro antiguo': {
    tone: 'neutral',
    label: 'Registro antiguo',
  },

  // Extensiones / Descargas
  '.EXE': {
    tone: 'brand',
    label: '.EXE',
    icon: <Terminal size={ICON_SIZE} aria-hidden="true" />,
    mono: true,
  },
  '.MSI': {
    tone: 'info',
    label: '.MSI',
    icon: <Package size={ICON_SIZE} aria-hidden="true" />,
    mono: true,
  },
  '.ZIP': {
    tone: 'warning',
    label: '.ZIP',
    icon: <FileArchive size={ICON_SIZE} aria-hidden="true" />,
    mono: true,
  },
  '.PDF': {
    tone: 'danger',
    label: '.PDF',
    icon: <FileText size={ICON_SIZE} aria-hidden="true" />,
    mono: true,
  },
  Descargando: {
    tone: 'info',
    label: 'Descargando…',
    icon: <Loader2 size={ICON_SIZE} className="ui-spinner__svg" aria-hidden="true" />,
  },
  Descargado: {
    tone: 'success',
    label: 'Descargado',
    icon: <CheckCircle2 size={ICON_SIZE} aria-hidden="true" />,
  },
  Error: {
    tone: 'danger',
    label: 'Error',
    icon: <AlertCircle size={ICON_SIZE} aria-hidden="true" />,
  },
};

export interface StatusBadgeProps {
  /** Estado real de la app (ver `01-AUDIT.md` §7) */
  status?: AppStatusKey | string;
  /** Variante cromática manual (sobrescribe el preset de `status`) */
  tone?: BadgeTone;
  /** Etiqueta personalizada (si se omite usa la etiqueta oficial del preset) */
  label?: ReactNode;
  /** Número de versión opcional para actas firmadas (ej. `1` -> `(V1)`) */
  version?: number;
  /** Ícono personalizado */
  icon?: ReactNode;
  /** Muestra punto de estado a la izquierda */
  dot?: boolean;
  /** Tamaño del badge */
  size?: BadgeSize;
  /** Usa fuente monoespaciada JetBrains Mono */
  mono?: boolean;
  title?: string;
  className?: string;
}

export function StatusBadge({
  status,
  tone,
  label,
  version,
  icon,
  dot,
  size = 'md',
  mono,
  title,
  className = '',
}: StatusBadgeProps) {
  const preset = status ? STATUS_PRESETS[status] : undefined;
  const resolvedTone: BadgeTone = tone ?? preset?.tone ?? 'neutral';
  const resolvedDot = dot ?? preset?.dot ?? false;
  const resolvedIcon = icon !== undefined ? icon : preset?.icon;
  const resolvedMono = mono ?? preset?.mono ?? false;

  const baseLabel = label ?? preset?.label ?? status ?? '';
  const finalLabel =
    version !== undefined && version > 0 ? `${baseLabel} (V${version})` : baseLabel;

  const classes = [
    'ui-badge',
    `ui-badge--${resolvedTone}`,
    size === 'sm' ? 'ui-badge--sm' : '',
    resolvedMono ? 'ui-badge--mono' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <span className={classes} title={title}>
      {resolvedDot && <span className="ui-badge__dot" aria-hidden="true" />}
      {!resolvedDot && resolvedIcon}
      <span>{finalLabel}</span>
    </span>
  );
}
