import type { ReactNode } from 'react';
import {
  ArrowLeftRight,
  BookOpen,
  Boxes,
  ClipboardList,
  FileSearch,
  HardDriveDownload,
  PlusCircle,
  Usb,
  Users,
} from 'lucide-react';
import logoContoso from '../assets/logo-contoso.png';
import { usePermisos } from '../auth/usePermisos';
import type { Permiso } from '../auth/permisos';
import type { ScreenId } from '../data/types';
import { Drawer } from './ui/Overlay';

interface SidebarProps {
  activeScreen: ScreenId;
  onNavigate: (screen: ScreenId) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

interface NavItem {
  id: ScreenId;
  label: string;
  icon: ReactNode;
  /** Permiso requerido para ver la opción; sin valor, la ven todos los roles. */
  permiso?: Permiso;
}

const NAV_ITEMS: NavItem[] = [
  {
    id: 'relacion-de-entregas',
    label: 'Relación de Entregas',
    icon: <ClipboardList size={18} />,
  },
  {
    id: 'nueva-entrega',
    label: 'Nueva Entrega',
    icon: <PlusCircle size={18} />,
    permiso: 'crearEntrega',
  },
  {
    id: 'ficha-tecnica',
    label: 'Ficha técnica',
    icon: <FileSearch size={18} />,
  },
  {
    id: 'inventario-de-perifericos',
    label: 'Inventario',
    icon: <Boxes size={18} />,
  },
  {
    id: 'prestamos',
    label: 'Préstamos',
    icon: <ArrowLeftRight size={18} />,
  },
  {
    id: 'actas-habilitacion',
    label: 'Actas de habilitación',
    icon: <Usb size={18} />,
  },
  {
    id: 'instaladores-tic',
    label: 'Instaladores TIC',
    icon: <HardDriveDownload size={18} />,
  },
  {
    id: 'manuales-tic',
    label: 'Manuales TIC',
    icon: <BookOpen size={18} />,
  },
  {
    id: 'usuarios',
    label: 'Usuarios',
    icon: <Users size={18} />,
    permiso: 'gestionarUsuarios',
  },
];

export function Sidebar({
  activeScreen,
  onNavigate,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const permisos = usePermisos();
  const items = NAV_ITEMS.filter(
    (item) => !item.permiso || permisos.puede(item.permiso)
  );

  const handleSelect = (screen: ScreenId) => {
    onNavigate(screen);
    onCloseMobile();
  };

  return (
    <Drawer
      open={mobileOpen}
      onClose={onCloseMobile}
      side="left"
      size="sm"
      title={
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 'var(--space-2-5)' }}>
          <span className="ui-topbar__logo-badge">
            <img src={logoContoso} alt="Contoso TIC" className="ui-topbar__logo-img" />
          </span>
          <span style={{ fontSize: 'var(--text-body-size)', fontWeight: 700 }}>
            GESTIÓN DE EQUIPOS TIC
          </span>
        </span>
      }
      description="Navegación principal"
      footer={
        <div
          style={{
            width: '100%',
            textAlign: 'center',
            fontSize: 'var(--text-caption-size)',
            color: 'var(--text-muted)',
            textTransform: 'uppercase',
            letterSpacing: '0.06em',
          }}
        >
          Eda: Plataforma de Aplicaciones TIC
        </div>
      }
    >
      <nav className="ui-mobile-nav" aria-label="Navegación móvil">
        {items.map((item) => {
          const isActive = activeScreen === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelect(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`ui-mobile-nav__item ${
                isActive ? 'ui-mobile-nav__item--active' : ''
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </Drawer>
  );
}

