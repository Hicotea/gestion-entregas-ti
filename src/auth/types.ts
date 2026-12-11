export const ROLES = ['Administrador'] as const;

export type Rol = (typeof ROLES)[number];

/** Etiquetas para mostrar en pantalla (el valor guardado en SharePoint es el de ROLES). */
export const ROL_ETIQUETA: Record<Rol, string> = {
  Administrador: 'Administrador',
};

/**
 * Datos de sesión. Es lo único que se guarda en sessionStorage:
 * jamás incluye claves ni tokens.
 */
export interface SesionUsuario {
  usuario: string;
  nombre: string;
  rol: Rol;
  /** Marca de tiempo (ms) en la que vence la sesión por inactividad. */
  expiracion: number;
}

export type DatosSesion = Omit<SesionUsuario, 'expiracion'>;
