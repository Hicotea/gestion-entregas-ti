import { leerSesion } from './sesion';
import type { Rol } from './types';

export type Permiso =
  | 'crearEntrega'
  | 'editarEntrega'
  | 'eliminarEntrega'
  | 'generarActa'
  | 'entradaStock'
  | 'ajustarStock'
  | 'gestionarProductos'
  | 'gestionarMarcas'
  | 'gestionarInventario'
  | 'gestionarUsuarios';

/**
 * Roles del sistema:
 * - Administrador: Acceso completo a todas las operaciones y módulos.
 */
export const PERMISOS_POR_ROL: Record<Rol, readonly Permiso[]> = {
  Administrador: [
    'crearEntrega',
    'editarEntrega',
    'eliminarEntrega',
    'generarActa',
    'entradaStock',
    'ajustarStock',
    'gestionarProductos',
    'gestionarMarcas',
    'gestionarInventario',
    'gestionarUsuarios',
  ],
};

export class PermisoDenegadoError extends Error {
  constructor(message = 'No tiene permiso para realizar esta acción.') {
    super(message);
    this.name = 'PermisoDenegadoError';
  }
}

export function tienePermiso(rol: Rol | null | undefined, permiso: Permiso): boolean {
  return rol ? PERMISOS_POR_ROL[rol].includes(permiso) : false;
}

/**
 * Guardia para las funciones de escritura: valida contra la sesión vigente
 * (no contra lo que muestre la interfaz) y lanza si no hay permiso.
 */
export function exigirPermiso(permiso: Permiso): void {
  const sesion = leerSesion();
  if (!sesion) {
    throw new PermisoDenegadoError('Su sesión no es válida. Inicie sesión de nuevo.');
  }
  if (!tienePermiso(sesion.rol, permiso)) {
    throw new PermisoDenegadoError();
  }
}
