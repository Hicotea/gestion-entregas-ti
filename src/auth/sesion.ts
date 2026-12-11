import { ROLES } from './types';
import type { DatosSesion, SesionUsuario } from './types';

const CLAVE_ALMACENAMIENTO = 'contoso.sesion';

/** Minutos de inactividad tras los cuales se cierra la sesión (30 minutos). */
export const INACTIVIDAD_MS = 30 * 60 * 1000;

export function crearSesion(datos: DatosSesion): SesionUsuario {
  return {
    usuario: datos.usuario,
    nombre: datos.nombre,
    rol: 'Administrador',
    expiracion: Date.now() + INACTIVIDAD_MS,
  };
}

export function guardarSesion(sesion: SesionUsuario): void {
  // Se copian solo los cuatro campos permitidos: nunca se persiste nada más.
  const limpia: SesionUsuario = {
    usuario: sesion.usuario,
    nombre: sesion.nombre,
    rol: sesion.rol,
    expiracion: sesion.expiracion,
  };
  try {
    sessionStorage.setItem(CLAVE_ALMACENAMIENTO, JSON.stringify(limpia));
  } catch {
    // Si el almacenamiento no está disponible la sesión vive solo en memoria.
  }
}

export function borrarSesion(): void {
  try {
    sessionStorage.removeItem(CLAVE_ALMACENAMIENTO);
  } catch {
    // Sin acción: no hay nada que borrar.
  }
}

/** Lee y valida la sesión guardada. Devuelve null si no existe, está corrupta o venció. */
export function leerSesion(): SesionUsuario | null {
  try {
    const crudo = sessionStorage.getItem(CLAVE_ALMACENAMIENTO);
    if (!crudo) return null;
    const datos: unknown = JSON.parse(crudo);
    if (typeof datos !== 'object' || datos === null) return null;
    const { usuario, nombre, rol, expiracion } = datos as Record<string, unknown>;
    if (
      typeof usuario !== 'string' ||
      typeof nombre !== 'string' ||
      typeof rol !== 'string' ||
      typeof expiracion !== 'number' ||
      !usuario ||
      !(ROLES as readonly string[]).includes(rol)
    ) {
      borrarSesion();
      return null;
    }
    if (expiracion <= Date.now()) {
      borrarSesion();
      return null;
    }
    return { usuario, nombre, rol: rol as SesionUsuario['rol'], expiracion };
  } catch {
    borrarSesion();
    return null;
  }
}
