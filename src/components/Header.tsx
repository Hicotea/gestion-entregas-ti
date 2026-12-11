import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ArrowLeftRight,
  BookOpen,
  Boxes,
  Check,
  ChevronDown,
  ClipboardList,
  FileSearch,
  HardDriveDownload,
  LogOut,
  Menu,
  PlusCircle,
  Search,
  Usb,
  Users,
} from 'lucide-react';
import logoContoso from '../assets/logo-contoso.png';
import type { Permiso } from '../auth/permisos';
import { ROL_ETIQUETA } from '../auth/types';
import { useAuth } from '../auth/useAuth';
import { usePermisos } from '../auth/usePermisos';
import type { ScreenId } from '../data/types';
import { Button } from './ui/Button';
import { Avatar } from './ui/Navigation';
import { StatusBadge } from './ui/StatusBadge';

interface HeaderProps {
  activeScreen: ScreenId;
  onNavigate: (screen: ScreenId) => void;
  globalSearch: string;
  onGlobalSearchChange: (val: string) => void;
  onOpenMobileMenu: () => void;
}

interface TopNavItem {
  id: ScreenId;
  label: string;
  icon: ReactNode;
  permiso?: Permiso;
  /** Enlace visible siempre en la barra superior (tablet y desktop) */
  alwaysInline?: boolean;
  /** Enlace visible en la barra superior solo si hay espacio suficiente (>= 1220px); si no, pasa al menú "Más" */
  wideInline?: boolean;
}

const TOP_NAV_ITEMS: TopNavItem[] = [
  {
    id: 'relacion-de-entregas',
    label: 'Relación de Entregas',
    icon: <ClipboardList size={15} />,
    alwaysInline: true,
  },
  {
    id: 'nueva-entrega',
    label: 'Nueva Entrega',
    icon: <PlusCircle size={15} />,
    permiso: 'crearEntrega',
    alwaysInline: true,
  },
  {
    id: 'ficha-tecnica',
    label: 'Ficha técnica',
    icon: <FileSearch size={15} />,
    alwaysInline: true,
  },
  {
    id: 'inventario-de-perifericos',
    label: 'Inventario',
    icon: <Boxes size={15} />,
    wideInline: true,
  },
  {
    id: 'prestamos',
    label: 'Préstamos',
    icon: <ArrowLeftRight size={15} />,
    wideInline: true,
  },
  {
    id: 'actas-habilitacion',
    label: 'Actas de habilitación',
    icon: <Usb size={15} />,
    wideInline: true,
  },
  {
    id: 'instaladores-tic',
    label: 'Instaladores TIC',
    icon: <HardDriveDownload size={15} />,
  },
  {
    id: 'manuales-tic',
    label: 'Manuales TIC',
    icon: <BookOpen size={15} />,
  },
  {
    id: 'usuarios',
    label: 'Usuarios',
    icon: <Users size={15} />,
    permiso: 'gestionarUsuarios',
  },
];

export function Header({
  activeScreen,
  onNavigate,
  globalSearch,
  onGlobalSearchChange,
  onOpenMobileMenu,
}: HeaderProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const moreRef = useRef<HTMLDivElement>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);

  const { sesion, cerrarSesion } = useAuth();
  const permisos = usePermisos();

  const [moreOpen, setMoreOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [isWideNav, setIsWideNav] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1440 : true
  );

  useEffect(() => {
    const handleResize = () => {
      setIsWideNav(window.innerWidth >= 1440);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const visibleItems = TOP_NAV_ITEMS.filter(
    (item) => !item.permiso || permisos.puede(item.permiso)
  );
  const primaryItems = visibleItems.filter(
    (item) => item.alwaysInline || (isWideNav && item.wideInline)
  );
  const overflowItems = visibleItems.filter(
    (item) => !item.alwaysInline && !(isWideNav && item.wideInline)
  );
  const activeOverflowItem = overflowItems.find(
    (item) => item.id === activeScreen
  );

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        const tableSearch = document.getElementById('table-search');
        if (tableSearch) {
          e.preventDefault();
          tableSearch.focus();
        } else if (inputRef.current) {
          e.preventDefault();
          inputRef.current.focus();
        }
      } else if (e.key === 'Escape') {
        setMoreOpen(false);
        setUserMenuOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (moreRef.current && !moreRef.current.contains(target)) {
        setMoreOpen(false);
      }
      if (userMenuRef.current && !userMenuRef.current.contains(target)) {
        setUserMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <header className="ui-topbar">
      <div className="ui-topbar__inner">
        {/* Left: Hamburger (mobile), Brand Logo, and Top Navigation */}
        <div className="ui-topbar__left">
          <span className="ui-topbar__mobile-btn">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              iconOnly
              onClick={onOpenMobileMenu}
              aria-label="Abrir menú de navegación"
              leftIcon={<Menu size={20} />}
            />
          </span>

          <button
            type="button"
            onClick={() => onNavigate('relacion-de-entregas')}
            className="ui-topbar__brand"
            title="Ir a Relación de Entregas"
          >
            <span className="ui-topbar__logo-badge">
              <img
                src={logoContoso}
                alt="Contoso TIC"
                className="ui-topbar__logo-img"
              />
            </span>
            <span className="ui-topbar__brand-text">
              <span className="ui-topbar__brand-title">Gestión Entregas</span>
              <span className="ui-topbar__brand-subtitle">Equipos TIC</span>
            </span>
          </button>

          <nav className="ui-topbar__nav" aria-label="Navegación principal">
            {primaryItems.map((item) => {
              const isActive = activeScreen === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`ui-topbar__link ${
                    isActive ? 'ui-topbar__link--active' : ''
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              );
            })}

            {overflowItems.length > 0 && (
              <div className="ui-topbar__dropdown-wrap" ref={moreRef}>
                <button
                  type="button"
                  onClick={() => {
                    setMoreOpen((prev) => !prev);
                    setUserMenuOpen(false);
                  }}
                  aria-haspopup="menu"
                  aria-expanded={moreOpen}
                  className={`ui-topbar__link ${
                    activeOverflowItem ? 'ui-topbar__link--active' : ''
                  }`}
                >
                  <span>
                    Más
                    {activeOverflowItem && (
                      <span className="hidden lg:inline">
                        {` · ${activeOverflowItem.label}`}
                      </span>
                    )}
                  </span>
                  <ChevronDown size={14} aria-hidden="true" />
                </button>

                {moreOpen && (
                  <div
                    role="menu"
                    aria-label="Más secciones"
                    className="ui-topbar__dropdown ui-topbar__dropdown--left"
                  >
                    {overflowItems.map((item) => {
                      const isActive = activeScreen === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            onNavigate(item.id);
                            setMoreOpen(false);
                          }}
                          className={`ui-topbar__dropdown-item ${
                            isActive ? 'ui-topbar__dropdown-item--active' : ''
                          }`}
                        >
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 'var(--space-2)',
                            }}
                          >
                            {item.icon}
                            <span>{item.label}</span>
                          </span>
                          {isActive && <Check size={14} aria-hidden="true" />}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </nav>
        </div>

        {/* Right: Global Search, User Menu & Logout */}
        <div className="ui-topbar__right">
          <div className="ui-topbar__search">
            <span className="ui-topbar__search-icon">
              <Search size={15} aria-hidden="true" />
            </span>
            <input
              ref={inputRef}
              type="text"
              value={globalSearch}
              onChange={(e) => onGlobalSearchChange(e.target.value)}
              placeholder="Buscar entrega, serie, host o empleado..."
              aria-label="Buscar entrega, serie, host o empleado"
              className="ui-topbar__search-input"
            />
            <kbd className="ui-topbar__search-kbd" aria-hidden="true">
              ⌘K
            </kbd>
          </div>

          {sesion && (
            <div className="ui-topbar__dropdown-wrap" ref={userMenuRef}>
              <button
                type="button"
                onClick={() => {
                  setUserMenuOpen((prev) => !prev);
                  setMoreOpen(false);
                }}
                aria-haspopup="menu"
                aria-expanded={userMenuOpen}
                className="ui-topbar__user-trigger"
                title={`${sesion.nombre} (${ROL_ETIQUETA[sesion.rol]})`}
              >
                <Avatar name={sesion.nombre} size="sm" tone="brand" />
                <span className="ui-topbar__user-meta">
                  <span className="ui-topbar__user-name">{sesion.nombre}</span>
                  <span className="ui-topbar__user-role">
                    {ROL_ETIQUETA[sesion.rol]}
                  </span>
                </span>
                <ChevronDown
                  size={14}
                  style={{ color: 'var(--text-muted)' }}
                  aria-hidden="true"
                />
              </button>

              {userMenuOpen && (
                <div
                  role="menu"
                  aria-label="Menú de usuario"
                  className="ui-topbar__dropdown"
                >
                  <div className="ui-topbar__dropdown-header">
                    <div
                      style={{
                        fontWeight: 600,
                        fontSize: 'var(--text-small-size)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      {sesion.nombre}
                    </div>
                    <div
                      style={{
                        fontFamily: 'var(--font-mono)',
                        fontSize: 'var(--text-caption-size)',
                        color: 'var(--text-secondary)',
                        wordBreak: 'break-all',
                        marginTop: '2px',
                      }}
                    >
                      {sesion.usuario}
                    </div>
                    <div style={{ marginTop: 'var(--space-2)' }}>
                      <StatusBadge
                        status={sesion.rol}
                        label={ROL_ETIQUETA[sesion.rol]}
                        size="sm"
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setUserMenuOpen(false);
                      cerrarSesion();
                    }}
                    className="ui-topbar__dropdown-item ui-topbar__dropdown-item--danger"
                  >
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 'var(--space-2)',
                      }}
                    >
                      <LogOut size={15} aria-hidden="true" />
                      <span>Cerrar sesión</span>
                    </span>
                  </button>
                </div>
              )}
            </div>
          )}

          {sesion && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              iconOnly
              onClick={() => cerrarSesion()}
              title="Cerrar sesión"
              aria-label="Cerrar sesión"
              leftIcon={<LogOut size={15} />}
            />
          )}
        </div>
      </div>
    </header>
  );
}

