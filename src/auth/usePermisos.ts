import { useMemo } from 'react';
import { tienePermiso } from './permisos';
import type { Permiso } from './permisos';
import { useAuth } from './useAuth';

/** Permisos del usuario actual para ocultar o deshabilitar acciones en la interfaz. */
export function usePermisos() {
  const { sesion } = useAuth();
  const rol = sesion?.rol ?? null;

  return useMemo(() => {
    const puede = (permiso: Permiso) => tienePermiso(rol, permiso);
    return {
      rol,
      puede,
      crearEntrega: puede('crearEntrega'),
      editarEntrega: puede('editarEntrega'),
      eliminarEntrega: puede('eliminarEntrega'),
      generarActa: puede('generarActa'),
      entradaStock: puede('entradaStock'),
      ajustarStock: puede('ajustarStock'),
      gestionarProductos: puede('gestionarProductos'),
      gestionarMarcas: puede('gestionarMarcas'),
      gestionarInventario: puede('gestionarInventario'),
      gestionarUsuarios: puede('gestionarUsuarios'),
      soloLectura: false,
    };
  }, [rol]);
}
