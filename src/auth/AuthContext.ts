import { createContext } from 'react';
import type { SesionUsuario } from './types';

export interface AuthContextValue {
  /** Sesión vigente (sin clave) o null si no hay sesión. */
  sesion: SesionUsuario | null;
  /** Mensaje informativo tras un cierre automático (p. ej. inactividad). */
  motivoCierre: string | null;
  /** Estado de carga inicial mientras se comprueba la sesión con el host de Power Apps. */
  cargandoInicial: boolean;
  /** UPN detectado desde el host de Entra ID para la pantalla de inicio de sesión. */
  usuarioEntraDetectado: string | null;
  /** Nombre completo detectado desde el host de Entra ID. */
  nombreEntraDetectado: string | null;
  /** Indica si la identidad proviene del fallback de desarrollo local (VITE_DEV_UPN). */
  esDevFallback: boolean;
  /** Error o mensaje de denegación de acceso tras intentar iniciar sesión. */
  errorAutenticacion: string | null;
  /** Estado mientras se procesa la autenticación al pulsar el botón. */
  autenticando: boolean;
  /** Inicia sesión mediante Entra ID y valida autorización en Usuarios_App. */
  iniciarSesion: () => Promise<void>;
  /** Cierra la sesión en la aplicación. */
  cerrarSesion: (motivo?: string) => void;
}

export const AuthContext = createContext<AuthContextValue | null>(null);
